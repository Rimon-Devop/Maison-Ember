-- Phase 10: simulated payments, booking deposits, gift vouchers and offers.
-- No real money moves anywhere. There is no field for a card number, and no provider is connected.

-- ---------------------------------------------------------------------------
-- Offers

create table app.promotions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9]{4,20}$'),
  name text not null check (char_length(name) between 1 and 80),
  -- Basis points: 1000 is 10%.
  rate integer not null check (rate between 100 and 5000),
  channels text[] not null check (cardinality(channels) between 1 and 3 and channels <@ array['online', 'table', 'staff']),
  -- Empty means every dish.
  dishes uuid[] not null default '{}' check (cardinality(dishes) <= 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_uses integer check (max_uses between 1 and 100000),
  -- Guests see it on the order page. Otherwise they need to know the code.
  listed boolean not null default false,
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (location_id, code),
  unique (org_id, location_id, id)
);
create trigger promotions_touch before update on app.promotions
  for each row execute function private.touch_updated_at();

-- One use for each order. An order that is refused or cancelled gives its use back.
create table app.promotion_uses (
  order_id uuid primary key,
  org_id uuid not null,
  location_id uuid not null,
  promotion_id uuid not null,
  amount_minor integer not null check (amount_minor >= 0),
  released_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, order_id) references app.orders (org_id, location_id, id) on delete restrict,
  foreign key (org_id, location_id, promotion_id) references app.promotions (org_id, location_id, id)
    on delete restrict
);
create index promotion_uses_counted on app.promotion_uses (promotion_id) where released_at is null;

-- What the guest was promised, copied when the order is made.
alter table app.orders add column offer_code text, add column offer_name text, add column discount_reason text
  check (char_length(discount_reason) between 1 and 200);

-- ---------------------------------------------------------------------------
-- Vouchers

create table app.vouchers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  -- Where it was issued. It works in every restaurant of the group with the same currency.
  location_id uuid not null,
  code_hash bytea not null unique,
  last_four text not null check (last_four ~ '^[A-HJ-NP-Z2-9]{4}$'),
  currency text not null check (currency in ('GBP', 'EUR')),
  face_minor integer not null check (face_minor between 100 and 50000),
  -- Always the sum of its movements. Only private.move_voucher changes it.
  balance_minor integer not null default 0 check (balance_minor >= 0 and balance_minor <= face_minor),
  expires_at timestamptz not null,
  note text check (char_length(note) <= 200),
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (org_id, id)
);
create index vouchers_place on app.vouchers (location_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Payments made by guests online. The simulator answers in place of a provider.

create table app.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  reservation_id uuid references app.reservations on delete restrict,
  order_id uuid references app.orders on delete restrict,
  method text not null check (method in ('simulated', 'voucher')),
  voucher_id uuid,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency in ('GBP', 'EUR')),
  -- waiting: nobody paid yet. processing: no final answer yet, so nobody may pay again.
  status text not null check (status in ('waiting', 'processing', 'paid', 'expired', 'cancelled')),
  -- The last attempt was declined.
  declined boolean not null default false,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(reservation_id, order_id) = 1),
  check ((method = 'voucher') = (voucher_id is not null)),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, voucher_id) references app.vouchers (org_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
create unique index payments_one_deposit on app.payments (reservation_id) where reservation_id is not null;
-- One simulated payment for an order is open at a time.
create unique index payments_one_open on app.payments (order_id)
  where order_id is not null and status in ('waiting', 'processing');
create index payments_order on app.payments (order_id) where order_id is not null;
create index payments_place on app.payments (location_id, created_at desc);
create index payments_voucher on app.payments (org_id, voucher_id) where voucher_id is not null;
create trigger payments_touch before update on app.payments
  for each row execute function private.touch_updated_at();

-- Every attempt and its answer. A declined attempt took nothing.
create table app.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  payment_id uuid not null,
  key_hash bytea not null unique,
  answer text not null default 'none' check (answer in ('none', 'paid', 'declined')),
  -- When the simulator will send its answer. Empty means that it never will.
  answers_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, payment_id) references app.payments (org_id, location_id, id) on delete restrict
);
create index payment_attempts_payment on app.payment_attempts (org_id, location_id, payment_id);
create index payment_attempts_due on app.payment_attempts (answers_at) where answer = 'none' and answers_at is not null;

-- Money taken and given back. Rows are only ever added.
create table app.payment_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  location_id uuid not null,
  payment_id uuid not null,
  kind text not null check (kind in ('captured', 'refunded')),
  amount_minor integer not null check (amount_minor > 0),
  reason text not null check (char_length(reason) between 1 and 200),
  actor_user_id uuid,
  key_hash bytea not null unique,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, payment_id) references app.payments (org_id, location_id, id) on delete restrict
);
create index payment_events_payment on app.payment_events (org_id, location_id, payment_id);
create unique index payment_events_once on app.payment_events (payment_id) where kind = 'captured';

-- The till can now use a voucher, a deposit and what was paid online.
alter table app.tenders drop constraint tenders_method_check;
alter table app.tenders add constraint tenders_method_check
  check (method in ('cash', 'card', 'voucher', 'deposit', 'online'));
alter table app.tenders add column voucher_id uuid, add column payment_id uuid;
alter table app.tenders add foreign key (org_id, voucher_id) references app.vouchers (org_id, id) on delete restrict;
alter table app.tenders add foreign key (org_id, location_id, payment_id)
  references app.payments (org_id, location_id, id) on delete restrict;
alter table app.tenders add check (case method when 'voucher' then voucher_id is not null
  when 'cash' then num_nonnulls(voucher_id, payment_id) = 0 when 'card' then num_nonnulls(voucher_id, payment_id) = 0
  else payment_id is not null and voucher_id is null end);
create index tenders_payment on app.tenders (org_id, location_id, payment_id) where payment_id is not null;
create index tenders_voucher on app.tenders (org_id, voucher_id) where voucher_id is not null;

create table app.voucher_movements (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  voucher_id uuid not null,
  location_id uuid not null,
  kind text not null check (kind in ('issue', 'redeem', 'reversal')),
  amount_minor integer not null check (amount_minor <> 0 and (amount_minor < 0) = (kind = 'redeem')),
  balance_after integer not null check (balance_after >= 0),
  order_id uuid references app.orders on delete restrict,
  bill_id uuid references app.bills on delete restrict,
  actor_user_id uuid,
  created_at timestamptz not null default now(),
  foreign key (org_id, voucher_id) references app.vouchers (org_id, id) on delete restrict,
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict
);
create index voucher_movements_voucher on app.voucher_movements (org_id, voucher_id, id);
create unique index voucher_movements_one_issue on app.voucher_movements (voucher_id) where kind = 'issue';

-- Vouchers that a signed-in guest keeps in the account.
create table app.customer_vouchers (
  customer_id uuid not null references app.customers on delete cascade,
  voucher_id uuid not null references app.vouchers on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, voucher_id)
);
create index customer_vouchers_voucher on app.customer_vouchers (voucher_id);

