-- Phase 8: the till and the kitchen.
-- Every accepted order gets one kitchen ticket and joins one bill. Payments are simulated records.

-- ---------------------------------------------------------------------------
-- Tables

create table app.bills (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  -- Empty for a takeaway or a pickup.
  table_id uuid,
  reservation_id uuid references app.reservations on delete restrict,
  contact_id uuid,
  guests smallint check (guests between 1 and 99),
  currency text not null check (currency in ('GBP', 'EUR')),
  version integer not null default 1,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict,
  foreign key (location_id, table_id) references app.dining_tables (location_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
-- A table has one open bill at a time.
create unique index bills_one_per_table on app.bills (location_id, table_id)
  where closed_at is null and table_id is not null;
create index bills_open on app.bills (location_id) where closed_at is null;
create index bills_closed on app.bills (location_id, closed_at);
create index bills_reservation on app.bills (reservation_id) where reservation_id is not null;
create index bills_contact on app.bills (contact_id) where contact_id is not null;
create trigger bills_touch before update on app.bills
  for each row execute function private.touch_updated_at();

alter table app.orders add column bill_id uuid;
alter table app.orders add foreign key (org_id, location_id, bill_id)
  references app.bills (org_id, location_id, id) on delete restrict;
create index orders_bill on app.orders (bill_id) where bill_id is not null;
alter table app.order_items add unique (org_id, location_id, id);

-- Money taken and given back. A row never changes. No real money moves anywhere in this project.
create table app.tenders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  bill_id uuid not null,
  kind text not null check (kind in ('payment', 'refund')),
  method text not null check (method in ('cash', 'card')),
  amount_minor integer not null check (amount_minor > 0),
  -- What the guest handed over, for the change.
  received_minor integer check (received_minor >= amount_minor),
  refund_of uuid references app.tenders on delete restrict,
  reason text check (char_length(reason) between 1 and 200),
  actor_user_id uuid,
  key_hash bytea not null unique,
  created_at timestamptz not null default now(),
  check ((kind = 'refund') = (refund_of is not null) and (kind = 'refund') = (reason is not null)),
  check (received_minor is null or (kind = 'payment' and method = 'cash')),
  foreign key (org_id, location_id, bill_id) references app.bills (org_id, location_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
create index tenders_bill on app.tenders (org_id, location_id, bill_id);
create index tenders_refund on app.tenders (refund_of) where refund_of is not null;
create trigger tenders_protect before update or delete on app.tenders
  for each row execute function private.protect_history();
create trigger tenders_no_truncate before truncate on app.tenders
  for each statement execute function private.protect_history();

-- Dishes that one guest paid for. The key lets nobody pay for the same line twice.
create table app.tender_items (
  order_item_id uuid primary key,
  org_id uuid not null,
  location_id uuid not null,
  tender_id uuid not null,
  foreign key (org_id, location_id, order_item_id) references app.order_items (org_id, location_id, id)
    on delete restrict,
  foreign key (org_id, location_id, tender_id) references app.tenders (org_id, location_id, id) on delete restrict
);
create index tender_items_tender on app.tender_items (org_id, location_id, tender_id);

-- One ticket for each order. Its state is the state of the order, so the two cannot disagree.
create table app.kitchen_tickets (
  order_id uuid primary key,
  org_id uuid not null,
  location_id uuid not null,
  queued_at timestamptz not null default now(),
  started_at timestamptz,
  ready_at timestamptz,
  handed_at timestamptz,
  cancelled_at timestamptz,
  -- The kitchen has seen that it was cancelled.
  dismissed_at timestamptz,
  foreign key (org_id, location_id, order_id) references app.orders (org_id, location_id, id) on delete restrict
);
create index kitchen_tickets_queue on app.kitchen_tickets (location_id, queued_at);
create table app.kitchen_ticket_items (
  order_item_id uuid primary key,
  org_id uuid not null,
  location_id uuid not null,
  order_id uuid not null references app.kitchen_tickets on delete restrict,
  done_at timestamptz,
  foreign key (org_id, location_id, order_item_id) references app.order_items (org_id, location_id, id)
    on delete restrict
);
create index kitchen_ticket_items_order on app.kitchen_ticket_items (order_id);

alter table app.bills enable row level security;
alter table app.tenders enable row level security;
alter table app.tender_items enable row level security;
alter table app.kitchen_tickets enable row level security;
alter table app.kitchen_ticket_items enable row level security;

-- ---------------------------------------------------------------------------
-- Bills

create function private.bill_sums(p_bill_id uuid, out total bigint, out tax bigint, out paid bigint, out due bigint)
language sql stable set search_path = '' as $$
  select o.total, o.tax, t.paid, o.total - t.paid
  from (select coalesce(sum(total_minor), 0) as total, coalesce(sum(tax_minor), 0) as tax from app.orders
      where bill_id = p_bill_id and status not in ('rejected', 'cancelled')) o,
    (select coalesce(sum(case kind when 'payment' then amount_minor else -amount_minor end), 0) as paid
      from app.tenders where bill_id = p_bill_id) t;
$$;

-- The open bill of a table, or a new one. The booking that sits there comes along.
create function private.bill_for(p_location app.locations, p_table_id uuid, p_contact_id uuid, p_guests integer)
returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  v_id uuid;
  v_booking app.reservations;
begin
  if p_table_id is not null then
    select id into v_id from app.bills
    where location_id = p_location.id and table_id = p_table_id and closed_at is null;
    if found then
      update app.bills set version = version + 1, guests = coalesce(p_guests, guests) where id = v_id;
      return v_id;
    end if;
    select r.* into v_booking from app.table_occupancy o join app.reservations r on r.id = o.reservation_id
    where o.table_id = p_table_id and o.active and o.span @> now() and r.status = 'seated';
  end if;
  insert into app.bills (org_id, location_id, table_id, reservation_id, contact_id, guests, currency)
  values (p_location.org_id, p_location.id, p_table_id, v_booking.id, p_contact_id,
    coalesce(p_guests, v_booking.party_size), p_location.currency)
  returning id into v_id;
  return v_id;
end;
$$;

-- Runs inside the transaction that changes the order. Phase 9 adds the stock here.
create or replace function private.after_order_status(p_row app.orders, p_from app.order_status) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_location app.locations;
  v_bill uuid := p_row.bill_id;
begin
  perform private.queue(p_row.org_id, p_row.location_id, 'order.' || p_row.status, p_row.id,
    p_row.id || ':' || p_row.version);
  case p_row.status
    when 'accepted' then
      if v_bill is null then
        select * into v_location from app.locations where id = p_row.location_id;
        v_bill := private.bill_for(v_location, p_row.table_id,
          case when p_row.table_id is null then p_row.contact_id end, null);
        update app.orders set bill_id = v_bill where id = p_row.id;
      end if;
      insert into app.kitchen_tickets (order_id, org_id, location_id)
      values (p_row.id, p_row.org_id, p_row.location_id);
      insert into app.kitchen_ticket_items (order_item_id, org_id, location_id, order_id)
      select id, org_id, location_id, order_id from app.order_items where order_id = p_row.id;
    when 'preparing' then
      update app.kitchen_tickets set started_at = now() where order_id = p_row.id;
    when 'ready' then
      update app.kitchen_tickets set ready_at = now() where order_id = p_row.id;
      update app.kitchen_ticket_items set done_at = now() where order_id = p_row.id and done_at is null;
    when 'served', 'collected' then
      update app.kitchen_tickets set handed_at = now() where order_id = p_row.id;
    when 'cancelled' then
      update app.kitchen_tickets set cancelled_at = now() where order_id = p_row.id;
      if v_bill is not null then
        update app.bills set version = version + 1 where id = v_bill;
        if (select due from private.bill_sums(v_bill)) < 0
          or exists (select 1 from app.tender_items t join app.order_items i on i.id = t.order_item_id
            where i.order_id = p_row.id and private.tender_left(t.tender_id) > 0) then
          perform private.fail(409, 'not_allowed', 'This order is already paid for. Refund the payment first.');
        end if;
      end if;
    else null;
  end case;
end;
$$;

-- What can still be given back from one payment.
create function private.tender_left(p_tender_id uuid) returns bigint
language sql stable set search_path = '' as $$
  select t.amount_minor - coalesce((select sum(r.amount_minor) from app.tenders r where r.refund_of = t.id), 0)
  from app.tenders t where t.id = p_tender_id and t.kind = 'payment';
$$;

-- One lock per restaurant puts orders, bills and bookings in a single line, so they cannot deadlock.
create or replace function api.set_order_status(p_order_id uuid, p_version integer, p_status text, p_reason text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_row app.orders;
begin
  if p_status is null or p_status not in ('accepted', 'rejected', 'cancelled', 'preparing', 'ready', 'served',
    'collected') then
    perform private.fail(400, 'invalid', 'Choose what happens to the order.');
  end if;
  v_row := private.require_order(p_order_id,
    case when p_status in ('preparing', 'ready') then 'kitchen.write' else 'orders.write' end);
  perform private.lock_bookings(v_row.location_id);
  v_row := private.lock_order(p_order_id, p_version);
  -- Food that is being cooked is lost, so a manager decides.
  if p_status = 'cancelled' and v_row.status = 'preparing' then
    perform private.require_branch(v_row.location_id, 'branch.write');
  end if;
  if p_status in ('rejected', 'cancelled') and not coalesce(private.is_text(v_reason, 1, 200), false) then
    perform private.fail_fields('{"reason": "Give a reason of up to 200 characters. The guest reads it."}');
  end if;
  perform private.count_demo_write(v_row.org_id);
  perform private.set_order_status(v_row, p_status::app.order_status, 'staff',
    case when p_status in ('rejected', 'cancelled') then v_reason end);
end;
$$;

create function private.require_bill(p_bill_id uuid, p_capability text) returns app.bills
language plpgsql stable set search_path = '' as $$
declare
  v_row app.bills;
begin
  perform private.require_user();
  select b.* into v_row from app.bills b
  where b.id = p_bill_id and b.location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This bill was not found.');
  end if;
  perform private.require_branch(v_row.location_id, p_capability);
  return v_row;
end;
$$;

create function private.lock_bill(p_bill_id uuid, p_version integer) returns app.bills
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.bills;
begin
  select * into v_row from app.bills where id = p_bill_id for update;
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere', 'This bill has changed. Check it again, then try once more.');
  end if;
  if v_row.closed_at is not null then
    perform private.fail(409, 'not_allowed', 'This bill is closed.');
  end if;
  return v_row;
end;
$$;

create function private.bill_summary(p_row app.bills) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'version', p_row.version, 'tableId', p_row.table_id,
    'table', (select code from app.dining_tables where id = p_row.table_id),
    'name', (select name from app.guest_contacts where id = p_row.contact_id), 'guests', p_row.guests,
    'currency', p_row.currency, 'openedAt', p_row.opened_at, 'closedAt', p_row.closed_at,
    'total', s.total, 'tax', s.tax, 'paid', s.paid, 'due', s.due,
    'cooking', (select count(*) from app.orders o where o.bill_id = p_row.id and o.status in ('accepted', 'preparing')),
    'ready', (select count(*) from app.orders o where o.bill_id = p_row.id and o.status = 'ready'))
  from private.bill_sums(p_row.id) s;
$$;

-- Everything the till shows: tables, open bills and the bills closed today.
create function api.get_till(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
begin
  perform private.require_branch(p_location_id, 'orders.write');
  select time_zone into v_zone from app.locations where id = p_location_id;
  return jsonb_build_object(
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'area', a.name,
        'seats', t.max_guests,
        'seated', (select r.party_size from app.table_occupancy o join app.reservations r on r.id = o.reservation_id
          where o.table_id = t.id and o.active and o.span @> now() and r.status = 'seated' limit 1))
        order by a.position, a.name, length(t.code), t.code), '[]')
      from app.dining_tables t join app.dining_areas a on a.id = t.area_id
      where t.location_id = p_location_id and t.active),
    'open', (select coalesce(jsonb_agg(private.bill_summary(b) order by b.opened_at, b.id), '[]')
      from app.bills b where b.location_id = p_location_id and b.closed_at is null),
    'closed', (select coalesce(jsonb_agg(private.bill_summary(b) order by b.closed_at desc, b.id), '[]')
      from (select * from app.bills x where x.location_id = p_location_id
        and x.closed_at >= (date_trunc('day', now() at time zone v_zone) at time zone v_zone)
        order by x.closed_at desc limit 200) b));
