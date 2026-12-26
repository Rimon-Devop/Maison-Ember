-- Phase 7: orders for pickup and from a table, priced by the server.
-- A browser sends dishes, choices and quantities. It never sends a price that is trusted.

alter table app.locations
  add column takes_orders boolean not null default false,
  add column table_orders boolean not null default false,
  add column pickup_lead_minutes integer not null default 30 check (pickup_lead_minutes between 10 and 240),
  add column pickups_per_slot integer not null default 6 check (pickups_per_slot between 1 and 50),
  -- An example rate, in hundredths of a percent. Prices on the menu already include it.
  add column tax_rate integer not null default 0 check (tax_rate between 0 and 3000);
grant select (takes_orders, table_orders, tax_rate) on app.locations to anon, authenticated;

create or replace view api.public_locations with (security_invoker = true) as
  select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale,
    l.intro, l.access_note, l.booking_window_days, l.min_notice_minutes, l.max_party,
    l.slot_minutes, l.seating_minutes,
    coalesce((select jsonb_agg(jsonb_build_object(
        'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
        order by p.day_of_week, p.start_minute)
      from app.service_periods p where p.location_id = l.id), '[]') as hours,
    l.id as location_id, l.confirm_manually, private.takes_bookings(l.id) as takes_bookings,
    l.takes_orders, l.table_orders
  from app.locations l
  where l.published and l.archived_at is null and private.is_public_org(l.org_id);

-- Raising this number makes every printed code for the table stop working.
alter table app.dining_tables add column link_version integer not null default 1;
alter table app.dining_tables add unique (location_id, id);

create type app.order_status as enum ('placed', 'accepted', 'preparing', 'ready', 'served', 'collected',
  'completed', 'rejected', 'cancelled');

create table app.orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  contact_id uuid,
  reference text not null unique check (reference ~ '^[A-HJ-NP-Z2-9]{8}$'),
  channel text not null check (channel in ('online', 'table', 'staff')),
  mode text not null check (mode in ('pickup', 'dine_in')),
  table_id uuid,
  status app.order_status not null default 'placed',
  pickup_at timestamptz,
  time_zone text not null,
  note text check (char_length(note) <= 300),
  -- Copied when the order is made. A later change of the menu or the rate does not touch it.
  menu_version integer not null,
  currency text not null check (currency in ('GBP', 'EUR')),
  tax_rate integer not null,
  subtotal_minor integer not null check (subtotal_minor > 0),
  discount_minor integer not null default 0 check (discount_minor >= 0),
  tax_minor integer not null check (tax_minor >= 0),
  total_minor integer not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_minor = subtotal_minor - discount_minor and tax_minor <= total_minor and total_minor >= 0),
  check ((mode = 'pickup') = (pickup_at is not null)),
  check (mode = 'dine_in' or table_id is null),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict,
  foreign key (location_id, table_id) references app.dining_tables (location_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
create index orders_day on app.orders (location_id, created_at);
create index orders_pickup on app.orders (location_id, pickup_at) where pickup_at is not null;
create index orders_contact on app.orders (contact_id);
create index orders_table on app.orders (location_id, table_id) where table_id is not null;
create trigger orders_touch before update on app.orders
  for each row execute function private.touch_updated_at();

create table app.order_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  order_id uuid not null,
  position smallint not null,
  menu_item_id uuid not null,
  code text not null,
  name text not null,
  options jsonb not null default '[]',
  quantity smallint not null check (quantity between 1 and 20),
  unit_minor integer not null check (unit_minor > 0),
  line_minor integer not null check (line_minor = unit_minor * quantity),
  discount_minor integer not null default 0 check (discount_minor between 0 and line_minor),
  tax_minor integer not null check (tax_minor between 0 and line_minor - discount_minor),
  note text check (char_length(note) <= 120),
  foreign key (org_id, location_id, order_id) references app.orders (org_id, location_id, id) on delete restrict,
  foreign key (org_id, location_id, menu_item_id) references app.menu_items (org_id, location_id, id)
    on delete restrict,
  unique (order_id, position)
);
create index order_items_order on app.order_items (org_id, location_id, order_id);
create index order_items_dish on app.order_items (org_id, location_id, menu_item_id);