do $$
declare t text;
begin
  foreach t in array array['promotions', 'promotion_uses', 'vouchers', 'payments', 'payment_attempts',
    'payment_events', 'voucher_movements', 'customer_vouchers'] loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
  foreach t in array array['payment_events', 'voucher_movements'] loop
    execute format('create trigger %1$s_protect before update or delete on app.%1$I
      for each row execute function private.protect_history()', t);
    execute format('create trigger %1$s_no_truncate before truncate on app.%1$I
      for each statement execute function private.protect_history()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Rules of each restaurant

alter table app.locations
  -- For each guest. 0 means no deposit.
  add column deposit_minor integer not null default 0 check (deposit_minor between 0 and 10000),
  add column deposit_from smallint not null default 1 check (deposit_from between 1 and 60),
  -- How the simulator answers. Anything else than 'paid' is possible only inside a private demo.
  add column payment_scenario text not null default 'paid'
    check (payment_scenario in ('paid', 'declined', 'slow', 'late', 'silent'));
grant select (deposit_minor, deposit_from) on app.locations to anon, authenticated;

create or replace view api.public_locations with (security_invoker = true) as
  select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale,
    l.intro, l.access_note, l.booking_window_days, l.min_notice_minutes, l.max_party,
    l.slot_minutes, l.seating_minutes,
    coalesce((select jsonb_agg(jsonb_build_object(
        'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
        order by p.day_of_week, p.start_minute)
      from app.service_periods p where p.location_id = l.id), '[]') as hours,
    l.id as location_id, l.confirm_manually, private.takes_bookings(l.id) as takes_bookings,
    l.takes_orders, l.table_orders, l.deposit_minor, l.deposit_from
  from app.locations l
  where l.published and l.archived_at is null and private.is_public_org(l.org_id);

-- A request that staff confirm by hand never asks for money first.
create function private.deposit_for(p_location app.locations, p_guests integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_location.confirm_manually or p_guests < p_location.deposit_from then 0
    else p_location.deposit_minor * p_guests end;
$$;

-- ---------------------------------------------------------------------------
-- Vouchers: the ledger

create function private.voucher_code(p_hash bytea) returns text
language sql immutable set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (get_byte(p_hash, n) & 31), 1), '' order by n)
  from generate_series(0, 15) n;
$$;

-- Accepts small letters, spaces and dashes.
create function private.clean_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
$$;

-- The row stays locked until the end, so two restaurants cannot spend the same money.
create function private.lock_voucher(p_org_id uuid, p_code text) returns app.vouchers
language sql volatile set search_path = '' as $$
  select v from app.vouchers v
  where v.org_id = p_org_id and v.code_hash = private.keyed_hash('voucher-code:' || private.clean_code(p_code))
  for update;
$$;

-- Why a voucher cannot be used here, or null.
create function private.voucher_problem(p_row app.vouchers, p_currency text) returns text
language sql stable set search_path = '' as $$
  select case when p_row.id is null then 'This code is not a voucher of this restaurant group.'
    when not p_row.active then 'This voucher was withdrawn.'
    when p_row.expires_at <= now() then 'This voucher has expired.'
    when p_row.currency <> p_currency then format('This voucher works only in %s.',
      case p_row.currency when 'GBP' then 'pounds' else 'euros' end)
    when p_row.balance_minor = 0 then 'This voucher is used up.' end;
$$;

create function private.move_voucher(
  p_voucher_id uuid, p_location_id uuid, p_kind text, p_amount integer, p_order_id uuid, p_bill_id uuid
) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.vouchers;
begin
  update app.vouchers set balance_minor = balance_minor + p_amount where id = p_voucher_id returning * into v_row;
  insert into app.voucher_movements (org_id, voucher_id, location_id, kind, amount_minor, balance_after, order_id,
    bill_id, actor_user_id)
  values (v_row.org_id, p_voucher_id, p_location_id, p_kind, p_amount, v_row.balance_minor, p_order_id, p_bill_id,
    auth.uid());
exception when check_violation then
  perform private.fail(409, 'not_allowed', 'This voucher does not have enough left.');
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments: taking, using and giving back

-- Captured, less what was given back and what a bill has used.
create function private.payment_left(p_payment_id uuid) returns integer
language sql stable set search_path = '' as $$
  select (coalesce((select sum(case kind when 'captured' then amount_minor else -amount_minor end)
      from app.payment_events where payment_id = p_payment_id), 0)
    - coalesce((select sum(case kind when 'payment' then amount_minor else -amount_minor end)
      from app.tenders where payment_id = p_payment_id), 0))::integer;
$$;

create function private.give_back(p_payment_id uuid, p_amount integer, p_reason text, p_key bytea) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.payments;
begin
  select * into v_row from app.payments where id = p_payment_id for update;
  if p_amount > private.payment_left(p_payment_id) then
    perform private.fail(409, 'not_allowed', 'This is more than what is left of the payment.');
  end if;
  insert into app.payment_events (org_id, location_id, payment_id, kind, amount_minor, reason, actor_user_id, key_hash)
  values (v_row.org_id, v_row.location_id, v_row.id, 'refunded', p_amount, p_reason, auth.uid(), p_key);
  if v_row.voucher_id is not null then
    perform private.move_voucher(v_row.voucher_id, v_row.location_id, 'reversal', p_amount, v_row.order_id, null);
  end if;
  perform private.queue(v_row.org_id, v_row.location_id, 'payment.refunded', v_row.id,
    v_row.id || ':' || encode(p_key, 'hex'));
end;
$$;

-- Gives back everything that no bill has used, and stops waiting for more.
create function private.release_payments(p_reservation_id uuid, p_order_id uuid, p_reason text) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.payments;
  v_left integer;
begin
  for v_row in select * from app.payments
    where (reservation_id = p_reservation_id or order_id = p_order_id) order by id for update loop
    v_left := private.payment_left(v_row.id);
    if v_left > 0 then
      perform private.give_back(v_row.id, v_left, p_reason,
        private.keyed_hash('release:' || v_row.id || ':' || (select count(*) from app.payment_events where payment_id = v_row.id)));
    elsif v_row.status = 'waiting' then
      update app.payments set status = 'cancelled' where id = v_row.id;
    end if;
  end loop;
end;
$$;

-- Puts what was paid online on the bill of the order.
create function private.use_on_bill(p_payment app.payments, p_bill_id uuid) returns void
language sql volatile set search_path = '' as $$
  insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, voucher_id, payment_id, key_hash)
  select p_payment.org_id, p_payment.location_id, p_bill_id, 'payment',
    case p_payment.method when 'voucher' then 'voucher' else 'online' end, private.payment_left(p_payment.id),
    p_payment.voucher_id, p_payment.id, private.keyed_hash('payment:' || p_payment.id)
  where private.payment_left(p_payment.id) > 0;
$$;

-- What an order still needs, after everything that its guest has paid online.
create function private.order_due(p_order_id uuid) returns integer
language sql stable set search_path = '' as $$
  select o.total_minor - coalesce((select sum(case e.kind when 'captured' then e.amount_minor else -e.amount_minor end)
    from app.payments p join app.payment_events e on e.payment_id = p.id where p.order_id = o.id), 0)::integer
  from app.orders o where o.id = p_order_id;
$$;

-- The money has arrived. If what it was for is gone, it goes straight back.
-- The caller holds the lock of the restaurant.
create function private.capture(p_payment_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.payments;
  v_booking app.reservations;
  v_order app.orders;
  v_due bigint;
begin
  select * into v_row from app.payments where id = p_payment_id for update;
  if exists (select 1 from app.payment_events where payment_id = p_payment_id and kind = 'captured') then
    return;
  end if;
  insert into app.payment_events (org_id, location_id, payment_id, kind, amount_minor, reason, key_hash)
  values (v_row.org_id, v_row.location_id, v_row.id, 'captured', v_row.amount_minor,
    case v_row.method when 'voucher' then 'Paid with a voucher' else 'Simulated payment' end,
    private.keyed_hash('capture:' || v_row.id));
  update app.payments set status = 'paid', declined = false where id = p_payment_id;

  if v_row.reservation_id is not null then
    select * into v_booking from app.reservations where id = v_row.reservation_id for update;
    if v_booking.status = 'held' and v_booking.expires_at > now() then
      perform private.set_booking_status(v_booking, 'confirmed', 'system', null);
    else
      -- The table may belong to someone else by now, so a late payment never confirms anything.
      perform private.release_payments(v_booking.id, null, 'The payment came after the table was released');
    end if;
    return;
  end if;
  select * into v_order from app.orders where id = v_row.order_id for update;
  if v_order.status = 'placed' then
    return;
  end if;
  select due into v_due from app.bills b, private.bill_sums(b.id)
  where b.id = v_order.bill_id and b.closed_at is null;
  if v_due >= v_row.amount_minor and v_order.status not in ('rejected', 'cancelled') then
    perform private.use_on_bill(v_row, v_order.bill_id);
    update app.bills set version = version + 1 where id = v_order.bill_id;
  else
    perform private.release_payments(null, v_order.id, 'The order was already settled or cancelled');
  end if;
end;
$$;

-- Reads the simulator's answers that are due. A second reading of the same answer changes nothing.
create function private.read_answers(p_location_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_attempt app.payment_attempts;
begin
  for v_attempt in select * from app.payment_attempts where location_id = p_location_id and answer = 'none'
    and answers_at <= now() order by id for update loop
    update app.payment_attempts set answer = 'paid', answered_at = now() where id = v_attempt.id;
    perform private.capture(v_attempt.payment_id);
  end loop;
end;
$$;

create function private.read_all_answers() returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_location uuid;
begin
  for v_location in select distinct location_id from app.payment_attempts where answer = 'none'
    and answers_at <= now() order by 1 loop
    perform private.lock_bookings(v_location);
    -- Holds that ran out end first, so a late answer finds them ended.
    perform private.expire_holds(v_location);
    perform private.read_answers(v_location);
  end loop;
end;
$$;
select cron.schedule('read-payment-answers', '* * * * *', 'select private.read_all_answers()');

-- What a guest sees of the money for a booking or an order.
create function private.payment_view(p_reservation_id uuid, p_order_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'method', p.method, 'amount', p.amount_minor,
    'status', p.status, 'declined', p.declined, 'expiresAt', p.expires_at,
    'voucher', (select last_four from app.vouchers where id = p.voucher_id),
    'refunded', coalesce((select sum(e.amount_minor) from app.payment_events e
      where e.payment_id = p.id and e.kind = 'refunded'), 0)) order by p.created_at, p.id), '[]')
  from app.payments p where p.reservation_id = p_reservation_id or p.order_id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- Prices with an offer or a discount

drop function api.quote_order(uuid, jsonb);
drop function api.quote_till_order(uuid, jsonb);
alter function private.price_order(app.locations, jsonb) rename to price_lines;

-- One order has one offer or one discount from staff, never both.
create function private.price_order(
  p_location app.locations, p_lines jsonb, p_channel text default 'staff', p_code text default null,
  p_rate integer default null
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_answer jsonb := private.price_lines(p_location, p_lines);
  v_code text := nullif(private.clean_code(p_code), '');
  v_offer app.promotions;
  v_problem text;
  v_rate integer := p_rate;
  v_weights bigint[];
  v_nets bigint[];
  v_discounts bigint[];
  v_taxes bigint[];
  v_off bigint;
  v_tax bigint;
begin
  if v_answer -> 'problems' <> '[]' then
    return v_answer;
  end if;
  if v_code is not null then
    select * into v_offer from app.promotions where location_id = p_location.id and code = v_code;
    v_problem := case when v_offer.id is null or not v_offer.active then 'This code is not an offer of this restaurant.'
      when p_rate is not null then 'An offer and a discount cannot be used together.'
      when v_offer.starts_at > now() then 'This offer has not started yet.'
      when v_offer.ends_at <= now() then 'This offer has ended.'
      when not p_channel = any (v_offer.channels) then case p_channel
        when 'online' then 'This offer is not for pickup orders.' when 'table' then 'This offer is not for orders at the table.'
        else 'This offer is not for the till.' end
      when v_offer.max_uses <= (select count(*) from app.promotion_uses
        where promotion_id = v_offer.id and released_at is null) then 'This offer has been used up.'
      when not exists (select 1 from jsonb_array_elements(v_answer -> 'lines') l
        where v_offer.dishes = '{}' or (l ->> 'itemId')::uuid = any (v_offer.dishes))
        then 'No dish in this order is part of the offer.' end;
    if v_problem is null then
      v_rate := v_offer.rate;
    end if;
  end if;
  if v_rate is null then
    return v_answer || jsonb_build_object('offer', null, 'offerProblem', v_problem);
  end if;

  -- The discount is worked out once for the whole order, then shared, so it cannot be off by a penny.
  select array_agg(case when v_offer.id is null or v_problem is not null or v_offer.dishes = '{}'
      or (l.value ->> 'itemId')::uuid = any (v_offer.dishes) then (l.value ->> 'total')::bigint else 0 end order by l.ordinality)
  into v_weights from jsonb_array_elements(v_answer -> 'lines') with ordinality l;
  v_off := round((select sum(x) from unnest(v_weights) x)::numeric * v_rate / 10000);
  v_discounts := private.share(v_off, v_weights);
  select array_agg((l.value ->> 'total')::bigint - v_discounts[l.ordinality] order by l.ordinality)
  into v_nets from jsonb_array_elements(v_answer -> 'lines') with ordinality l;
  v_tax := private.tax_within((select sum(x) from unnest(v_nets) x)::bigint, p_location.tax_rate);
  v_taxes := private.share(v_tax, v_nets);
  v_answer := v_answer - 'quote' || jsonb_build_object('discount', v_off, 'tax', v_tax,
    'total', (v_answer ->> 'subtotal')::bigint - v_off,
    'lines', (select jsonb_agg(l.value || jsonb_build_object('discount', v_discounts[l.ordinality], 'tax', v_taxes[l.ordinality])
      order by l.ordinality) from jsonb_array_elements(v_answer -> 'lines') with ordinality l));
  return v_answer || jsonb_build_object(
    'offer', case when v_offer.id is not null and v_problem is null then
      jsonb_build_object('id', v_offer.id, 'code', v_offer.code, 'name', v_offer.name, 'rate', v_offer.rate) end,
    'offerProblem', v_problem, 'rate', v_rate,
    'quote', encode(sha256(convert_to(p_location.id || coalesce(v_offer.id::text, 'staff') || v_rate
      || (v_answer - 'menuVersion')::text, 'UTF8')), 'hex'));
end;
$$;

create function api.quote_order(p_location_id uuid, p_lines jsonb, p_at_table boolean default false,
  p_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_rate_slot('quote_order', private.network_key(), 300, interval '10 minutes');
  return private.price_order(private.require_orderable(p_location_id), p_lines,
    case when p_at_table then 'table' else 'online' end, p_code);
end;
$$;

-- A discount without an offer is a manager's decision.
create function private.require_discount(p_location_id uuid, p_rate integer) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_rate is not null then
    perform private.require_branch(p_location_id, 'branch.write');
    if p_rate not between 100 and 10000 then
      perform private.fail_fields('{"discount": "Enter 1 to 100 percent."}');
    end if;
  end if;
end;
$$;

create function api.quote_till_order(p_location_id uuid, p_lines jsonb, p_code text default null,
  p_rate integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.require_branch(p_location_id, 'orders.write');
  perform private.require_discount(p_location_id, p_rate);
  select * into v_location from app.locations where id = p_location_id;
  return private.price_order(v_location, p_lines, 'staff', p_code, p_rate);
end;
$$;

-- Remembers which offer an order used. The caller holds the lock, so the limit cannot be passed.
create function private.note_offer(p_row app.orders, p_priced jsonb, p_reason text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if (p_priced ->> 'discount')::integer = 0 then
    return;
  end if;
  update app.orders set offer_code = p_priced -> 'offer' ->> 'code', offer_name = p_priced -> 'offer' ->> 'name',
    discount_reason = p_reason where id = p_row.id;
  if p_priced -> 'offer' ->> 'id' is not null then
    insert into app.promotion_uses (order_id, org_id, location_id, promotion_id, amount_minor)
    values (p_row.id, p_row.org_id, p_row.location_id, (p_priced -> 'offer' ->> 'id')::uuid,
      (p_priced ->> 'discount')::integer);
  else
    perform private.audit(p_row.org_id, p_row.location_id, 'order.discounted', 'order', p_row.id,
      jsonb_build_object('reference', p_row.reference, 'percent', (p_priced ->> 'rate')::numeric / 100));
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- What happens to the money when an order or a booking changes

alter function private.after_order_status(app.orders, app.order_status) rename to after_order_stock;
create function private.after_order_status(p_row app.orders, p_from app.order_status) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_payment app.payments;
  v_bill uuid;
begin
  perform private.after_order_stock(p_row, p_from);
  if p_row.status in ('rejected', 'cancelled') then
    update app.promotion_uses set released_at = now() where order_id = p_row.id and released_at is null;
    perform private.release_payments(null, p_row.id, 'The order was cancelled');
  elsif p_row.status = 'accepted' then
    select bill_id into v_bill from app.orders where id = p_row.id;
    for v_payment in select * from app.payments where order_id = p_row.id and status = 'paid' order by id loop
      perform private.use_on_bill(v_payment, v_bill);
    end loop;
  elsif p_row.status = 'completed' then
    perform private.release_payments(null, p_row.id, 'The order was paid another way');
  end if;
end;
$$;

-- Tells the money what happened to the booking.
create function private.after_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'expired' then
    update app.payments set status = 'expired' where reservation_id = new.id and status in ('waiting', 'processing');
  elsif new.status = 'confirmed' and old.status = 'held' then
    -- Staff let the guest come without a deposit.
    update app.payments set status = 'cancelled' where reservation_id = new.id and status = 'waiting';
  elsif new.status = 'cancelled' then
    perform private.release_payments(new.id, null, 'The booking was cancelled');
  elsif new.status = 'completed' then
    perform private.release_payments(new.id, null, 'What the bill did not use');
  end if;
  return null;
end;
$$;
create trigger reservations_payment after update of status on app.reservations
  for each row when (old.status is distinct from new.status) execute function private.after_booking();

-- ---------------------------------------------------------------------------
-- Bookings with a deposit

create or replace function private.insert_booking(
  p_location app.locations, p_contact_id uuid, p_source text, p_starts_at timestamptz, p_party integer,
  p_note text, p_table_ids uuid[], p_actor text
) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
  v_ends timestamptz := p_starts_at + p_location.seating_minutes * interval '1 minute';
  v_asks boolean := p_source = 'online' and p_location.confirm_manually;
  v_deposit integer := case when p_source = 'online' then private.deposit_for(p_location, p_party) else 0 end;
  v_status app.reservation_status := case when p_source = 'walk_in' then 'seated'
    when p_source = 'online' and p_location.confirm_manually then 'pending_request'
    when v_deposit > 0 then 'held' else 'confirmed' end;
begin
  perform private.expire_holds(p_location.id);
  insert into app.reservations (org_id, location_id, contact_id, reference, source, status, party_size,
    starts_at, ends_at, free_at, time_zone, change_until, expires_at, note)
  values (p_location.org_id, p_location.id, p_contact_id, private.new_reference(), p_source, v_status,
    p_party, p_starts_at, v_ends, v_ends + p_location.turnover_minutes * interval '1 minute',
    p_location.time_zone, p_starts_at - interval '24 hours',
    -- A request keeps its table for a day at most, and never past the start.
    case when v_asks then least(now() + interval '24 hours', p_starts_at)
      when v_deposit > 0 then now() + interval '10 minutes' end, p_note)
  returning * into v_row;
  if not private.take_tables(v_row, p_source <> 'online', p_table_ids) then
    perform private.fail_no_table();
  end if;
  perform private.record_event(v_row, 'created', null, p_actor);
  if v_deposit > 0 then
    -- The table is kept while the guest pays. The confirmation follows the payment.
    insert into app.payments (org_id, location_id, reservation_id, method, amount_minor, currency, status, expires_at)
    values (v_row.org_id, v_row.location_id, v_row.id, 'simulated', v_deposit, p_location.currency, 'waiting', v_row.expires_at);
  elsif p_source <> 'walk_in' then
    perform private.queue_booking(v_row, case when v_asks then 'booking.requested' else 'booking.confirmed' end);
  end if;
  return v_row;
end;
$$;

create or replace function private.booking_view(p_row app.reservations) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference,
    'status', case when p_row.expires_at <= now() then 'expired' else p_row.status::text end,
    'version', p_row.version, 'guests', p_row.party_size, 'startsAt', p_row.starts_at,
    'endsAt', p_row.ends_at, 'timeZone', p_row.time_zone, 'changeUntil', p_row.change_until,
    'canChange', p_row.status in ('pending_request', 'confirmed') and now() < p_row.change_until
      and (p_row.expires_at is null or p_row.expires_at > now()),
    'expiresAt', p_row.expires_at, 'name', c.name, 'note', p_row.note,
    'locationId', l.id, 'city', l.city, 'restaurant', l.name, 'maxGuests', l.max_party,
    'windowDays', l.booking_window_days,
    'currency', l.currency, 'payments', private.payment_view(p_row.id, null))
  from app.locations l, app.guest_contacts c where l.id = p_row.location_id and c.id = p_row.contact_id;
$$;

create or replace function api.move_booking(p_token text, p_version integer, p_starts_at timestamptz, p_guests integer)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_guest_booking(p_token, p_version);
  v_location app.locations;
begin
  select * into v_location from app.locations where id = v_row.location_id;
  if not v_location.published or v_location.archived_at is not null then
    perform private.fail(409, 'not_allowed', 'This restaurant takes no online changes now.');
  end if;
  perform private.fail_fields(private.request_errors(v_location,
    (p_starts_at at time zone v_location.time_zone)::date, p_guests, false));
  perform private.require_start(v_location, p_starts_at, false);
  if p_guests > v_row.party_size and private.deposit_for(v_location, p_guests) > coalesce((select p.amount_minor
    from app.payments p where p.reservation_id = v_row.id and p.status = 'paid'), 0) then
    perform private.fail_fields('{"guests": "This many guests need a higher deposit. Make a new booking instead."}');
  end if;
  perform private.count_demo_write(v_row.org_id);
  perform private.expire_holds(v_row.location_id);
  v_row := private.move_booking(v_location, v_row, p_starts_at, p_guests, null, 'guest');
  -- The link lasts until the day after the new date.
  update private.guest_access_tokens set expires_at = v_row.ends_at + interval '1 day'
  where resource_type = 'reservation' and resource_id = v_row.id and revoked_at is null;
  return private.guest_booking(v_row);
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders with an offer, and what the guest has paid

-- What the guest can still pay online. The till may have taken the money in the meantime.
create function private.online_due(p_row app.orders) returns integer
language sql stable set search_path = '' as $$
  select case when p_row.status in ('rejected', 'cancelled', 'completed') then 0
    when p_row.bill_id is null then private.order_due(p_row.id)
    else greatest(0, least(private.order_due(p_row.id), (select case when b.closed_at is null then s.due else 0 end
      from app.bills b, private.bill_sums(b.id) s where b.id = p_row.bill_id)))::integer end;
$$;

create or replace function private.order_view(p_row app.orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference, 'status', p_row.status,
    'version', p_row.version, 'mode', p_row.mode,
    'table', (select code from app.dining_tables where id = p_row.table_id),
    'pickupAt', p_row.pickup_at, 'placedAt', p_row.created_at, 'timeZone', p_row.time_zone,
    'city', l.city, 'restaurant', l.name, 'locationId', l.id, 'slug', l.slug,
    'currency', p_row.currency, 'taxRate', p_row.tax_rate, 'subtotal', p_row.subtotal_minor,
    'discount', p_row.discount_minor, 'tax', p_row.tax_minor, 'total', p_row.total_minor,
    'offer', p_row.offer_name, 'payments', private.payment_view(null, p_row.id), 'due', private.online_due(p_row),
    'name', (select name from app.guest_contacts where id = p_row.contact_id), 'note', p_row.note,
    'lines', private.order_lines(p_row.id), 'canCancel', p_row.status = 'placed',
    'steps', (select jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at, 'reason', e.reason)
      order by e.id) from app.order_events e where e.order_id = p_row.id))
  from app.locations l where l.id = p_row.location_id;
$$;

drop function api.place_order(uuid, jsonb, text, timestamptz, text, text, text, text, text, boolean, uuid);
create function api.place_order(
  p_location_id uuid, p_lines jsonb, p_quote text, p_pickup_at timestamptz, p_table text,
  p_name text, p_email text, p_phone text, p_note text, p_agreed boolean, p_key uuid,
  p_code text default null
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_note text := nullif(trim(p_note), '');
  v_location app.locations;
  v_table app.dining_tables;
  v_seen private.order_keys;
  v_request bytea;
  v_priced jsonb;
  v_contact uuid;
  v_row app.orders;
begin
  v_location := private.require_orderable(p_location_id);
  if p_table is not null then
    v_table := private.find_table(p_table);
    if v_table.id is null or v_table.location_id <> p_location_id then
      perform private.fail(404, 'not_found', 'This table code no longer works. Ask staff for help.');
    end if;
    -- Everyone in the room may share one network, so the limit belongs to the table.
    perform private.require_rate_slot('table_order', v_table.id::text, 30, interval '1 hour');
  else
    perform private.require_rate_slot('place_order', private.network_key(), 20, interval '1 hour');
  end if;
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  v_request := private.keyed_hash(jsonb_build_array(p_location_id, p_lines, p_quote, p_pickup_at, p_table, v_name,
    v_email, v_phone, v_note, p_code)::text);
  select * into v_seen from private.order_keys where key_hash = private.keyed_hash(p_key::text);
  if found then
    if v_seen.request_hash <> v_request then
      perform private.fail(409, 'not_allowed', 'This order was already sent. Reload the page to make another.');
    end if;
    select * into v_row from app.orders where id = v_seen.order_id;
    return private.guest_order(v_row) || jsonb_build_object('token', private.order_link(v_row));
  end if;

  perform private.fail_fields(private.contact_errors(v_name, v_email, v_phone, v_table.id is null)
    || jsonb_strip_nulls(jsonb_build_object(
      'note', case when v_note is not null and not private.is_long_text(v_note, 1, 300)
        then 'Keep the note under 300 characters.' end,
      'agreed', case when p_agreed is not true then 'Confirm this to continue.' end)));
  if v_table.id is not null then
    if not private.is_serving(v_location) and private.is_public_org(v_location.org_id) then
      perform private.fail(409, 'not_allowed', 'The restaurant is not serving now, so the table cannot order.');
    end if;
  else
    if not v_location.takes_orders then
      perform private.fail(409, 'not_allowed', 'This restaurant takes no online orders now.');
    end if;
    if p_pickup_at is null or not exists (
      select 1 from private.pickup_slots(v_location, (p_pickup_at at time zone v_location.time_zone)::date) s
      where s.starts_at = p_pickup_at and p_pickup_at < now() + interval '8 days'
        and s.taken < v_location.pickups_per_slot) then
      perform private.fail_fields('{"time": "This pickup time is no longer free. Choose another."}');
    end if;
  end if;
  v_priced := private.price_order(v_location, p_lines, case when v_table.id is null then 'online' else 'table' end, p_code);
  if v_priced ->> 'quote' is distinct from p_quote or p_quote is null then
    perform private.fail(409, 'quote_changed', 'The menu has changed since you saw the total. Check it again.');
  end if;

  perform private.count_demo_write(v_location.org_id);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_location.org_id, v_name, v_email, v_phone, coalesce(p_pickup_at, now()) + interval '30 days')
  returning id into v_contact;
  v_row := private.insert_order(v_location, v_contact, case when v_table.id is null then 'online' else 'table' end,
    v_table.id, case when v_table.id is null then p_pickup_at end, v_note, v_priced, 'guest');
  perform private.note_offer(v_row, v_priced, null);
  select * into v_row from app.orders where id = v_row.id;
  insert into private.order_keys (key_hash, request_hash, order_id)
  values (private.keyed_hash(p_key::text), v_request, v_row.id);
  return private.guest_order(v_row) || jsonb_build_object('token', private.order_link(v_row));
end;
$$;

create or replace function api.order_menu(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_location app.locations := private.require_orderable(p_location_id);
begin
  return jsonb_build_object('id', v_location.id, 'slug', v_location.slug, 'city', v_location.city,
    'restaurant', v_location.name, 'currency', v_location.currency, 'timeZone', v_location.time_zone,
    'takesOrders', v_location.takes_orders, 'leadMinutes', v_location.pickup_lead_minutes,
    'demo', not private.is_public_org(v_location.org_id),
    'sections', coalesce((select v.content -> 'sections' from app.documents d
      join app.document_versions v on v.document_id = d.id and v.number = d.published_number
      where d.location_id = v_location.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en'), '[]'),
    'offers', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'channels', p.channels)
        order by p.code), '[]')
      from app.promotions p where p.location_id = v_location.id and p.active and p.listed
        and now() >= p.starts_at and now() < p.ends_at),
    'soldOut', (select coalesce(jsonb_agg(m.code), '[]') from app.menu_items m
      where m.location_id = v_location.id and (m.sold_out or m.out_of_stock)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Guests pay

create function private.simulate(p_payment app.payments, p_key bytea) returns void
language plpgsql volatile set search_path = '' as $$
declare
  -- The public restaurants always get an ordinary answer. Other answers exist only in private demos.
  v_scenario text := (select case when o.kind = 'demo' then l.payment_scenario else 'paid' end
    from app.locations l join app.organizations o on o.id = l.org_id where l.id = p_payment.location_id);
begin
  insert into app.payment_attempts (org_id, location_id, payment_id, key_hash, answer, answers_at, answered_at)
  values (p_payment.org_id, p_payment.location_id, p_payment.id, p_key,
    case v_scenario when 'paid' then 'paid' when 'declined' then 'declined' else 'none' end,
    case v_scenario when 'slow' then now() + interval '12 seconds'
      when 'late' then coalesce(p_payment.expires_at + interval '1 second', now() + interval '2 minutes') end,
    case when v_scenario in ('paid', 'declined') then now() end);
  if v_scenario = 'paid' then
    perform private.capture(p_payment.id);
  else
    update app.payments set declined = v_scenario = 'declined',
      status = case v_scenario when 'declined' then 'waiting' else 'processing' end where id = p_payment.id;
  end if;
end;
$$;

create function private.require_link(p_token text, p_kind text, out id uuid, out location_id uuid)
language plpgsql volatile set search_path = '' as $$
begin
  if p_kind is null or p_kind not in ('reservation', 'order') then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  select t.resource_id, t.location_id into id, location_id from private.redeem_guest_token(p_token, p_kind) t;
  if id is null then
    perform private.fail(404, 'not_found', 'This link no longer works.');
  end if;
  perform private.lock_bookings(location_id);
  perform private.expire_holds(location_id);
  perform private.read_answers(location_id);
end;
$$;

create function private.payment_answer(p_kind text, p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select case p_kind when 'order' then (select private.guest_order(o) from app.orders o where o.id = p_id)
    else (select private.guest_booking(r) from app.reservations r where r.id = p_id) end;
$$;

-- Looks for an answer that arrived since. The page asks while a payment is open.
create function api.check_payment(p_token text, p_kind text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link record;
begin
  select * into v_link from private.require_link(p_token, p_kind);
  return private.payment_answer(p_kind, v_link.id);
end;
$$;

create function api.pay(p_token text, p_kind text, p_key uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link record;
  v_key bytea := private.keyed_hash('pay:' || p_key);
  v_payment app.payments;
  v_order app.orders;
  v_due integer;
begin
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  select * into v_link from private.require_link(p_token, p_kind);
  -- The same request again finds its first attempt, so nobody pays twice after a lost answer.
  if exists (select 1 from app.payment_attempts where key_hash = v_key) then
    return private.payment_answer(p_kind, v_link.id);
  end if;
  if p_kind = 'reservation' then
    select p.* into v_payment from app.payments p join app.reservations r on r.id = p.reservation_id
    where r.id = v_link.id and r.status = 'held' for update of p;
    if v_payment.id is null then
      perform private.fail(409, 'not_allowed', 'This booking does not wait for a payment.');
    end if;
  else
    select * into v_order from app.orders where id = v_link.id for update;
    select * into v_payment from app.payments where order_id = v_link.id and status in ('waiting', 'processing') for update;
  end if;
  if v_payment.status = 'processing' then
    perform private.fail(409, 'not_allowed', 'A payment is still waiting for its answer. Do not pay again.');
  end if;
  perform private.count_demo_write((select org_id from app.locations where id = v_link.location_id));
  if p_kind = 'order' then
    v_due := private.online_due(v_order);
    if v_due < 1 then
      perform private.fail(409, 'not_allowed', 'Nothing is left to pay online for this order.');
    end if;
    if v_payment.id is null then
      insert into app.payments (org_id, location_id, order_id, method, amount_minor, currency, status)
      values (v_order.org_id, v_order.location_id, v_order.id, 'simulated', v_due, v_order.currency, 'waiting')
      returning * into v_payment;
    else
      update app.payments set amount_minor = v_due where id = v_payment.id returning * into v_payment;
    end if;
  end if;
  perform private.simulate(v_payment, v_key);
  return private.payment_answer(p_kind, v_link.id);
end;
$$;

-- A wrong code answers with a reason instead of failing, so that the attempt stays counted.
create function api.pay_with_voucher(p_token text, p_code text, p_key uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_link record;
  v_key bytea := private.keyed_hash('pay:' || p_key);
  v_order app.orders;
  v_voucher app.vouchers;
  v_problem text;
  v_payment uuid;
begin
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  if not private.take_rate_slot('voucher_code', private.network_key(), 20, interval '1 hour') then
    return jsonb_build_object('problem', 'Too many codes were tried. Wait an hour, then try again.');
  end if;
  select * into v_link from private.require_link(p_token, 'order');
  if exists (select 1 from app.payment_attempts where key_hash = v_key) then
    return private.payment_answer('order', v_link.id);
  end if;
  select * into v_order from app.orders where id = v_link.id for update;
  if exists (select 1 from app.payments where order_id = v_order.id and status = 'processing') then
    perform private.fail(409, 'not_allowed', 'A payment is still waiting for its answer. Do not pay again.');
  elsif private.online_due(v_order) < 1 then
    perform private.fail(409, 'not_allowed', 'Nothing is left to pay online for this order.');
  end if;
  v_voucher := private.lock_voucher(v_order.org_id, p_code);
  v_problem := private.voucher_problem(v_voucher, v_order.currency);
  if v_problem is not null then
    return jsonb_build_object('problem', v_problem);
  end if;
  perform private.count_demo_write(v_order.org_id);
  insert into app.payments (org_id, location_id, order_id, method, voucher_id, amount_minor, currency, status)
  values (v_order.org_id, v_order.location_id, v_order.id, 'voucher', v_voucher.id,
    least(private.online_due(v_order), v_voucher.balance_minor), v_order.currency, 'paid')
  returning id into v_payment;
  insert into app.payment_attempts (org_id, location_id, payment_id, key_hash, answer, answered_at)
  values (v_order.org_id, v_order.location_id, v_payment, v_key, 'paid', now());
  perform private.move_voucher(v_voucher.id, v_order.location_id, 'redeem',
    -(select amount_minor from app.payments where id = v_payment), v_order.id, null);
  perform private.capture(v_payment);
  return private.payment_answer('order', v_link.id);
end;
$$;

-- Vouchers in a guest's account. Knowing the code is the proof, as with a paper voucher.
create function api.save_voucher(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
  v_row app.vouchers;
begin
  if not private.take_rate_slot('voucher_code', private.network_key(), 20, interval '1 hour') then
    return jsonb_build_object('problem', 'Too many codes were tried. Wait an hour, then try again.');
  end if;
  v_row := private.lock_voucher((select org_id from app.customers where id = v_customer), p_code);
  if v_row.id is null or not v_row.active then
    return jsonb_build_object('problem', coalesce(private.voucher_problem(v_row, v_row.currency), ''));
  end if;
  insert into app.customer_vouchers (customer_id, voucher_id) values (v_customer, v_row.id) on conflict do nothing;
  return jsonb_build_object('problem', null);
end;
$$;

create function api.my_vouchers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'lastFour', v.last_four, 'currency', v.currency,
      'balance', v.balance_minor, 'expiresAt', v.expires_at, 'active', v.active,
      'uses', (select coalesce(jsonb_agg(jsonb_build_object('at', m.created_at, 'amount', m.amount_minor,
        'city', (select city from app.locations where id = m.location_id)) order by m.id desc), '[]')
        from app.voucher_movements m where m.voucher_id = v.id and m.kind <> 'issue')) order by s.created_at desc), '[]')
    from app.customer_vouchers s join app.vouchers v on v.id = s.voucher_id where s.customer_id = v_customer);
end;
$$;

-- ---------------------------------------------------------------------------
-- The till

-- The deposit of the booking that sits at this table, as far as it is still unused.
create function private.bill_deposit(p_row app.bills) returns app.payments
language sql stable set search_path = '' as $$
  select p from app.payments p join app.reservations r on r.id = p.reservation_id
  where p.reservation_id = p_row.reservation_id and p.status = 'paid' and r.status = 'seated'
    and private.payment_left(p.id) > 0;
$$;

create or replace function api.get_bill(p_bill_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'orders.write');
begin
  return private.bill_summary(v_row) || jsonb_build_object(
    'restaurant', (select l.name || ', ' || l.city from app.locations l where l.id = v_row.location_id),
    'deposit', coalesce(private.payment_left((private.bill_deposit(v_row)).id), 0),
    'discounts', (select coalesce(jsonb_agg(jsonb_build_object('amount', o.discount_minor,
        'name', coalesce(o.offer_name, o.discount_reason)) order by o.created_at, o.id), '[]') from app.orders o
      where o.bill_id = v_row.id and o.discount_minor > 0 and o.status not in ('rejected', 'cancelled')),
    'taxRates', (select coalesce(jsonb_agg(distinct o.tax_rate), '[]') from app.orders o
      where o.bill_id = v_row.id and o.status not in ('rejected', 'cancelled')),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status,
        'version', o.version, 'mode', o.mode, 'channel', o.channel, 'placedAt', o.created_at, 'pickupAt', o.pickup_at,
        'note', o.note, 'total', o.total_minor,
        'lines', (select jsonb_agg(l.value || jsonb_build_object('due', i.line_minor - i.discount_minor,
            'paid', exists (select 1 from app.tender_items t where t.order_item_id = i.id)) order by i.position)
          from jsonb_array_elements(private.order_lines(o.id)) l join app.order_items i on i.id = (l.value ->> 'id')::uuid))
        order by o.created_at, o.id), '[]')
      from app.orders o where o.bill_id = v_row.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'method', t.method,
        'amount', t.amount_minor, 'received', t.received_minor,
        'voucher', (select last_four from app.vouchers where id = t.voucher_id), 'reason', t.reason, 'at', t.created_at,
        'left', coalesce(private.tender_left(t.id), 0),
        'actor', private.actor_name(t.org_id, 'staff', t.actor_user_id)) order by t.created_at, t.id), '[]')
      from app.tenders t where t.bill_id = v_row.id));