end;
$$;

create function api.get_till_menu(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'orders.write');
  return (select jsonb_build_object('id', l.id, 'slug', l.slug, 'city', l.city, 'restaurant', l.name,
      'currency', l.currency, 'timeZone', l.time_zone, 'takesOrders', l.takes_orders,
      'leadMinutes', l.pickup_lead_minutes, 'demo', not private.is_public_org(l.org_id),
      'sections', coalesce((select v.content -> 'sections' from app.documents d
        join app.document_versions v on v.document_id = d.id and v.number = d.published_number
        where d.location_id = l.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en'), '[]'),
      'soldOut', (select coalesce(jsonb_agg(m.code), '[]') from app.menu_items m
        where m.location_id = l.id and m.sold_out))
    from app.locations l where l.id = p_location_id);
end;
$$;

create function api.quote_till_order(p_location_id uuid, p_lines jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.require_branch(p_location_id, 'orders.write');
  select * into v_location from app.locations where id = p_location_id;
  return private.price_order(v_location, p_lines);
end;
$$;

create function api.get_bill(p_bill_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'orders.write');
begin
  return private.bill_summary(v_row) || jsonb_build_object(
    'restaurant', (select l.name || ', ' || l.city from app.locations l where l.id = v_row.location_id),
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
        'amount', t.amount_minor, 'received', t.received_minor, 'reason', t.reason, 'at', t.created_at,
        'left', coalesce(private.tender_left(t.id), 0),
        'actor', private.actor_name(t.org_id, 'staff', t.actor_user_id)) order by t.created_at, t.id), '[]')
      from app.tenders t where t.bill_id = v_row.id));