create table app.order_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  location_id uuid not null,
  order_id uuid not null,
  from_status app.order_status,
  to_status app.order_status not null,
  actor_kind text not null check (actor_kind in ('guest', 'staff', 'system')),
  actor_user_id uuid,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, order_id) references app.orders (org_id, location_id, id) on delete restrict
);
create index order_events_order on app.order_events (org_id, location_id, order_id, id);
create trigger order_events_protect before update or delete on app.order_events
  for each row execute function private.protect_history();
create trigger order_events_no_truncate before truncate on app.order_events
  for each statement execute function private.protect_history();

create table private.order_keys (
  key_hash bytea primary key,
  request_hash bytea not null,
  order_id uuid not null references app.orders on delete cascade,
  created_at timestamptz not null default now()
);
create index order_keys_order on private.order_keys (order_id);

alter table app.orders enable row level security;
alter table app.order_items enable row level security;
alter table app.order_events enable row level security;
alter table private.order_keys enable row level security;

-- ---------------------------------------------------------------------------
-- Prices

-- Splits a whole amount over parts by weight. Each part is rounded down, then the largest fractions
-- get one more, in order. The parts always add up to the amount.
create function private.share(p_amount bigint, p_weights bigint[]) returns bigint[]
language sql immutable set search_path = '' as $$
  with w as (
    select n, weight, greatest(sum(weight) over (), 1)::bigint as whole
    from unnest(p_weights) with ordinality as x (weight, n)
  ), parts as (
    select n, p_amount * weight / whole as low, (p_amount * weight) % whole as rest from w
  ), ranked as (
    select n, low, row_number() over (order by rest desc, n) as place, p_amount - sum(low) over () as missing
    from parts
  )
  select array_agg(low + case when place <= missing then 1 else 0 end order by n) from ranked;
$$;

create function private.tax_within(p_total bigint, p_rate integer) returns bigint
language sql immutable set search_path = '' as $$
  select round(p_total::numeric * p_rate / (10000 + p_rate))::bigint;
$$;