end;
$$;

create function api.check_voucher(p_location_id uuid, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'tender.write');
  v_row app.vouchers := private.lock_voucher(v_org, p_code);
begin
  return jsonb_build_object('problem', private.voucher_problem(v_row, (select currency from app.locations where id = p_location_id)),
    'lastFour', v_row.last_four, 'balance', v_row.balance_minor);
end;
$$;

drop function api.add_payment(uuid, integer, text, integer, integer, uuid[], uuid);
create function api.add_payment(
  p_bill_id uuid, p_version integer, p_method text, p_amount integer, p_received integer, p_items uuid[], p_key uuid,
  p_code text default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'tender.write');
  v_seen app.tenders;
  v_amount bigint := p_amount;
  v_count integer;
  v_due bigint;
  v_id uuid;
  v_voucher app.vouchers;
  v_deposit app.payments;
  v_problem text;
begin
  if p_key is null or p_method is null or p_method not in ('cash', 'card', 'voucher', 'deposit') then
    perform private.fail(400, 'invalid', 'Choose how the guest pays.');
  end if;
  perform private.lock_bookings(v_row.location_id);
  -- A repeated request finds its first payment, before the version is compared.
  select * into v_seen from app.tenders where key_hash = private.keyed_hash('tender:' || p_key);
  if found then
    if (v_seen.bill_id, v_seen.kind, v_seen.method) <> (p_bill_id, 'payment', p_method)
      or v_seen.amount_minor is distinct from coalesce(p_amount, v_seen.amount_minor) then
      perform private.fail(409, 'not_allowed', 'This payment was already recorded. Reload the page.');
    end if;
    return;
  end if;
  v_row := private.lock_bill(p_bill_id, p_version);
  if p_items is not null then
    select sum(i.line_minor - i.discount_minor), count(*) into v_amount, v_count
    from app.order_items i join app.orders o on o.id = i.order_id
    where i.id = any (p_items) and o.bill_id = p_bill_id and o.status not in ('rejected', 'cancelled');
    if v_count = 0 or v_count <> cardinality(p_items) then
      perform private.fail(400, 'invalid', 'Choose dishes from this bill.');
    elsif exists (select 1 from app.tender_items where order_item_id = any (p_items)) then
      perform private.fail(409, 'not_allowed', 'One of these dishes is already paid for.');
    elsif p_amount is distinct from v_amount then
      perform private.fail(409, 'changed_elsewhere', 'This bill has changed. Check it again, then try once more.');
    end if;
  end if;
  select due into v_due from private.bill_sums(p_bill_id);
  if p_method = 'voucher' then
    v_voucher := private.lock_voucher(v_row.org_id, p_code);
    v_problem := private.voucher_problem(v_voucher, v_row.currency);
    if v_problem is null and v_amount > v_voucher.balance_minor then
      v_problem := 'This voucher does not have enough left.';
    end if;
    perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object('code', v_problem)));
  elsif p_method = 'deposit' then
    v_deposit := private.bill_deposit(v_row);
    if v_deposit.id is null or v_amount > private.payment_left(v_deposit.id) then
      perform private.fail(409, 'not_allowed', 'The deposit does not cover this amount.');
    end if;
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'amount', case when v_amount is null or v_amount < 1 then 'Enter an amount.'
      when v_amount > v_due then 'This is more than what is still due.' end,
    'received', case when p_received is not null and (p_method <> 'cash' or p_received not between v_amount and 10000000)
      then 'Enter at least the amount to pay.' end)));
  perform private.count_demo_write(v_row.org_id);
  insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, received_minor, voucher_id, payment_id,
    actor_user_id, key_hash)
  values (v_row.org_id, v_row.location_id, p_bill_id, 'payment', p_method, v_amount, p_received, v_voucher.id, v_deposit.id, auth.uid(),
    private.keyed_hash('tender:' || p_key))
  returning id into v_id;
  if v_voucher.id is not null then
    perform private.move_voucher(v_voucher.id, v_row.location_id, 'redeem', -v_amount::integer, null, p_bill_id);
  end if;
  insert into app.tender_items (order_item_id, org_id, location_id, tender_id)
  select x, v_row.org_id, v_row.location_id, v_id from unnest(p_items) x;
  update app.bills set version = version + 1 where id = p_bill_id;
