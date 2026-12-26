-- Phase 12: reports for owners and managers. Every number is computed from the bookings, orders,
-- payments and stock when somebody asks. A day is a day on the restaurant's own clock, and money in
-- different currencies is never added up, because one report has one currency.

create function private.minutes_in(p_spans tstzmultirange) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum(extract(epoch from upper(s) - lower(s)) / 60), 0) from unnest(p_spans) s;
$$;

-- The restaurants of one report: one restaurant, or all of a currency that this person may see.
create function private.report_places(p_location_id uuid, p_currency text) returns setof app.locations
language plpgsql stable set search_path = '' as $$
begin
  if p_location_id is not null then
    perform private.require_branch(p_location_id, 'reports.read');
    return query select * from app.locations where id = p_location_id;
    return;
  end if;
  perform private.require_user();
  if p_currency is null or p_currency not in ('GBP', 'EUR') then
    perform private.fail_fields('{"currency": "Choose a restaurant or a currency."}');
  end if;
  return query select l.* from app.locations l
    where l.currency = p_currency and l.id in (select private.my_locations_with('reports.read'));
  if not found then
    perform private.fail(404, 'not_found', 'This restaurant was not found.');
  end if;
end;
$$;

create function private.check_report_period(p_from date, p_to date) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    perform private.fail_fields('{"to": "Choose a last day that is not before the first."}');
  elsif p_to - p_from > 91 then
    perform private.fail_fields('{"to": "Choose at most 92 days."}');
  elsif p_from < date '2020-01-01' or p_to > current_date + 366 then
    perform private.fail_fields('{"from": "Choose days from 2020 to a year ahead."}');
  end if;
end;
$$;

-- Money that guests paid and got back. What was paid online moves to the bill later, so the till's
-- line about it is left out. It would count twice.
create function private.report_money(p_location_id uuid, p_from timestamptz, p_to timestamptz)
returns table (at timestamptz, method text, taken bigint, returned bigint)
language sql stable set search_path = '' as $$
  select created_at, t.method, case kind when 'payment' then amount_minor else 0 end,
    case kind when 'refund' then amount_minor else 0 end
  from app.tenders t
  where location_id = p_location_id and payment_id is null and created_at >= p_from and created_at < p_to
  union all
  select e.created_at, case p.method when 'voucher' then 'voucher' else 'online' end,
    case e.kind when 'captured' then e.amount_minor else 0 end, case e.kind when 'refunded' then e.amount_minor else 0 end
  from app.payment_events e join app.payments p on p.id = e.payment_id
  where e.location_id = p_location_id and e.created_at >= p_from and e.created_at < p_to;
$$;
create index table_occupancy_booking on app.table_occupancy (reservation_id);
create index tenders_place_day on app.tenders (location_id, created_at);
create index payment_events_place_day on app.payment_events (location_id, created_at);

create function private.report_days(p_place app.locations, p_from date, p_to date)
returns table (day date, bookings bigint, guests bigint, cancelled bigint, missed bigint,
  used_minutes numeric, open_minutes numeric, orders bigint, orders_cancelled bigint,
  finished bigint, finished_minor bigint, taken bigint, returned bigint)