-- Prices an order from the published menu. Lines that cannot be sold are named in "problems", and
-- then there is no total to agree to.
create function private.price_order(p_location app.locations, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  c_id constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  v_menu jsonb;
  v_number integer;
  v_line record;
  v_item jsonb;
  v_group jsonb;
  v_picked jsonb;
  v_known integer;
  v_unit bigint;
  v_problem text;
  v_lines jsonb := '[]';
  v_problems jsonb := '[]';
  v_totals bigint[] := '{}';
  v_taxes bigint[];
  v_sum bigint;
  v_tax bigint;
  v_note text;
  v_answer jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 30
    or pg_column_size(p_lines) > 30000 then
    perform private.fail(400, 'invalid', 'An order has between 1 and 30 lines.');
  end if;
  select v.content, v.number into v_menu, v_number from app.documents d
  join app.document_versions v on v.document_id = d.id and v.number = d.published_number
  where d.location_id = p_location.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en';

  for v_line in select x.value, x.ordinality - 1 as n from jsonb_array_elements(p_lines) with ordinality x loop
    v_note := nullif(trim(v_line.value ->> 'note'), '');
    if jsonb_typeof(v_line.value) <> 'object' or coalesce(v_line.value ->> 'itemId', '') !~ c_id
      or not private.whole_number(v_line.value -> 'quantity', 1, 20)
      or jsonb_typeof(v_line.value -> 'options') is distinct from 'array'
      or jsonb_array_length(v_line.value -> 'options') > 72
      or exists (select 1 from jsonb_array_elements(v_line.value -> 'options') o where jsonb_typeof(o) <> 'string')
      or (v_note is not null and not private.is_text(v_note, 1, 120)) then
      perform private.fail(400, 'invalid', 'This order could not be read. Remove the line and add it again.');
    end if;
    select i into v_item from jsonb_path_query(v_menu, '$.sections[*].items[*]') i
    where i ->> 'id' = v_line.value ->> 'itemId';
    v_problem := null;
    v_picked := '[]';
    if v_item is null then
      v_problem := 'gone';
    elsif not exists (select 1 from app.menu_items m where m.id = (v_item ->> 'id')::uuid
      and m.location_id = p_location.id and m.on_menu and not m.sold_out) then
      v_problem := 'sold_out';
    else
      v_unit := (v_item ->> 'price')::bigint;
      for v_group in select g from jsonb_array_elements(v_item -> 'choices') g loop
        select coalesce(jsonb_agg(jsonb_build_object('id', o ->> 'id', 'choice', v_group ->> 'name',
            'name', o ->> 'name', 'price', o -> 'price')), '[]'),
          coalesce(sum((o ->> 'price')::bigint), 0), count(*)
        into v_answer, v_sum, v_known
        from jsonb_array_elements(v_group -> 'options') o where v_line.value -> 'options' ? (o ->> 'id');
        if v_known not between (v_group ->> 'min')::integer and (v_group ->> 'max')::integer then
          v_problem := 'choices';
        end if;
        v_picked := v_picked || v_answer;
        v_unit := v_unit + v_sum;
      end loop;
      -- An unknown option or the same one twice.
      if jsonb_array_length(v_picked) <> jsonb_array_length(v_line.value -> 'options') then
        v_problem := 'choices';
      end if;
    end if;
    if v_problem is not null then
      v_problems := v_problems || jsonb_build_object('line', v_line.n, 'reason', v_problem, 'name', v_item ->> 'name');
    else
      v_totals := v_totals || v_unit * (v_line.value ->> 'quantity')::integer;
      v_lines := v_lines || jsonb_build_object('itemId', v_item ->> 'id', 'code', v_item ->> 'code',
        'name', v_item ->> 'name', 'options', v_picked, 'quantity', v_line.value -> 'quantity',
        'unit', v_unit, 'total', v_unit * (v_line.value ->> 'quantity')::integer, 'note', v_note);
    end if;
  end loop;

  if v_problems <> '[]' then
    return jsonb_build_object('currency', p_location.currency, 'problems', v_problems, 'lines', '[]'::jsonb,
      'quote', null);
  end if;
  v_sum := (select sum(x) from unnest(v_totals) x);
  if v_sum > 1000000 then
    perform private.fail(400, 'invalid', 'This order is too large to place online.');
  end if;
  v_tax := private.tax_within(v_sum, p_location.tax_rate);
  v_taxes := private.share(v_tax, v_totals);
  select jsonb_agg(l.value || jsonb_build_object('discount', 0, 'tax', v_taxes[l.ordinality]) order by l.ordinality)
  into v_lines from jsonb_array_elements(v_lines) with ordinality l;
  v_answer := jsonb_build_object('currency', p_location.currency, 'problems', '[]'::jsonb, 'lines', v_lines,
    'menuVersion', v_number, 'taxRate', p_location.tax_rate, 'subtotal', v_sum, 'discount', 0,
    'tax', v_tax, 'total', v_sum);
  -- A fingerprint of everything the guest saw. Placing the order prices it again and compares.
  return v_answer || jsonb_build_object('quote', encode(sha256(convert_to(
    p_location.id || (v_answer - 'menuVersion')::text, 'UTF8')), 'hex'));
end;
$$;

-- ---------------------------------------------------------------------------
-- When and where

-- The caller's own demo counts as open to them in every role.
create function private.require_orderable(p_location_id uuid) returns app.locations
language plpgsql stable set search_path = '' as $$
declare
  v_row app.locations;
begin
  select * into v_row from app.locations where id = p_location_id;
  if v_row.id is null or not (coalesce(private.is_public_location(p_location_id), false) or exists (
    select 1 from private.my_branches() b join app.organizations o on o.id = b.org_id and o.kind = 'demo'
    where b.location_id = p_location_id)) then
    perform private.fail(404, 'not_found', 'This restaurant was not found.');
  end if;
  return v_row;
end;
$$;

create function private.is_closed(p_location_id uuid, p_from timestamptz, p_to timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.closures c where c.location_id = p_location_id
    and c.span && tstzrange(p_from, p_to, '[]'));
$$;

-- Pickup runs through each service and stops half an hour before it ends.
create function private.pickup_slots(p_location app.locations, p_date date)
returns table (starts_at timestamptz, taken bigint)
language sql stable set search_path = '' as $$
  select s, (select count(*) from app.orders o where o.location_id = p_location.id and o.pickup_at = s
      and o.status not in ('rejected', 'cancelled'))
  from app.service_periods p
  cross join lateral generate_series(
    (p_date + p.start_minute * interval '1 minute') at time zone p_location.time_zone,
    (p_date + p.end_minute * interval '1 minute') at time zone p_location.time_zone - interval '30 minutes',
    interval '15 minutes') s
  where p.location_id = p_location.id and p.day_of_week = extract(dow from p_date)
    and s >= now() + p_location.pickup_lead_minutes * interval '1 minute'
    and not private.is_closed(p_location.id, s, s)
  order by s;
$$;

create function private.is_serving(p_location app.locations) returns boolean
language sql stable set search_path = '' as $$
  select not private.is_closed(p_location.id, now(), now()) and exists (
    select 1 from app.service_periods p, (select now() at time zone p_location.time_zone as at) l
    where p.location_id = p_location.id and p.day_of_week = extract(dow from l.at)
      and extract(hour from l.at) * 60 + extract(minute from l.at) >= p.start_minute
      and extract(hour from l.at) * 60 + extract(minute from l.at) < p.end_minute);
$$;

-- A table's code proves that someone has seen that table. It is worked out from the table, so it can
-- be printed again, and it is not stored.
create function private.table_code(p_table_id uuid, p_version integer) returns text
language sql stable set search_path = '' as $$
  select replace(p_table_id::text, '-', '') || translate(
    encode(private.keyed_hash('table:' || p_table_id || ':' || p_version), 'base64'), '+/=' || chr(10), '-_');
$$;

create function private.find_table(p_code text) returns app.dining_tables
language sql stable set search_path = '' as $$
  select t from app.dining_tables t join app.locations l on l.id = t.location_id
  where t.id = case when p_code ~ '^[0-9a-f]{32}[A-Za-z0-9_-]{43}$' then left(p_code, 32)::uuid end
    and t.active and l.table_orders
    -- Hashing both sides hides how much of a wrong guess was right.
    and private.keyed_hash(private.table_code(t.id, t.link_version)) = private.keyed_hash(p_code);
$$;

-- ---------------------------------------------------------------------------
-- Making and changing an order

create function private.record_order_event(
  p_row app.orders, p_from app.order_status, p_actor text, p_reason text default null
) returns void
language sql volatile set search_path = '' as $$
  insert into app.order_events (org_id, location_id, order_id, from_status, to_status, actor_kind,
    actor_user_id, reason)
  values (p_row.org_id, p_row.location_id, p_row.id, p_from, p_row.status, p_actor,
    case when p_actor = 'staff' then auth.uid() end, p_reason);
$$;

-- Later phases add the kitchen ticket and the stock here, inside the same transaction.
create function private.after_order_status(p_row app.orders, p_from app.order_status) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform private.queue(p_row.org_id, p_row.location_id, 'order.' || p_row.status, p_row.id,
    p_row.id || ':' || p_row.version);
end;
$$;

-- The one place that creates orders. The caller has checked the rules.
create function private.insert_order(
  p_location app.locations, p_contact_id uuid, p_channel text, p_table_id uuid, p_pickup_at timestamptz,
  p_note text, p_priced jsonb, p_actor text
) returns app.orders
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.orders;
begin
  insert into app.orders (org_id, location_id, contact_id, reference, channel, mode, table_id, pickup_at,
    time_zone, note, menu_version, currency, tax_rate, subtotal_minor, discount_minor, tax_minor, total_minor)
  values (p_location.org_id, p_location.id, p_contact_id, private.new_reference(), p_channel,
    case when p_pickup_at is null then 'dine_in' else 'pickup' end, p_table_id, p_pickup_at,
    p_location.time_zone, p_note, (p_priced ->> 'menuVersion')::integer, p_priced ->> 'currency',
    (p_priced ->> 'taxRate')::integer, (p_priced ->> 'subtotal')::integer, (p_priced ->> 'discount')::integer,
    (p_priced ->> 'tax')::integer, (p_priced ->> 'total')::integer)
  returning * into v_row;
  insert into app.order_items (org_id, location_id, order_id, position, menu_item_id, code, name, options,
    quantity, unit_minor, line_minor, discount_minor, tax_minor, note)
  select v_row.org_id, v_row.location_id, v_row.id, l.ordinality, (l.value ->> 'itemId')::uuid, l.value ->> 'code',
    l.value ->> 'name', l.value -> 'options', (l.value ->> 'quantity')::smallint, (l.value ->> 'unit')::integer,
    (l.value ->> 'total')::integer, (l.value ->> 'discount')::integer, (l.value ->> 'tax')::integer,
    l.value ->> 'note'
  from jsonb_array_elements(p_priced -> 'lines') with ordinality l;
  perform private.record_order_event(v_row, null, p_actor);
  perform private.after_order_status(v_row, null);
  return v_row;
end;
$$;

create function private.lock_order(p_order_id uuid, p_version integer) returns app.orders
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.orders;
begin
  select * into v_row from app.orders where id = p_order_id for update;
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'This order has changed. Load the latest version, then try again.');
  end if;
  return v_row;