end;
$$;

-- Staff enter an order. It goes to the kitchen at once, and joins the bill or opens one.
create function api.send_till_order(
  p_location_id uuid, p_bill_id uuid, p_table_id uuid, p_guests integer, p_name text, p_ready_minutes integer,
  p_lines jsonb, p_quote text, p_note text, p_key uuid
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'orders.write');
  v_name text := nullif(trim(p_name), '');
  v_note text := nullif(trim(p_note), '');
  v_location app.locations;
  v_bill app.bills;
  v_seen private.order_keys;
  v_request bytea;
  v_table uuid := p_table_id;
  v_contact uuid;
  v_priced jsonb;
  v_row app.orders;
begin
  if p_key is null or (p_bill_id is not null and p_table_id is not null) then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  v_request := private.keyed_hash(jsonb_build_array('till', p_location_id, p_bill_id, p_table_id, p_guests, v_name,
    p_ready_minutes, p_lines, p_quote, v_note)::text);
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
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 300)
      then 'Keep the note under 300 characters.' end)));
  v_priced := private.price_order(v_location, p_lines);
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
  update app.orders set bill_id = v_bill.id where id = v_row.id returning * into v_row;
  perform private.set_order_status(v_row, 'accepted', 'staff', null);
  insert into private.order_keys (key_hash, request_hash, order_id)
  values (private.keyed_hash('till:' || p_key), v_request, v_row.id);
  return v_bill.id;