language sql stable set search_path = '' as $$
  with days as (
    select d::date as day, d at time zone p_place.time_zone as starts,
      (d + interval '1 day') at time zone p_place.time_zone as ends
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  ), hours as (
    select d.day, range_agg(tstzrange(
        (d.day + make_interval(mins => s.start_minute)) at time zone p_place.time_zone,
        (d.day + make_interval(mins => s.end_minute)) at time zone p_place.time_zone))
      - coalesce((select range_agg(span) from app.closures where location_id = p_place.id), '{}') as open
    from days d join app.service_periods s on s.location_id = p_place.id
      and s.day_of_week = extract(dow from d.day)
    group by d.day
  ), usable as (
    select h.day, t.id, h.open - coalesce((select range_agg(o.span) from app.table_occupancy o
        where o.table_id = t.id and o.block_id is not null and o.active), '{}') as open
    from hours h join app.dining_tables t on t.location_id = p_place.id and t.active
  ), sat as (
    -- The tables of a booking as they were kept last. A moved booking has older rows too.
    select o.table_id, (r.starts_at at time zone p_place.time_zone)::date as day,
      range_agg(tstzrange(r.starts_at, r.ends_at)) as span
    from app.reservations r join app.table_occupancy o on o.reservation_id = r.id
      and o.created_at = (select max(created_at) from app.table_occupancy where reservation_id = r.id)
    where r.location_id = p_place.id and r.status in ('confirmed', 'seated', 'completed')
      and r.starts_at >= p_from::timestamp at time zone p_place.time_zone
      and r.starts_at < (p_to + 1)::timestamp at time zone p_place.time_zone
    group by 1, 2
  ), tables as (
    select u.day, sum(private.minutes_in(u.open)) as open, sum(private.minutes_in(u.open * coalesce(s.span, '{}'))) as used
    from usable u left join sat s on s.table_id = u.id and s.day = u.day group by u.day
  )
  select d.day, b.bookings, b.guests, b.cancelled, b.missed, coalesce(t.used, 0), coalesce(t.open, 0),
    o.orders, o.cancelled, o.finished, o.finished_minor, m.taken, m.returned
  from days d left join tables t on t.day = d.day, lateral (
    select count(*) filter (where status in ('confirmed', 'seated', 'completed')) as bookings,
      coalesce(sum(party_size) filter (where status in ('confirmed', 'seated', 'completed')), 0) as guests,
      count(*) filter (where status = 'cancelled') as cancelled, count(*) filter (where status = 'no_show') as missed
    from app.reservations where location_id = p_place.id and starts_at >= d.starts and starts_at < d.ends
  ) b, lateral (
    select count(*) filter (where status not in ('rejected', 'cancelled')) as orders,
      count(*) filter (where status in ('rejected', 'cancelled')) as cancelled,
      count(*) filter (where status = 'completed') as finished,
      coalesce(sum(total_minor) filter (where status = 'completed'), 0) as finished_minor
    from app.orders where location_id = p_place.id and created_at >= d.starts and created_at < d.ends
  ) o, lateral (
    select coalesce(sum(x.taken), 0)::bigint as taken, coalesce(sum(x.returned), 0)::bigint as returned
    from private.report_money(p_place.id, d.starts, d.ends) x
  ) m;
$$;

create function private.report_dishes(p_places uuid[], p_from date, p_to date)
returns table (name text, quantity bigint, amount bigint)
language sql stable set search_path = '' as $$
  select i.name, sum(i.quantity), sum(i.line_minor - i.discount_minor)
  from app.locations l join app.orders o on o.location_id = l.id and o.status not in ('rejected', 'cancelled')
    and o.created_at >= p_from::timestamp at time zone l.time_zone
    and o.created_at < (p_to + 1)::timestamp at time zone l.time_zone
  join app.order_items i on i.order_id = o.id
  where l.id = any (p_places) group by i.name;
$$;

create function private.report_stock(p_places uuid[], p_from date, p_to date)
returns table (city text, name text, unit text, received numeric, used numeric, wasted numeric, balance numeric, low boolean)
language sql stable set search_path = '' as $$
  select l.city, i.name, i.unit, coalesce(m.received, 0), coalesce(m.used, 0), coalesce(m.wasted, 0), i.balance,
    i.balance <= i.threshold
  from app.locations l join app.ingredients i on i.location_id = l.id and i.archived_at is null
  left join lateral (
    select sum(quantity) filter (where kind = 'receipt') as received,
      -sum(quantity) filter (where kind in ('sale', 'return')) as used, -sum(quantity) filter (where kind = 'waste') as wasted
    from app.stock_movements s where s.ingredient_id = i.id
      and s.created_at >= p_from::timestamp at time zone l.time_zone
      and s.created_at < (p_to + 1)::timestamp at time zone l.time_zone) m on true
  where l.id = any (p_places);
$$;