end;
$$;

create function private.set_order_status(
  p_row app.orders, p_status app.order_status, p_actor text, p_reason text
) returns app.orders
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.orders;
begin
  if (p_row.status, p_status) not in (('placed', 'accepted'), ('placed', 'rejected'), ('placed', 'cancelled'),
      ('accepted', 'preparing'), ('accepted', 'cancelled'), ('preparing', 'ready'), ('preparing', 'cancelled'),
      ('ready', 'served'), ('ready', 'collected'), ('served', 'completed'), ('collected', 'completed'))
    or (p_status = 'served' and p_row.mode <> 'dine_in') or (p_status = 'collected' and p_row.mode <> 'pickup') then
    perform private.fail(409, 'not_allowed', 'This order cannot change that way.');
  end if;
  update app.orders set status = p_status, version = version + 1 where id = p_row.id returning * into v_row;
  perform private.record_order_event(v_row, p_row.status, p_actor, p_reason);
  perform private.after_order_status(v_row, p_row.status);
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest functions

create function private.order_lines(p_order_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'name', i.name, 'options', i.options,
    'quantity', i.quantity, 'unit', i.unit_minor, 'total', i.line_minor, 'note', i.note) order by i.position), '[]')
  from app.order_items i where i.order_id = p_order_id;
$$;