end;
$$;

create or replace function api.refund_payment(p_payment_id uuid, p_amount integer, p_reason text, p_key uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text := trim(p_reason);
  v_payment app.tenders;
  v_seen app.tenders;
  v_bill app.bills;
begin
  perform private.require_user();
  select * into v_payment from app.tenders where id = p_payment_id and kind = 'payment';
  v_bill := private.require_bill(v_payment.bill_id, 'refund.write');
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  perform private.lock_bookings(v_bill.location_id);
  select * into v_seen from app.tenders where key_hash = private.keyed_hash('refund:' || p_key);
  if found then
    if v_seen.refund_of is distinct from p_payment_id or v_seen.amount_minor is distinct from p_amount then
      perform private.fail(409, 'not_allowed', 'This refund was already recorded. Reload the page.');
    end if;
    return;
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'amount', case when p_amount is null or p_amount not between 1 and private.tender_left(p_payment_id)
      then 'Enter an amount up to what is left of this payment.' end,
    'reason', case when not coalesce(private.is_text(v_reason, 1, 200), false)
      then 'Give a reason of up to 200 characters.' end)));
  perform private.count_demo_write(v_bill.org_id);
  insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, refund_of, reason, voucher_id,
    payment_id, actor_user_id, key_hash)
  values (v_bill.org_id, v_bill.location_id, v_bill.id, 'refund', v_payment.method, p_amount, p_payment_id, v_reason,
    v_payment.voucher_id, v_payment.payment_id, auth.uid(), private.keyed_hash('refund:' || p_key));
  -- Money from a voucher or from an online payment goes back to where it came from.
  if v_payment.payment_id is not null then
    perform private.give_back(v_payment.payment_id, p_amount, v_reason, private.keyed_hash('till-refund:' || p_key));
  elsif v_payment.voucher_id is not null then
    perform private.move_voucher(v_payment.voucher_id, v_bill.location_id, 'reversal', p_amount, null, v_bill.id);
  end if;
  -- Dishes paid for by a payment that was given back in full can be paid for again.
  if private.tender_left(p_payment_id) = 0 then
    delete from app.tender_items where tender_id = p_payment_id;
  end if;
  update app.bills set version = version + 1 where id = v_bill.id;
  perform private.audit(v_bill.org_id, v_bill.location_id, 'bill.refunded', 'bill', v_bill.id,
    jsonb_build_object('amount', p_amount));