create function api.get_report(p_from date, p_to date, p_location_id uuid default null, p_currency text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_places app.locations[] := array(select p from private.report_places(p_location_id, p_currency) p order by p.city);
  v_ids uuid[] := array(select (p).id from unnest(v_places) p);
  v_days jsonb;
  v_byplace jsonb;
  v_totals jsonb;
begin
  perform private.check_report_period(p_from, p_to);
  with rows as (
    select p.id, p.city, d.* from unnest(v_places) p, lateral private.report_days(p, p_from, p_to) d
  ), sums as (
    select grouping(id) as all_places, grouping(day) as all_days, id, max(city) as city, day,
      jsonb_build_object('bookings', sum(bookings), 'guests', sum(guests), 'cancelled', sum(cancelled),
        'missed', sum(missed), 'occupancy', round(sum(used_minutes) / nullif(sum(open_minutes), 0), 4),
        'cancelRate', round(sum(cancelled) / nullif(sum(bookings) + sum(cancelled) + sum(missed), 0), 4),
        'orders', sum(orders), 'ordersCancelled', sum(orders_cancelled), 'finished', sum(finished),
        'average', round(sum(finished_minor) / nullif(sum(finished), 0)),
        'taken', sum(taken), 'returned', sum(returned)) as figures
    from rows group by grouping sets ((day), (id), ())
  )
  select jsonb_agg(figures || jsonb_build_object('day', day) order by day) filter (where all_days = 0),
    jsonb_agg(figures || jsonb_build_object('locationId', id, 'city', city) order by city) filter (where all_places = 0),
    jsonb_agg(figures) filter (where all_days = 1 and all_places = 1) -> 0
  into v_days, v_byplace, v_totals from sums;
  return jsonb_build_object('currency', (v_places[1]).currency, 'totals', v_totals, 'days', v_days, 'places', v_byplace,
    'timeZones', (select jsonb_agg(distinct (p).time_zone) from unnest(v_places) p),
    'methods', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'taken', taken, 'returned', returned)
        order by taken desc, method), '[]') from (
      select m.method, sum(m.taken) as taken, sum(m.returned) as returned from unnest(v_places) p,
        lateral private.report_money((p).id, p_from::timestamp at time zone (p).time_zone,
          (p_to + 1)::timestamp at time zone (p).time_zone) m group by m.method) x),
    'channels', (select coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'orders', orders) order by orders desc, channel), '[]')
      from (select o.channel, count(*) as orders from unnest(v_places) p join app.orders o on o.location_id = (p).id
          and o.status not in ('rejected', 'cancelled')
          and o.created_at >= p_from::timestamp at time zone (p).time_zone
          and o.created_at < (p_to + 1)::timestamp at time zone (p).time_zone group by o.channel) x),
    -- When guests arrive, by the day of the week (0 is Sunday) and the hour on the clock.
    'peak', (select coalesce(jsonb_agg(jsonb_build_object('weekday', weekday, 'hour', hour, 'guests', guests)
        order by weekday, hour), '[]') from (
      select extract(dow from r.starts_at at time zone (p).time_zone)::integer as weekday,
        extract(hour from r.starts_at at time zone (p).time_zone)::integer as hour, sum(r.party_size) as guests
      from unnest(v_places) p join app.reservations r on r.location_id = (p).id
        and r.status in ('confirmed', 'seated', 'completed')
        and r.starts_at >= p_from::timestamp at time zone (p).time_zone
        and r.starts_at < (p_to + 1)::timestamp at time zone (p).time_zone group by 1, 2) x),
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', quantity, 'amount', amount)
        order by quantity desc, name), '[]')
      from (select * from private.report_dishes(v_ids, p_from, p_to) order by quantity desc, name limit 10) x),
    'stock', (select coalesce(jsonb_agg(jsonb_build_object('city', city, 'name', name, 'unit', unit, 'used', used,
        'wasted', wasted, 'balance', balance, 'low', low) order by city, name), '[]')
      from private.report_stock(v_ids, p_from, p_to) where low or wasted > 0));
end;
$$;

-- ---------------------------------------------------------------------------
-- Files for a spreadsheet