create function private.guest_order(p_row app.orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference, 'status', p_row.status,
    'version', p_row.version, 'mode', p_row.mode,
    'table', (select code from app.dining_tables where id = p_row.table_id),
    'pickupAt', p_row.pickup_at, 'placedAt', p_row.created_at, 'timeZone', p_row.time_zone,
    'city', l.city, 'restaurant', l.name, 'locationId', l.id, 'slug', l.slug,
    'currency', p_row.currency, 'taxRate', p_row.tax_rate, 'subtotal', p_row.subtotal_minor,
    'discount', p_row.discount_minor, 'tax', p_row.tax_minor, 'total', p_row.total_minor,
    'name', (select name from app.guest_contacts where id = p_row.contact_id), 'note', p_row.note,
    'lines', private.order_lines(p_row.id), 'canCancel', p_row.status = 'placed',
    'steps', (select jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at, 'reason', e.reason)
      order by e.id) from app.order_events e where e.order_id = p_row.id))
  from app.locations l where l.id = p_row.location_id;
$$;

create function api.quote_order(p_location_id uuid, p_lines jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.require_rate_slot('quote_order', private.network_key(), 300, interval '10 minutes');
  return private.price_order(private.require_orderable(p_location_id), p_lines);
end;
$$;

create function api.find_pickup_times(p_location_id uuid, p_date date) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_location app.locations;
  v_today date;
  v_times jsonb;
begin
  perform private.require_rate_slot('find_times', private.network_key(), 120, interval '10 minutes');
  v_location := private.require_orderable(p_location_id);
  v_today := (now() at time zone v_location.time_zone)::date;
  if p_date is null or p_date not between v_today and v_today + 7 then
    perform private.fail_fields('{"date": "Choose a date in the next seven days."}');
  end if;
  if v_location.takes_orders then
    select jsonb_agg(jsonb_build_object('startsAt', s.starts_at,
      'label', to_char(s.starts_at at time zone v_location.time_zone, 'HH24:MI'),
      'available', s.taken < v_location.pickups_per_slot) order by s.starts_at)
    into v_times from private.pickup_slots(v_location, p_date) s;
  end if;
  return jsonb_build_object('times', coalesce(v_times, '[]'), 'reason', case
    when not v_location.takes_orders then 'no_orders'
    when not exists (select 1 from app.service_periods p where p.location_id = p_location_id
      and p.day_of_week = extract(dow from p_date)) then 'closed_that_day'
    when v_times is null then 'too_late'
    when not v_times @> '[{"available": true}]' then 'full' end);
end;
$$;

-- What a scanned table code leads to, or nothing.
create function api.open_table(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_table app.dining_tables;
  v_location app.locations;
begin
  perform private.require_rate_slot('open_table', private.network_key(), 300, interval '10 minutes');
  v_table := private.find_table(p_code);
  if v_table.id is null then
    return null;
  end if;
  v_location := private.require_orderable(v_table.location_id);
  return jsonb_build_object('locationId', v_location.id, 'slug', v_location.slug, 'city', v_location.city,
    'restaurant', v_location.name, 'table', v_table.code, 'open', private.is_serving(v_location)
      or not private.is_public_org(v_location.org_id));
end;
$$;

create function private.order_link(p_row app.orders) returns text
language sql volatile set search_path = '' as $$
  select private.issue_guest_token(p_row.org_id, p_row.location_id, 'order', p_row.id,
    coalesce(p_row.pickup_at, p_row.created_at) + interval '1 day' - now());
$$;

create function api.place_order(
  p_location_id uuid, p_lines jsonb, p_quote text, p_pickup_at timestamptz, p_table text,
  p_name text, p_email text, p_phone text, p_note text, p_agreed boolean, p_key uuid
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
    v_email, v_phone, v_note)::text);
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
  v_priced := private.price_order(v_location, p_lines);
  if v_priced ->> 'quote' is distinct from p_quote or p_quote is null then
    perform private.fail(409, 'quote_changed', 'The menu has changed since you saw the total. Check it again.');
  end if;

  perform private.count_demo_write(v_location.org_id);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_location.org_id, v_name, v_email, v_phone, coalesce(p_pickup_at, now()) + interval '30 days')
  returning id into v_contact;
  v_row := private.insert_order(v_location, v_contact, case when v_table.id is null then 'online' else 'table' end,
    v_table.id, case when v_table.id is null then p_pickup_at end, v_note, v_priced, 'guest');
  insert into private.order_keys (key_hash, request_hash, order_id)
  values (private.keyed_hash(p_key::text), v_request, v_row.id);
  return private.guest_order(v_row) || jsonb_build_object('token', private.order_link(v_row));