end;
$$;

drop function api.send_till_order(uuid, uuid, uuid, integer, text, integer, jsonb, text, text, uuid);
create function api.send_till_order(
  p_location_id uuid, p_bill_id uuid, p_table_id uuid, p_guests integer, p_name text, p_ready_minutes integer,
  p_lines jsonb, p_quote text, p_note text, p_key uuid,
  p_code text default null, p_rate integer default null, p_reason text default null
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'orders.write');
  v_name text := nullif(trim(p_name), '');
  v_note text := nullif(trim(p_note), '');
  v_reason text := nullif(trim(p_reason), '');
  v_location app.locations;
  v_bill app.bills;
  v_seen private.order_keys;
  v_request bytea;
  v_table uuid := p_table_id;
  v_contact uuid;
  v_priced jsonb;
  v_row app.orders;
begin
  perform private.require_discount(p_location_id, p_rate);
  if p_key is null or (p_bill_id is not null and p_table_id is not null) then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  v_request := private.keyed_hash(jsonb_build_array('till', p_location_id, p_bill_id, p_table_id, p_guests, v_name,
    p_ready_minutes, p_lines, p_quote, v_note, p_code, p_rate, v_reason)::text);
  select * into v_seen from private.order_keys where key_hash = private.keyed_hash('till:' || p_key);
  if found then
    if v_seen.request_hash <> v_request then
      perform private.fail(409, 'not_allowed', 'This order was already sent. Reload the page to make another.');
    end if;
    return (select bill_id from app.orders where id = v_seen.order_id);
  end if;

  if p_bill_id is not null then
    select * into v_bill from app.bills where id = p_bill_id and location_id = p_location_id for update;
    if v_bill.id is null then
      perform private.fail(404, 'not_found', 'This bill was not found.');
    elsif v_bill.closed_at is not null then
      perform private.fail(409, 'not_allowed', 'This bill is closed. Start a new one.');
    end if;
    v_table := v_bill.table_id;
    v_contact := v_bill.contact_id;
  elsif p_table_id is not null and not exists (select 1 from app.dining_tables
    where id = p_table_id and location_id = p_location_id and active) then
    perform private.fail(404, 'not_found', 'This table was not found.');
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'guests', case when p_guests not between 1 and 99 then 'Enter 1 to 99 guests.' end,
    'name', case when v_name is not null and not private.is_text(v_name, 1, 80) then 'Keep the name under 80 characters.' end,
    'ready', case when v_table is null and (p_ready_minutes is null or p_ready_minutes not between 0 and 240)
      then 'Enter 0 to 240 minutes.' end,
    'reason', case when p_rate is not null and not coalesce(private.is_text(v_reason, 1, 200), false)
      then 'Give a reason of up to 200 characters.' end,
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 300)
      then 'Keep the note under 300 characters.' end)));
  v_priced := private.price_order(v_location, p_lines, 'staff', p_code, p_rate);
  if v_priced ->> 'quote' is distinct from p_quote or p_quote is null then
    perform private.fail(409, 'quote_changed', 'The menu has changed since you saw the total. Check it again.');
  end if;

  perform private.count_demo_write(v_org);
  if v_bill.id is null and v_table is null and v_name is not null then
    insert into app.guest_contacts (org_id, name, erase_after) values (v_org, v_name, now() + interval '30 days')
    returning id into v_contact;
  end if;
  v_bill.id := coalesce(v_bill.id, private.bill_for(v_location, v_table, v_contact, p_guests));
  if p_bill_id is not null then
    update app.bills set version = version + 1 where id = p_bill_id;
  end if;
  v_row := private.insert_order(v_location, v_contact, 'staff', v_table,
    case when v_table is null then date_trunc('minute', now()) + p_ready_minutes * interval '1 minute' end,
    v_note, v_priced, 'staff');
  perform private.note_offer(v_row, v_priced, case when p_rate is not null then v_reason end);
  update app.orders set bill_id = v_bill.id where id = v_row.id returning * into v_row;
  perform private.set_order_status(v_row, 'accepted', 'staff', null);
  insert into private.order_keys (key_hash, request_hash, order_id)
  values (private.keyed_hash('till:' || p_key), v_request, v_row.id);
  return v_bill.id;