-- A cell that starts like a formula gets an apostrophe in front, so a spreadsheet shows it as text.
create function private.csv_text(p_value text) returns text
language sql immutable set search_path = '' as $$
  select '"' || replace(case when p_value ~ '^[\s[:cntrl:]]*[=+@＝＋－＠-]' or p_value ~ '^[\t\r\n]'
    then '''' || p_value else p_value end, '"', '""') || '"';
$$;
create function private.csv_money(p_minor bigint) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_minor / 100.0, 'FM999999999990.00');
$$;

create function api.export_report(p_table text, p_from date, p_to date, p_location_id uuid default null, p_currency text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_places app.locations[] := array(select p from private.report_places(p_location_id, p_currency) p order by p.city);
  v_ids uuid[] := array(select (p).id from unnest(v_places) p);
  v_currency text := (v_places[1]).currency;
  v_head text;
  v_rows text;
  v_org uuid;
begin
  perform private.check_report_period(p_from, p_to);
  if p_table is null or p_table not in ('days', 'dishes', 'stock') then
    perform private.fail_fields('{"table": "Choose a table from the list."}');
  end if;
  for v_org in select distinct (p).org_id from unnest(v_places) p loop
    perform private.count_demo_write(v_org);
  end loop;
  if p_table = 'days' then
    v_head := 'Date,Restaurant,Time zone,Bookings,Guests,Cancelled bookings,No-shows,Table minutes booked,'
      || 'Table minutes open,Orders,Cancelled orders,Finished orders,Currency,Value of finished orders,Paid,Given back';
    select string_agg(concat_ws(',', d.day, private.csv_text((p).city), private.csv_text((p).time_zone), d.bookings, d.guests,
        d.cancelled, d.missed, round(d.used_minutes), round(d.open_minutes), d.orders, d.orders_cancelled, d.finished, v_currency,
        private.csv_money(d.finished_minor), private.csv_money(d.taken), private.csv_money(d.returned)),
        chr(13) || chr(10) order by d.day, (p).city)
    into v_rows from unnest(v_places) p, lateral private.report_days(p, p_from, p_to) d;
  elsif p_table = 'dishes' then
    v_head := 'Dish,Sold,Currency,Amount after discounts';
    select string_agg(concat_ws(',', private.csv_text(name), quantity, v_currency, private.csv_money(amount)),
        chr(13) || chr(10) order by quantity desc, name)
    into v_rows from private.report_dishes(v_ids, p_from, p_to);
  else
    v_head := 'Restaurant,Ingredient,Unit,Received,Used by orders,Wasted,In stock now,At or below warning level';
    select string_agg(concat_ws(',', private.csv_text(city), private.csv_text(name), private.csv_text(unit), received, used, wasted,
        balance, case when low then 'yes' else 'no' end), chr(13) || chr(10) order by city, name)
    into v_rows from private.report_stock(v_ids, p_from, p_to);
  end if;
  perform private.audit((p).org_id, (p).id, 'report.exported', 'report', (p).id,
    jsonb_build_object('table', p_table, 'from', p_from, 'to', p_to)) from unnest(v_places) p;
  return concat_ws(chr(13) || chr(10), v_head, v_rows) || chr(13) || chr(10);
end;
$$;
grant execute on function api.get_report(date, date, uuid, text), api.export_report(text, date, date, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A demo starts with four weeks of invented history, so its reports have something to count. The
-- numbers follow from the date and the table, so every demo looks alike.

create function private.fill_demo_history(p_place app.locations) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_today date := (now() at time zone p_place.time_zone)::date;
  v_dishes jsonb := (select jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'name', i ->> 'name', 'price', (i ->> 'price')::integer) order by n)
    from app.documents d join app.document_versions v on v.document_id = d.id and v.number = d.published_number
    cross join lateral jsonb_path_query(v.content, '$.sections[*].items[*]') with ordinality as x (i, n)
    join app.menu_items m on m.id = (i ->> 'id')::uuid
    where d.location_id = p_place.id and d.kind = 'menu' and not i -> 'choices' @? '$[*] ? (@.min > 0)');
  v_contact uuid;
  v_slot record;
  v_booking uuid;
  v_order uuid;
  v_bill uuid;
  v_first jsonb;
  v_second jsonb;
  v_total integer;
  v_tax integer[];
  v_quantity integer;
begin
  if jsonb_array_length(coalesce(v_dishes, '[]')) < 4 then
    return;
  end if;
  insert into app.guest_contacts (org_id, name, erase_after, erased_at)
  values (p_place.org_id, 'Erased', now(), now()) returning id into v_contact;
  for v_slot in
    select t.id as table_id, h.n, starts, 1 + h.n % t.max_guests as party, h.n % 13 as fate
    from generate_series(v_today - 28, v_today - 1, interval '1 day') d
    join app.service_periods s on s.location_id = p_place.id and s.day_of_week = extract(dow from d)
    join app.dining_tables t on t.location_id = p_place.id and t.active
    cross join generate_series(0, 1) sitting
    cross join lateral (select ('x' || substr(md5(d::date || t.code || sitting), 1, 7))::bit(28)::integer as n) h
    cross join lateral (select (d + make_interval(mins => s.start_minute + sitting * (p_place.seating_minutes + 45)
      + 30 * (h.n / 100 % 2))) at time zone p_place.time_zone as starts) at
    where h.n / 7 % 100 < case when extract(dow from d) in (5, 6) then 55 else 30 end
      and s.start_minute + sitting * (p_place.seating_minutes + 45) + 30 + p_place.seating_minutes <= s.end_minute
    order by starts, t.code
  loop
    insert into app.reservations (org_id, location_id, contact_id, reference, source, status, party_size, starts_at,
      ends_at, free_at, time_zone, change_until, created_at)
    values (p_place.org_id, p_place.id, v_contact, private.new_reference(), 'online',
      case v_slot.fate when 0 then 'cancelled' when 1 then 'no_show' else 'completed' end::app.reservation_status,
      v_slot.party, v_slot.starts, v_slot.starts + make_interval(mins => p_place.seating_minutes),
      v_slot.starts + make_interval(mins => p_place.seating_minutes), p_place.time_zone,
      v_slot.starts - interval '24 hours', v_slot.starts - interval '3 days')
    returning id into v_booking;
    insert into app.table_occupancy (org_id, location_id, table_id, reservation_id, span, active)
    values (p_place.org_id, p_place.id, v_slot.table_id, v_booking,
      tstzrange(v_slot.starts, v_slot.starts + make_interval(mins => p_place.seating_minutes)), false);
    continue when v_slot.fate < 2 or v_slot.n % 3 = 0;

    v_first := v_dishes -> (v_slot.n % jsonb_array_length(v_dishes));
    v_second := v_dishes -> ((v_slot.n / 11 + 1) % jsonb_array_length(v_dishes));
    v_quantity := least(v_slot.party, 6);
    v_total := v_quantity * ((v_first ->> 'price')::integer + (v_second ->> 'price')::integer);
    v_tax := array[private.tax_within(v_quantity * (v_first ->> 'price')::integer, p_place.tax_rate),
      private.tax_within(v_quantity * (v_second ->> 'price')::integer, p_place.tax_rate)];
    insert into app.bills (org_id, location_id, table_id, reservation_id, guests, currency, opened_at, closed_at)
    values (p_place.org_id, p_place.id, v_slot.table_id, v_booking, v_slot.party, p_place.currency,
      v_slot.starts, v_slot.starts + interval '80 minutes') returning id into v_bill;
    insert into app.orders (org_id, location_id, reference, channel, mode, table_id, status, time_zone, menu_version,
      currency, tax_rate, subtotal_minor, tax_minor, total_minor, bill_id, created_at)
    values (p_place.org_id, p_place.id, private.new_reference(), case v_slot.n % 4 when 0 then 'table' else 'staff' end,
      'dine_in', v_slot.table_id, 'completed', p_place.time_zone, 1, p_place.currency, p_place.tax_rate, v_total,
      v_tax[1] + v_tax[2], v_total, v_bill, v_slot.starts + interval '10 minutes') returning id into v_order;
    insert into app.order_items (org_id, location_id, order_id, position, menu_item_id, code, name, quantity, unit_minor,
      line_minor, tax_minor)
    select p_place.org_id, p_place.id, v_order, x.n - 1, (x.dish ->> 'id')::uuid, x.dish ->> 'code', x.dish ->> 'name', v_quantity,
      (x.dish ->> 'price')::integer, v_quantity * (x.dish ->> 'price')::integer, v_tax[x.n]
    from unnest(array[v_first, v_second]) with ordinality as x (dish, n);
    insert into app.tenders (org_id, location_id, bill_id, kind, method, amount_minor, key_hash, created_at)
    values (p_place.org_id, p_place.id, v_bill, 'payment', case v_slot.n % 5 when 0 then 'cash' else 'card' end, v_total,
      private.keyed_hash('history:' || v_bill), v_slot.starts + interval '80 minutes');
  end loop;
end;
$$;

create or replace function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_order app.orders;
  v_place app.locations;
begin
  perform private.fill_demo_guest_orders(p_org_id, p_user_id);
  perform private.fill_demo_stock(p_org_id);
  perform private.fill_demo_money(p_org_id);
  for v_place in select * from app.locations where org_id = p_org_id order by slug loop
    perform private.fill_demo_history(v_place);
  end loop;
  -- The order from the table is already cooking, so the kitchen and the till are not empty.
  for v_order in select * from app.orders where org_id = p_org_id and channel = 'table' and status = 'placed' order by id loop
    v_order := private.set_order_status(v_order, 'accepted', 'system', null);
    perform private.set_order_status(v_order, 'preparing', 'system', null);
  end loop;
end;
$$;