end;
$$;

create function api.open_order(p_token text) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select private.guest_order(o) from private.redeem_guest_token(p_token, 'order') t
  join app.orders o on o.id = t.resource_id;
$$;

create function api.cancel_order(p_token text, p_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := (select t.resource_id from private.redeem_guest_token(p_token, 'order') t);
  v_row app.orders;
begin
  if v_id is null then
    perform private.fail(404, 'not_found', 'This link does not open an order.');
  end if;
  v_row := private.lock_order(v_id, p_version);
  if v_row.status <> 'placed' then
    perform private.fail(409, 'not_allowed', 'The restaurant has already answered, so only staff can cancel it.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  return private.guest_order(private.set_order_status(v_row, 'cancelled', 'guest', null));
end;
$$;

-- The menu to order from, with dish IDs. A demo menu is never in the public documents.
create function api.order_menu(p_location_id uuid) returns jsonb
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
    'soldOut', (select coalesce(jsonb_agg(m.code), '[]') from app.menu_items m
      where m.location_id = v_location.id and m.sold_out));
end;
$$;

grant execute on function api.order_menu(uuid), api.quote_order(uuid, jsonb), api.find_pickup_times(uuid, date), api.open_table(text),
  api.place_order(uuid, jsonb, text, timestamptz, text, text, text, text, text, boolean, uuid),
  api.open_order(text), api.cancel_order(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Staff functions

create function private.order_summary(p_row app.orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference, 'status', p_row.status,
    'version', p_row.version, 'channel', p_row.channel, 'mode', p_row.mode,
    'table', (select code from app.dining_tables where id = p_row.table_id),
    'name', (select name from app.guest_contacts where id = p_row.contact_id),
    'pickupAt', p_row.pickup_at, 'placedAt', p_row.created_at, 'total', p_row.total_minor,
    'currency', p_row.currency, 'hasNote', p_row.note is not null
      or exists (select 1 from app.order_items i where i.order_id = p_row.id and i.note is not null),
    'dishes', (select sum(i.quantity) from app.order_items i where i.order_id = p_row.id));
$$;

-- Every order that still needs something, and the finished ones of one local day.
create function api.list_orders(p_location_id uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
begin
  perform private.require_branch(p_location_id, 'orders.write');
  if p_date is null then
    perform private.fail(400, 'invalid', 'Choose a date.');
  end if;
  select time_zone into v_zone from app.locations where id = p_location_id;
  return (select coalesce(jsonb_agg(private.order_summary(o) order by coalesce(o.pickup_at, o.created_at), o.id), '[]')
    from (select * from app.orders x where x.location_id = p_location_id
        and (x.status in ('placed', 'accepted', 'preparing', 'ready', 'served', 'collected')
          or (x.created_at >= p_date::timestamp at time zone v_zone
            and x.created_at < (p_date + 1)::timestamp at time zone v_zone))
      order by x.created_at desc limit 300) o);
end;
$$;

create function private.require_order(p_order_id uuid, p_capability text) returns app.orders
language plpgsql stable set search_path = '' as $$
declare
  v_row app.orders;
begin
  perform private.require_user();
  select o.* into v_row from app.orders o
  where o.id = p_order_id and o.location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This order was not found.');
  end if;
  perform private.require_branch(v_row.location_id, p_capability);
  return v_row;
end;
$$;

create function api.get_order(p_order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row app.orders := private.require_order(p_order_id, 'orders.write');
begin
  return private.order_summary(v_row) || jsonb_build_object('note', v_row.note, 'lines', private.order_lines(v_row.id),
    'subtotal', v_row.subtotal_minor, 'discount', v_row.discount_minor, 'tax', v_row.tax_minor,
    'taxRate', v_row.tax_rate,
    'contact', private.contact_view(v_row.contact_id, v_row.location_id),
    'events', (select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.created_at, 'from', e.from_status,
        'to', e.to_status, 'reason', e.reason,
        'actor', private.actor_name(e.org_id, e.actor_kind, e.actor_user_id)) order by e.id desc)
      from app.order_events e where e.order_id = v_row.id));
end;
$$;

create function api.set_order_status(p_order_id uuid, p_version integer, p_status text, p_reason text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_row app.orders;
begin
  if p_status is null or p_status not in ('accepted', 'rejected', 'cancelled', 'preparing', 'ready', 'served',
    'collected', 'completed') then
    perform private.fail(400, 'invalid', 'Choose what happens to the order.');
  end if;
  v_row := private.require_order(p_order_id,
    case when p_status in ('preparing', 'ready') then 'kitchen.write' else 'orders.write' end);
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

create function api.get_ordering(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'branch.write');
  return (select jsonb_build_object('version', l.version, 'takesOrders', l.takes_orders, 'tableOrders', l.table_orders,
      'leadMinutes', l.pickup_lead_minutes, 'perSlot', l.pickups_per_slot, 'taxRate', l.tax_rate,
      'tables', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code,
          'link', private.table_code(t.id, t.link_version)) order by t.code), '[]')
        from app.dining_tables t where t.location_id = l.id and t.active))
    from app.locations l where l.id = p_location_id);