end;
$$;

-- The answer is read after the change, so it shows the money that went back.
create or replace function api.cancel_booking(p_token text, p_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_guest_booking(p_token, p_version);
begin
  perform private.count_demo_write(v_row.org_id);
  v_row := private.set_booking_status(v_row, 'cancelled', 'guest', null);
  return private.guest_booking(v_row);
end;
$$;

create or replace function api.cancel_order(p_token text, p_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := (select t.resource_id from private.redeem_guest_token(p_token, 'order') t);
  v_row app.orders;
begin
  if v_id is null then
    perform private.fail(404, 'not_found', 'This link does not open an order.');
  end if;
  perform private.lock_bookings((select location_id from app.orders where id = v_id));
  v_row := private.lock_order(v_id, p_version);
  if v_row.status <> 'placed' then
    perform private.fail(409, 'not_allowed', 'The restaurant has already answered, so only staff can cancel it.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  v_row := private.set_order_status(v_row, 'cancelled', 'guest', null);
  return private.guest_order(v_row);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff: offers, vouchers, payments and deposits

create function api.get_offers(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'vouchers.write');
  return jsonb_build_object(
    'offers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'rate', p.rate,
        'channels', p.channels, 'dishes', p.dishes, 'startsAt', p.starts_at, 'endsAt', p.ends_at, 'maxUses', p.max_uses,
        'listed', p.listed, 'active', p.active, 'version', p.version, 'uses', u.uses, 'given', u.given)
        order by p.active desc, p.ends_at desc, p.code), '[]')
      from app.promotions p cross join lateral (select count(*) as uses, coalesce(sum(amount_minor), 0) as given
        from app.promotion_uses where promotion_id = p.id and released_at is null) u
      where p.location_id = p_location_id),
    'vouchers', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'lastFour', v.last_four, 'currency', v.currency,
        'value', v.face_minor, 'balance', v.balance_minor, 'expiresAt', v.expires_at, 'expired', v.expires_at <= now(),
        'note', v.note, 'active', v.active, 'version', v.version, 'createdAt', v.created_at) order by v.created_at desc, v.id), '[]')
      from (select * from app.vouchers where location_id = p_location_id order by created_at desc limit 200) v),
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('id', i ->> 'id', 'name', i ->> 'name') order by n), '[]')
      from app.documents d join app.document_versions v on v.document_id = d.id and v.number = d.published_number
      cross join lateral jsonb_path_query(v.content, '$.sections[*].items[*]') with ordinality as x (i, n)
      where d.location_id = p_location_id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en'));