end;
$$;

create function api.move_bill(p_bill_id uuid, p_version integer, p_table_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'orders.write');
  v_code text;
begin
  perform private.lock_bookings(v_row.location_id);
  v_row := private.lock_bill(p_bill_id, p_version);
  select code into v_code from app.dining_tables where id = p_table_id and location_id = v_row.location_id and active;
  if v_code is null then
    perform private.fail_fields('{"table": "Choose a table."}');
  elsif v_row.table_id is null then
    perform private.fail(409, 'not_allowed', 'A takeaway has no table to move from.');
  elsif exists (select 1 from app.bills where location_id = v_row.location_id and table_id = p_table_id
    and closed_at is null) then
    perform private.fail(409, 'not_allowed', format('Table %s already has an open bill.', v_code));
  end if;
  perform private.count_demo_write(v_row.org_id);
  update app.bills set table_id = p_table_id, version = version + 1 where id = p_bill_id;
  update app.orders set table_id = p_table_id where bill_id = p_bill_id;
  perform private.audit(v_row.org_id, v_row.location_id, 'bill.moved', 'bill', p_bill_id,
    jsonb_build_object('table', v_code));
end;
$$;

-- Records a payment. Nothing is charged. The amount can never be more than what is still due.
create function api.add_payment(
  p_bill_id uuid, p_version integer, p_method text, p_amount integer, p_received integer, p_items uuid[], p_key uuid
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'tender.write');
  v_seen app.tenders;
  v_amount bigint := p_amount;
  v_count integer;
  v_due bigint;
  v_id uuid;