end;
$$;

create function api.save_ordering(
  p_location_id uuid, p_version integer, p_takes_orders boolean, p_table_orders boolean, p_lead_minutes integer,
  p_per_slot integer, p_tax_rate integer
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  if p_takes_orders is null or p_table_orders is null then
    perform private.fail(400, 'invalid', 'Choose which orders the restaurant takes.');
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'lead', case when p_lead_minutes is null or p_lead_minutes not between 10 and 240 then 'Enter 10 to 240 minutes.' end,
    'perSlot', case when p_per_slot is null or p_per_slot not between 1 and 50 then 'Enter 1 to 50 orders.' end,
    'taxRate', case when p_tax_rate is null or p_tax_rate not between 0 and 3000 then 'Enter 0 to 30 percent.' end)));
  perform private.lock_location(p_location_id, p_version);
  perform private.count_demo_write(v_org);
  update app.locations set takes_orders = p_takes_orders, table_orders = p_table_orders,
    pickup_lead_minutes = p_lead_minutes, pickups_per_slot = p_per_slot, tax_rate = p_tax_rate,
    version = version + 1 where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.ordering_changed', 'location', p_location_id);
end;
$$;

-- For a code that was photographed or lost.
create function api.renew_table_code(p_location_id uuid, p_table_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  update app.dining_tables set link_version = link_version + 1
  where id = p_table_id and location_id = p_location_id;
  if not found then
    perform private.fail(404, 'not_found', 'This table was not found.');
  end if;
  perform private.count_demo_write(v_org);
  perform private.audit(v_org, p_location_id, 'floor.table_code_renewed', 'dining_table', p_table_id);
end;
$$;

grant execute on function api.list_orders(uuid, date), api.get_order(uuid),
  api.set_order_status(uuid, integer, text, text), api.get_ordering(uuid),
  api.save_ordering(uuid, integer, boolean, boolean, integer, integer, integer), api.renew_table_code(uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Retention and demos

create or replace function private.erase_old_contacts() returns void
language plpgsql volatile set search_path = '' as $$
begin
  with gone as (
    update app.guest_contacts set name = 'Erased', email = null, phone = null, erased_at = now()
    where erased_at is null and erase_after < now() returning id
  ), notes as (
    update app.reservations set note = null where contact_id in (select id from gone) and note is not null
  ), inquiries as (
    update app.event_inquiries set details = null where contact_id in (select id from gone)
  ), orders as (
    update app.orders set note = null where contact_id in (select id from gone) returning id
  ), lines as (
    update app.order_items set note = null where order_id in (select id from orders) and note is not null
  )
  update app.guest_messages set message = 'Erased' where contact_id in (select id from gone);
  delete from private.booking_keys where created_at < now() - interval '2 days';
  delete from private.order_keys where created_at < now() - interval '2 days';
  delete from private.guest_access_tokens where expires_at < now() - interval '30 days';
end;
$$;

alter function private.fill_demo(uuid, uuid) rename to fill_demo_floor;
alter function private.empty_demo(uuid) rename to empty_demo_floor;

-- A few invented orders, so the staff pages have something to work on.
create function private.fill_demo_orders(p_location app.locations) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_dishes uuid[] := array(select (i ->> 'id')::uuid from app.documents d
    join app.document_versions v on v.document_id = d.id and v.number = d.published_number
    cross join lateral jsonb_path_query(v.content, '$.sections[*].items[*]') with ordinality as x (i, n)
    join app.menu_items m on m.id = (i ->> 'id')::uuid and not m.sold_out
    where d.location_id = p_location.id and d.kind = 'menu'
      and not i -> 'choices' @? '$[*] ? (@.min > 0)' order by n);
  v_slots timestamptz[] := array(select s.starts_at from generate_series(0, 7) d
    cross join lateral private.pickup_slots(p_location,
      (now() at time zone p_location.time_zone)::date + d) s order by 1 limit 6);
  v_sample record;
  v_contact uuid;
begin
  if cardinality(v_dishes) < 6 or cardinality(v_slots) < 6 then
    return;
  end if;
  for v_sample in select * from (values
    (1, 'Sample P. Adeyemi', 'online', 1, 2, null, null), (2, 'Sample R. Holm', 'online', 3, 4, null, 'Please leave out the garnish.'),
    (3, 'Sample S. Ito', 'table', 2, 5, 'F2', null)) as s (n, name, channel, first, second, code, note) loop
    insert into app.guest_contacts (org_id, name, email, erase_after)
    values (p_location.org_id, v_sample.name, case when v_sample.code is null
      then format('order%s@example.invalid', v_sample.n) end, now() + interval '30 days')
    returning id into v_contact;
    perform private.insert_order(p_location, v_contact, v_sample.channel,
      (select id from app.dining_tables where location_id = p_location.id and code = v_sample.code),
      case when v_sample.code is null then v_slots[v_sample.n * 2] end, v_sample.note,
      private.price_order(p_location, jsonb_build_array(
        jsonb_build_object('itemId', v_dishes[v_sample.first], 'quantity', 2, 'options', '[]'::jsonb),
        jsonb_build_object('itemId', v_dishes[v_sample.second], 'quantity', 1, 'options', '[]'::jsonb))), 'guest');
  end loop;
end;
$$;

create function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.fill_demo_floor(p_org_id, p_user_id);
  update app.locations mine set takes_orders = s.takes_orders, table_orders = s.table_orders,
    pickup_lead_minutes = s.pickup_lead_minutes, pickups_per_slot = s.pickups_per_slot, tax_rate = s.tax_rate
  from app.locations s join app.organizations o on o.id = s.org_id and o.kind = 'portfolio'
  where mine.org_id = p_org_id and s.slug = mine.slug;
  for v_location in select * from app.locations where org_id = p_org_id loop
    perform private.fill_demo_orders(v_location);
  end loop;
end;
$$;

create function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.order_events where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.order_items where org_id = p_org_id;
  delete from app.orders where org_id = p_org_id;
  perform private.empty_demo_floor(p_org_id);
end;
$$;