end;
$$;

-- Dates are the restaurant's own days, both included.
create function api.save_offer(
  p_location_id uuid, p_offer_id uuid, p_version integer, p_code text, p_name text, p_rate integer, p_channels text[],
  p_dishes uuid[], p_first_day date, p_last_day date, p_max_uses integer, p_listed boolean, p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'vouchers.write');
  v_code text := private.clean_code(p_code);
  v_name text := trim(p_name);
  v_location app.locations;
  v_row app.promotions;
  v_id uuid;
begin
  v_location := private.lock_bookings(p_location_id);
  if p_offer_id is not null then
    select * into v_row from app.promotions where id = p_offer_id and location_id = p_location_id for update;
    if v_row.id is null then
      perform private.fail(404, 'not_found', 'This offer was not found.');
    elsif v_row.version is distinct from p_version then
      perform private.fail(409, 'changed_elsewhere', 'This offer has changed. Load the latest version, then try again.');
    end if;
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'code', case when v_code !~ '^[A-Z0-9]{4,20}$' then 'Use 4 to 20 letters and digits.'
      when exists (select 1 from app.promotions where location_id = p_location_id and code = v_code
        and id is distinct from p_offer_id) then 'Another offer has this code.' end,
    'name', case when not coalesce(private.is_text(v_name, 1, 80), false) then 'Enter a name of up to 80 characters.' end,
    'rate', case when p_rate is null or p_rate not between 100 and 5000 then 'Enter 1 to 50 percent.' end,
    'channels', case when coalesce(cardinality(p_channels), 0) = 0 or not p_channels <@ array['online', 'table', 'staff']
      then 'Choose at least one kind of order.' end,
    'dishes', case when p_dishes is null or cardinality(p_dishes) > 100 or exists (select 1 from unnest(p_dishes) x
      where not exists (select 1 from app.menu_items m where m.id = x and m.location_id = p_location_id))
      then 'Choose dishes from this menu.' end,
    'firstDay', case when p_first_day is null or p_first_day not between date '2026-01-01' and current_date + 730
      then 'Choose the first day.' end,
    'lastDay', case when p_last_day is null or p_last_day < p_first_day or p_last_day > current_date + 1095
      then 'Choose a last day after the first one.' end,
    'maxUses', case when p_max_uses not between 1 and 100000 then 'Enter 1 to 100,000, or leave it empty.' end)));
  if p_listed is null or p_active is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  perform private.count_demo_write(v_org);
  if p_offer_id is null then
    if (select count(*) from app.promotions where location_id = p_location_id) >= 50 then
      perform private.fail(409, 'limit_reached', 'A restaurant has up to 50 offers. Change an old one instead.');
    end if;
    insert into app.promotions (org_id, location_id, code, name, rate, channels, dishes, starts_at, ends_at, max_uses,
      listed, active)
    values (v_org, p_location_id, v_code, v_name, p_rate, p_channels, p_dishes,
      p_first_day::timestamp at time zone v_location.time_zone,
      (p_last_day + 1)::timestamp at time zone v_location.time_zone, p_max_uses, p_listed, p_active)
    returning id into v_id;
  else
    v_id := p_offer_id;
    update app.promotions set code = v_code, name = v_name, rate = p_rate, channels = p_channels, dishes = p_dishes,
      starts_at = p_first_day::timestamp at time zone v_location.time_zone,
      ends_at = (p_last_day + 1)::timestamp at time zone v_location.time_zone, max_uses = p_max_uses,
      listed = p_listed, active = p_active, version = version + 1
    where id = p_offer_id;
  end if;
  perform private.audit(v_org, p_location_id, 'offer.saved', 'offer', v_id, jsonb_build_object('code', v_code));
  return v_id;
end;
$$;

-- The full code is in this answer only. The database keeps a keyed hash and the last four characters.
-- The code follows from the key of the request, so repeating the request shows the same voucher again.
create function api.issue_voucher(p_location_id uuid, p_amount integer, p_last_day date, p_note text, p_key uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'vouchers.write');
  v_note text := nullif(trim(p_note), '');
  v_code text := private.voucher_code(private.keyed_hash('voucher:' || p_location_id || ':' || p_key));
  v_location app.locations;
  v_row app.vouchers;
begin
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  v_row := private.lock_voucher(v_org, v_code);
  if v_row.id is null then
    perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
      'amount', case when p_amount is null or p_amount not between 100 and 50000 then 'Enter an amount from 1 to 500.' end,
      'lastDay', case when p_last_day is null or p_last_day not between current_date + 1 and current_date + 1095
        then 'Choose a day within the next three years.' end,
      'note', case when v_note is not null and not private.is_text(v_note, 1, 200)
        then 'Keep the note under 200 characters.' end)));
    perform private.count_demo_write(v_org);
    insert into app.vouchers (org_id, location_id, code_hash, last_four, currency, face_minor, expires_at, note)
    values (v_org, p_location_id, private.keyed_hash('voucher-code:' || v_code), right(v_code, 4), v_location.currency, p_amount,
      (p_last_day + 1)::timestamp at time zone v_location.time_zone, v_note)
    returning * into v_row;
    perform private.move_voucher(v_row.id, p_location_id, 'issue', p_amount, null, null);
    perform private.audit(v_org, p_location_id, 'voucher.issued', 'voucher', v_row.id,
      jsonb_build_object('code', v_row.last_four, 'amount', p_amount));
  end if;
  return jsonb_build_object('id', v_row.id, 'code', v_code);
end;
$$;

create function private.require_voucher(p_voucher_id uuid) returns app.vouchers
language plpgsql stable set search_path = '' as $$
declare
  v_row app.vouchers;
begin
  perform private.require_user();
  select * into v_row from app.vouchers where id = p_voucher_id;
  if v_row.id is null or not exists (select 1 from private.my_branches() b where b.location_id = v_row.location_id) then
    perform private.fail(404, 'not_found', 'This voucher was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'vouchers.write');
  return v_row;
end;
$$;

create function api.get_voucher(p_voucher_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row app.vouchers := private.require_voucher(p_voucher_id);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount_minor,
      'balance', m.balance_after, 'at', m.created_at, 'city', l.city,
      'order', (select reference from app.orders where id = m.order_id)) order by m.id desc), '[]')
    from app.voucher_movements m join app.locations l on l.id = m.location_id where m.voucher_id = v_row.id);
end;
$$;

create function api.set_voucher(p_voucher_id uuid, p_version integer, p_active boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.vouchers := private.require_voucher(p_voucher_id);
begin
  perform private.lock_bookings(v_row.location_id);
  update app.vouchers set active = p_active, version = version + 1 where id = p_voucher_id and version = p_version;
  if not found then
    perform private.fail(409, 'changed_elsewhere', 'This voucher has changed. Load the latest version, then try again.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  perform private.audit(v_row.org_id, v_row.location_id, case when p_active then 'voucher.restored' else 'voucher.withdrawn' end,
    'voucher', p_voucher_id, jsonb_build_object('code', v_row.last_four));
end;
$$;

create function api.get_payments(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'tender.write');
  return (select jsonb_build_object('version', l.version, 'deposit', l.deposit_minor, 'depositFrom', l.deposit_from,
      'manual', l.confirm_manually, 'demo', not private.is_public_org(l.org_id), 'scenario', l.payment_scenario,
      'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'method', p.method, 'amount', p.amount_minor,
          'status', p.status, 'declined', p.declined, 'at', p.created_at,
          'kind', case when p.reservation_id is null then 'order' else 'deposit' end,
          'reference', coalesce(r.reference, o.reference), 'startsAt', r.starts_at,
          'voucher', (select last_four from app.vouchers where id = p.voucher_id),
          'left', private.payment_left(p.id),
          'attempts', (select count(*) from app.payment_attempts a where a.payment_id = p.id),
          'events', (select coalesce(jsonb_agg(jsonb_build_object('kind', e.kind, 'amount', e.amount_minor,
              'reason', e.reason, 'at', e.created_at) order by e.id), '[]')
            from app.payment_events e where e.payment_id = p.id)) order by p.created_at desc, p.id), '[]')
        from (select * from app.payments where location_id = l.id order by created_at desc limit 100) p
        left join app.reservations r on r.id = p.reservation_id left join app.orders o on o.id = p.order_id))
    from app.locations l where l.id = p_location_id);