begin
  if p_key is null or p_method is null or p_method not in ('cash', 'card') then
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
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'amount', case when v_amount is null or v_amount < 1 then 'Enter an amount.'
      when v_amount > v_due then 'This is more than what is still due.' end,
    'received', case when p_received is not null and (p_method <> 'cash' or p_received not between v_amount and 10000000)
      then 'Enter at least the amount to pay.' end)));
  perform private.count_demo_write(v_row.org_id);
  insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, received_minor, actor_user_id, key_hash)
  values (v_row.org_id, v_row.location_id, p_bill_id, 'payment', p_method, v_amount, p_received, auth.uid(),
    private.keyed_hash('tender:' || p_key))
  returning id into v_id;
  insert into app.tender_items (order_item_id, org_id, location_id, tender_id)
  select x, v_row.org_id, v_row.location_id, v_id from unnest(p_items) x;
  update app.bills set version = version + 1 where id = p_bill_id;
end;
$$;

create function api.refund_payment(p_payment_id uuid, p_amount integer, p_reason text, p_key uuid) returns void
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
  insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, refund_of, reason, actor_user_id, key_hash)
  values (v_bill.org_id, v_bill.location_id, v_bill.id, 'refund', v_payment.method, p_amount, p_payment_id, v_reason,
    auth.uid(), private.keyed_hash('refund:' || p_key));
  -- Dishes paid for by a payment that was given back in full can be paid for again.
  if private.tender_left(p_payment_id) = 0 then
    delete from app.tender_items where tender_id = p_payment_id;
  end if;
  update app.bills set version = version + 1 where id = v_bill.id;
  perform private.audit(v_bill.org_id, v_bill.location_id, 'bill.refunded', 'bill', v_bill.id,
    jsonb_build_object('amount', p_amount));
end;
$$;