end;
$$;

-- Gives back money that no bill has used. What a bill has used is refunded at the till.
create function api.refund_online_payment(p_payment_id uuid, p_amount integer, p_reason text, p_key uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text := trim(p_reason);
  v_row app.payments;
  v_seen app.payment_events;
  v_key bytea := private.keyed_hash('online-refund:' || p_key);
begin
  perform private.require_user();
  select * into v_row from app.payments where id = p_payment_id;
  if v_row.id is null or not exists (select 1 from private.my_branches() b where b.location_id = v_row.location_id) then
    perform private.fail(404, 'not_found', 'This payment was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'refund.write');
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  perform private.lock_bookings(v_row.location_id);
  select * into v_seen from app.payment_events where key_hash = v_key;
  if found then
    if (v_seen.payment_id, v_seen.amount_minor) is distinct from (p_payment_id, p_amount) then
      perform private.fail(409, 'not_allowed', 'This refund was already recorded. Reload the page.');
    end if;
    return;
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'amount', case when p_amount is null or p_amount not between 1 and private.payment_left(p_payment_id)
      then 'Enter an amount up to what is left of this payment.' end,
    'reason', case when not coalesce(private.is_text(v_reason, 1, 200), false)
      then 'Give a reason of up to 200 characters.' end)));
  perform private.count_demo_write(v_row.org_id);
  perform private.give_back(p_payment_id, p_amount, v_reason, v_key);
  perform private.audit(v_row.org_id, v_row.location_id, 'payment.refunded', 'payment', p_payment_id,
    jsonb_build_object('amount', p_amount));
end;
$$;

create function api.save_deposit(p_location_id uuid, p_version integer, p_amount integer, p_from integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'amount', case when p_amount is null or p_amount not between 0 and 10000 then 'Enter 0 to 100 for each guest.' end,
    'from', case when p_from is null or p_from not between 1 and 60 then 'Enter 1 to 60 guests.' end)));
  perform private.lock_location(p_location_id, p_version);
  perform private.count_demo_write(v_org);
  update app.locations set deposit_minor = p_amount, deposit_from = p_from, version = version + 1 where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.deposit_changed', 'location', p_location_id);
end;
$$;

-- Lets a visitor see what happens when a payment fails. It works in a private demo only.
create function api.set_payment_scenario(p_location_id uuid, p_scenario text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  if p_scenario is null or p_scenario not in ('paid', 'declined', 'slow', 'late', 'silent') then
    perform private.fail(400, 'invalid', 'Choose an answer from the list.');
  elsif not exists (select 1 from app.organizations where id = v_org and kind = 'demo') then
    perform private.fail(409, 'not_allowed', 'Test answers exist only in a private demo.');
  end if;
  perform private.lock_bookings(p_location_id);
  perform private.count_demo_write(v_org);
  update app.locations set payment_scenario = p_scenario where id = p_location_id;
end;
$$;

grant execute on function api.quote_order(uuid, jsonb, boolean, text), api.pay(text, text, uuid), api.check_payment(text, text),
  api.pay_with_voucher(text, text, uuid),
  api.place_order(uuid, jsonb, text, timestamptz, text, text, text, text, text, boolean, uuid, text) to anon, authenticated;
grant execute on function
  api.quote_till_order(uuid, jsonb, text, integer), api.check_voucher(uuid, text),
  api.add_payment(uuid, integer, text, integer, integer, uuid[], uuid, text),
  api.send_till_order(uuid, uuid, uuid, integer, text, integer, jsonb, text, text, uuid, text, integer, text),
  api.save_voucher(text), api.my_vouchers(), api.get_offers(uuid),
  api.save_offer(uuid, uuid, integer, text, text, integer, text[], uuid[], date, date, integer, boolean, boolean),
  api.issue_voucher(uuid, integer, date, text, uuid), api.get_voucher(uuid), api.set_voucher(uuid, integer, boolean),
  api.get_payments(uuid), api.refund_online_payment(uuid, integer, text, uuid),
  api.save_deposit(uuid, integer, integer, integer), api.set_payment_scenario(uuid, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Demos

-- The sample offers and deposit rules, two vouchers, and one paid deposit.
create function private.fill_demo_money(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_place app.locations;
  v_booking app.reservations;
  v_id uuid := gen_random_uuid();
  v_code text;
begin
  update app.locations mine set deposit_minor = s.deposit_minor, deposit_from = s.deposit_from
  from app.locations s join app.organizations o on o.id = s.org_id and o.kind = 'portfolio'
  where mine.org_id = p_org_id and s.slug = mine.slug;
  insert into app.promotions (org_id, location_id, code, name, rate, channels, dishes, starts_at, ends_at, max_uses, listed)
  select p_org_id, mine.id, p.code, p.name, p.rate, p.channels,
    array(select m.id from app.menu_items m join app.menu_items theirs on theirs.code = m.code and theirs.id = any (p.dishes)
      where m.location_id = mine.id and m.on_menu), p.starts_at, p.ends_at, p.max_uses, p.listed
  from app.promotions p join app.locations l on l.id = p.location_id
  join app.organizations o on o.id = l.org_id and o.kind = 'portfolio'
  join app.locations mine on mine.org_id = p_org_id and mine.slug = l.slug where p.active;
  for v_place in select * from app.locations where org_id = p_org_id order by slug loop
    v_id := gen_random_uuid();
    v_code := private.voucher_code(private.keyed_hash('voucher:' || v_id));
    insert into app.vouchers (id, org_id, location_id, code_hash, last_four, currency, face_minor, expires_at, note)
    values (v_id, p_org_id, v_place.id, private.keyed_hash('voucher-code:' || v_code), right(v_code, 4), v_place.currency,
      5000, now() + interval '12 months', 'Sample voucher');
    perform private.move_voucher(v_id, v_place.id, 'issue', 5000, null, null);
    select * into v_booking from app.reservations where location_id = v_place.id and status = 'confirmed'
    order by party_size desc, starts_at limit 1;
    if found and v_place.deposit_minor > 0 then
      insert into app.payments (org_id, location_id, reservation_id, method, amount_minor, currency, status)
      values (p_org_id, v_place.id, v_booking.id, 'simulated', v_place.deposit_minor * v_booking.party_size,
        v_place.currency, 'waiting') returning id into v_id;
      insert into app.payment_events (org_id, location_id, payment_id, kind, amount_minor, reason, key_hash)
      values (p_org_id, v_place.id, v_id, 'captured', v_place.deposit_minor * v_booking.party_size, 'Simulated payment',
        private.keyed_hash('capture:' || v_id));
      update app.payments set status = 'paid' where id = v_id;
    end if;
  end loop;
end;
$$;

create or replace function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_order app.orders;
begin
  perform private.fill_demo_guest_orders(p_org_id, p_user_id);
  perform private.fill_demo_stock(p_org_id);
  perform private.fill_demo_money(p_org_id);
  -- The order from the table is already cooking, so the kitchen and the till are not empty.
  for v_order in select * from app.orders where org_id = p_org_id and channel = 'table' order by id loop
    v_order := private.set_order_status(v_order, 'accepted', 'system', null);
    perform private.set_order_status(v_order, 'preparing', 'system', null);
  end loop;
end;
$$;

create or replace function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  delete from app.tender_items where org_id = p_org_id;
  update app.menu_items set recipe_id = null, out_of_stock = false where org_id = p_org_id;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.stock_movements where org_id = p_org_id;
  delete from app.tenders where org_id = p_org_id and kind = 'refund';
  delete from app.tenders where org_id = p_org_id;
  delete from app.voucher_movements where org_id = p_org_id;
  delete from app.payment_events where org_id = p_org_id;
  delete from app.payment_attempts where org_id = p_org_id;
  delete from app.payments where org_id = p_org_id;
  delete from app.vouchers where org_id = p_org_id;
  delete from app.promotion_uses where org_id = p_org_id;
  delete from app.promotions where org_id = p_org_id;
  delete from app.order_events where org_id = p_org_id;
  delete from app.kitchen_ticket_items where org_id = p_org_id;
  delete from app.kitchen_tickets where org_id = p_org_id;
  delete from app.order_items where org_id = p_org_id;
  delete from app.recipe_lines where org_id = p_org_id;
  delete from app.recipes where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.receipts where org_id = p_org_id;
  delete from app.purchase_lines where org_id = p_org_id;
  delete from app.purchases where org_id = p_org_id;
  delete from app.suppliers where org_id = p_org_id;
  delete from app.ingredients where org_id = p_org_id;
  delete from app.orders where org_id = p_org_id;
  delete from app.bills where org_id = p_org_id;
  perform private.empty_demo_floor(p_org_id);
end;
$$;