-- Ends the visit. The orders become finished, and so does the booking that sat at the table.
create function api.close_bill(p_bill_id uuid, p_version integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.bills := private.require_bill(p_bill_id, 'tender.write');
  v_order app.orders;
  v_booking app.reservations;
begin
  perform private.lock_bookings(v_row.location_id);
  v_row := private.lock_bill(p_bill_id, p_version);
  if (select due from private.bill_sums(p_bill_id)) <> 0 then
    perform private.fail(409, 'not_allowed', 'This bill is not paid yet.');
  elsif exists (select 1 from app.orders where bill_id = p_bill_id and status in ('accepted', 'preparing', 'ready')) then
    perform private.fail(409, 'not_allowed', 'An order on this bill has not reached the guest yet.');
  elsif v_row.table_id is not null and exists (select 1 from app.orders where location_id = v_row.location_id
    and table_id = v_row.table_id and status = 'placed') then
    perform private.fail(409, 'not_allowed', 'This table has sent an order that waits for an answer.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  for v_order in select * from app.orders where bill_id = p_bill_id and status in ('served', 'collected')
    order by id for update loop
    perform private.set_order_status(v_order, 'completed', 'staff', null);
  end loop;
  update app.bills set closed_at = now(), version = version + 1 where id = p_bill_id;
  select * into v_booking from app.reservations where id = v_row.reservation_id and status = 'seated' for update;
  if found then
    perform private.set_booking_status(v_booking, 'completed', 'staff', null);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Kitchen. It never sees a name, a contact or an amount.

create function api.list_tickets(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'kitchen.read');
  return jsonb_build_object('now', now(), 'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'reference', o.reference, 'status', o.status, 'version', o.version, 'mode', o.mode,
      'table', (select code from app.dining_tables where id = o.table_id), 'dueAt', o.pickup_at,
      'queuedAt', t.queued_at, 'startedAt', t.started_at, 'readyAt', t.ready_at, 'handedAt', t.handed_at,
      'note', o.note,
      'lines', (select jsonb_agg(jsonb_build_object('id', i.id, 'quantity', i.quantity, 'name', i.name,
          'options', (select coalesce(jsonb_agg(x ->> 'name'), '[]') from jsonb_array_elements(i.options) x),
          'note', i.note, 'done', k.done_at is not null) order by i.position)
        from app.order_items i join app.kitchen_ticket_items k on k.order_item_id = i.id where i.order_id = o.id))
      order by coalesce(o.pickup_at, t.queued_at), o.id), '[]')
    from app.kitchen_tickets t join app.orders o on o.id = t.order_id
    where t.location_id = p_location_id and (o.status in ('accepted', 'preparing', 'ready')
      or (o.status = 'cancelled' and t.dismissed_at is null)
      or t.handed_at > now() - interval '30 minutes')));
end;
$$;

create function api.mark_dish(p_line_id uuid, p_done boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order app.orders;
begin
  v_order := private.require_order((select order_id from app.kitchen_ticket_items where order_item_id = p_line_id),
    'kitchen.write');
  perform private.lock_bookings(v_order.location_id);
  select * into v_order from app.orders where id = v_order.id;
  if p_done is null or v_order.status not in ('accepted', 'preparing') then
    perform private.fail(409, 'not_allowed', 'This ticket is not being cooked.');
  end if;
  perform private.count_demo_write(v_order.org_id);
  update app.kitchen_ticket_items set done_at = case when p_done then coalesce(done_at, now()) end
  where order_item_id = p_line_id;
end;
$$;

create function api.dismiss_ticket(p_order_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order app.orders := private.require_order(p_order_id, 'kitchen.write');
begin
  if v_order.status <> 'cancelled' then
    perform private.fail(409, 'not_allowed', 'This ticket is still needed.');
  end if;
  perform private.count_demo_write(v_order.org_id);
  update app.kitchen_tickets set dismissed_at = coalesce(dismissed_at, now()) where order_id = p_order_id;
end;
$$;

grant execute on function api.get_till(uuid), api.get_till_menu(uuid), api.quote_till_order(uuid, jsonb),
  api.get_bill(uuid),
  api.send_till_order(uuid, uuid, uuid, integer, text, integer, jsonb, text, text, uuid),
  api.move_bill(uuid, integer, uuid),
  api.add_payment(uuid, integer, text, integer, integer, uuid[], uuid),
  api.refund_payment(uuid, integer, text, uuid), api.close_bill(uuid, integer),
  api.list_tickets(uuid), api.mark_dish(uuid, boolean), api.dismiss_ticket(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Demos

alter function private.fill_demo(uuid, uuid) rename to fill_demo_guest_orders;

create function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_order app.orders;
begin
  perform private.fill_demo_guest_orders(p_org_id, p_user_id);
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
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.tenders where org_id = p_org_id and kind = 'refund';
  delete from app.tenders where org_id = p_org_id;
  delete from app.order_events where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.kitchen_ticket_items where org_id = p_org_id;
  delete from app.kitchen_tickets where org_id = p_org_id;
  delete from app.order_items where org_id = p_org_id;
  delete from app.orders where org_id = p_org_id;
  delete from app.bills where org_id = p_org_id;
  perform private.empty_demo_floor(p_org_id);
end;
$$;
