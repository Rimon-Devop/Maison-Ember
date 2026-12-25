-- Staff functions for bookings, tables, blocks and closures.

-- Hosts see enough to recognise a guest. Owners and managers see the full contact details.
create function private.contact_view(p_contact_id uuid, p_location_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('name', c.name, 'erased', c.erased_at is not null, 'full', full_view,
    'email', case when full_view then c.email
      else regexp_replace(c.email, '^(.)[^@]*', '\1***') end,
    'phone', case when full_view or c.phone is null then c.phone else '***' || right(c.phone, 3) end)
  from app.guest_contacts c
  cross join lateral (select exists (select 1 from private.my_locations_with('guest_contact.read') l
    where l = p_location_id) as full_view) v
  where c.id = p_contact_id;
$$;

create function private.actor_name(p_org_id uuid, p_kind text, p_user_id uuid) returns text
language sql stable set search_path = '' as $$
  select case p_kind when 'guest' then 'Guest' when 'system' then 'Automatic' else coalesce(
    (select m.display_name from app.memberships m where m.org_id = p_org_id and m.user_id = p_user_id limit 1),
    'Former colleague') end;
$$;

create function private.booking_summary(p_row app.reservations) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference, 'name', c.name,
    'guests', p_row.party_size, 'startsAt', p_row.starts_at, 'endsAt', p_row.ends_at,
    'freeAt', p_row.free_at, 'source', p_row.source, 'hasNote', p_row.note is not null,
    'version', p_row.version,
    'status', case when p_row.expires_at <= now() then 'expired' else p_row.status::text end,
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code) order by t.code)
      from app.table_occupancy o join app.dining_tables t on t.id = o.table_id
      where o.reservation_id = p_row.id and o.active), '[]'))
  from app.guest_contacts c where c.id = p_row.contact_id;
$$;

-- Bookings, blocks and closures of up to eight local days.
create function api.list_reservations(p_location_id uuid, p_from date, p_days integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
  v_span tstzrange;
begin
  perform private.require_branch(p_location_id, 'floor.read');
  if p_from is null or p_days is null or p_days not between 1 and 8 then
    perform private.fail(400, 'invalid', 'Choose up to eight days.');
  end if;
  select time_zone into v_zone from app.locations where id = p_location_id;
  v_span := tstzrange(p_from::timestamp at time zone v_zone, (p_from + p_days)::timestamp at time zone v_zone);
  return jsonb_build_object(
    'services', (select coalesce(jsonb_agg(jsonb_build_object('date', d::date,
        'startsAt', (d + p.start_minute * interval '1 minute') at time zone v_zone,
        'endsAt', (d + p.end_minute * interval '1 minute') at time zone v_zone) order by d, p.start_minute), '[]')
      from generate_series(p_from::timestamp, p_from::timestamp + (p_days - 1) * interval '1 day', interval '1 day') d
      join app.service_periods p on p.location_id = p_location_id and p.day_of_week = extract(dow from d)),
    'reservations', (select coalesce(jsonb_agg(private.booking_summary(r) order by r.starts_at, r.id), '[]')
      from app.reservations r where r.location_id = p_location_id
        and r.starts_at >= lower(v_span) and r.starts_at < upper(v_span)),
    'blocks', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'startsAt', lower(b.span),
        'endsAt', upper(b.span), 'reason', b.reason, 'tables', (select jsonb_agg(
          jsonb_build_object('id', t.id, 'code', t.code) order by t.code)
          from app.table_occupancy o join app.dining_tables t on t.id = o.table_id where o.block_id = b.id))
        order by lower(b.span)), '[]')
      from app.table_blocks b where b.location_id = p_location_id and b.released_at is null and b.span && v_span),
    'closures', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'startsAt', lower(c.span),
        'endsAt', upper(c.span), 'reason', c.reason) order by lower(c.span)), '[]')
      from app.closures c where c.location_id = p_location_id and c.span && v_span));
end;
$$;

-- Finds the restaurant of a booking, then checks the caller's role there.
create function private.require_reservation(p_reservation_id uuid) returns app.reservations
language plpgsql stable set search_path = '' as $$
declare
  v_row app.reservations;
begin
  perform private.require_user();
  select r.* into v_row from app.reservations r where r.id = p_reservation_id
    and r.location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This booking was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'reservations.write');
  return v_row;
end;
$$;

create function api.get_reservation(p_reservation_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_reservation(p_reservation_id);
begin
  return private.booking_summary(v_row) || jsonb_build_object('note', v_row.note,
    'expiresAt', v_row.expires_at, 'changeUntil', v_row.change_until, 'createdAt', v_row.created_at,
    'contact', private.contact_view(v_row.contact_id, v_row.location_id),
    'events', (select jsonb_agg(jsonb_build_object('id', e.id, 'at', e.created_at, 'kind', e.kind,
        'from', e.from_status, 'to', e.to_status, 'reason', e.reason,
        'actor', private.actor_name(e.org_id, e.actor_kind, e.actor_user_id)) order by e.id desc)
      from app.reservation_events e where e.reservation_id = v_row.id),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'topic', o.topic,
        'dueAt', o.available_at) order by o.id), '[]')
      from app.outbox_events o where o.resource_id = v_row.id));
end;
$$;

create function api.find_staff_times(
  p_location_id uuid, p_date date, p_guests integer, p_reservation_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.require_branch(p_location_id, 'reservations.write');
  select * into v_location from app.locations where id = p_location_id;
  return private.times_answer(v_location, p_date, p_guests, true, p_reservation_id);
end;
$$;

create function api.add_reservation(
  p_location_id uuid, p_starts_at timestamptz, p_guests integer, p_name text, p_email text,
  p_phone text, p_note text, p_table_ids uuid[], p_walk_in boolean, p_key uuid
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'reservations.write');
  v_name text := coalesce(nullif(trim(p_name), ''), case when p_walk_in then 'Walk-in' end);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_note text := nullif(trim(p_note), '');
  v_starts timestamptz := case when p_walk_in then date_trunc('minute', now()) else p_starts_at end;
  v_location app.locations;
  v_contact uuid;
  v_row app.reservations;
begin
  if p_key is null or p_walk_in is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  select r.* into v_row from private.booking_keys k join app.reservations r on r.id = k.reservation_id
  where k.key_hash = private.keyed_hash('staff:' || p_key) and r.location_id = p_location_id;
  if found then
    return v_row.id;
  end if;
  perform private.fail_fields(
    private.request_errors(v_location, (v_starts at time zone v_location.time_zone)::date, p_guests, true)
    || private.contact_errors(v_name, v_email, v_phone, false)
    || case when v_note is not null and not private.is_long_text(v_note, 1, 400)
      then '{"note": "Keep the note under 400 characters."}'::jsonb else '{}' end);
  perform private.require_start(v_location, v_starts, true);
  perform private.require_table_choice(p_location_id, p_guests, p_table_ids);
  perform private.count_demo_write(v_org);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_org, v_name, v_email, v_phone, v_starts + interval '31 days') returning id into v_contact;
  v_row := private.insert_booking(v_location, v_contact, case when p_walk_in then 'walk_in' else 'staff' end,
    v_starts, p_guests, v_note, p_table_ids, 'staff');
  insert into private.booking_keys (key_hash, request_hash, reservation_id)
  values (private.keyed_hash('staff:' || p_key), private.keyed_hash(v_row.id::text), v_row.id);
  return v_row.id;
end;
$$;

create function api.move_reservation(
  p_reservation_id uuid, p_version integer, p_starts_at timestamptz, p_guests integer, p_table_ids uuid[]
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_reservation(p_reservation_id);
  v_location app.locations;
begin
  v_location := private.lock_bookings(v_row.location_id);
  v_row := private.lock_booking(p_reservation_id, p_version);
  perform private.fail_fields(private.request_errors(v_location,
    (p_starts_at at time zone v_location.time_zone)::date, p_guests, true));
  -- Keeping the time is allowed even when the restaurant's hours have changed since.
  if p_starts_at is distinct from v_row.starts_at then
    perform private.require_start(v_location, p_starts_at, true);
  end if;
  perform private.require_table_choice(v_row.location_id, p_guests, p_table_ids);
  perform private.count_demo_write(v_row.org_id);
  perform private.expire_holds(v_row.location_id);
  perform private.move_booking(v_location, v_row, p_starts_at, p_guests, p_table_ids, 'staff');
end;
$$;

create function api.set_reservation_status(
  p_reservation_id uuid, p_version integer, p_status text, p_reason text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_reservation(p_reservation_id);
  v_reason text := nullif(trim(p_reason), '');
begin
  if p_status is null or p_status not in ('confirmed', 'seated', 'completed', 'cancelled', 'no_show') then
    perform private.fail(400, 'invalid', 'Choose a status from the list.');
  end if;
  if v_reason is not null and not private.is_text(v_reason, 1, 200) then
    perform private.fail_fields('{"reason": "Keep the reason under 200 characters."}');
  end if;
  perform private.lock_bookings(v_row.location_id);
  v_row := private.lock_booking(p_reservation_id, p_version);
  perform private.count_demo_write(v_row.org_id);
  perform private.set_booking_status(v_row, p_status::app.reservation_status, 'staff', v_reason);
end;
$$;

-- Undoes a mistake, such as a guest marked as a no-show. Owners and managers only, with a reason.
create function api.correct_reservation(p_reservation_id uuid, p_version integer, p_status text, p_reason text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_reservation(p_reservation_id);
  v_from app.reservation_status;
  v_reason text := trim(p_reason);
begin
  perform private.require_branch(v_row.location_id, 'branch.write');
  if not private.is_text(v_reason, 3, 200) then
    perform private.fail_fields('{"reason": "Give a reason of up to 200 characters."}');
  end if;
  perform private.lock_bookings(v_row.location_id);
  v_row := private.lock_booking(p_reservation_id, p_version);
  v_from := v_row.status;
  if (v_from::text, coalesce(p_status, '')) not in (('cancelled', 'confirmed'), ('no_show', 'confirmed'),
    ('no_show', 'seated'), ('completed', 'seated'), ('seated', 'confirmed')) then
    perform private.fail(409, 'not_allowed', 'This booking cannot change that way.');
  end if;
  if v_row.free_at <= now() and v_from <> 'seated' then
    perform private.fail(409, 'not_allowed', 'This booking is over, so it cannot be reopened.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  perform private.expire_holds(v_row.location_id);
  perform private.free_tables(v_row.id);
  update app.reservations set status = p_status::app.reservation_status, version = version + 1
  where id = v_row.id returning * into v_row;
  if not private.take_tables(v_row, true, null) then
    perform private.fail(409, 'no_table', 'No table is free for this booking any more.');
  end if;
  perform private.record_event(v_row, 'corrected', v_from, 'staff', v_reason);
  perform private.audit(v_row.org_id, v_row.location_id, 'booking.corrected', 'reservation', v_row.id,
    jsonb_build_object('reference', v_row.reference, 'from', v_from, 'to', p_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- Floor

create function api.get_floor(p_location_id uuid, p_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_at timestamptz := coalesce(p_at, now());
begin
  perform private.require_branch(p_location_id, 'floor.read');
  if not isfinite(v_at) then
    perform private.fail(400, 'invalid', 'Choose a time.');
  end if;
  return jsonb_build_object('at', v_at,
    'areas', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name)
        order by a.position, a.name), '[]') from app.dining_areas a where a.location_id = p_location_id),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'min', g.min_guests, 'max', g.max_guests,
        'tableIds', (select jsonb_agg(m.table_id) from app.table_group_members m where m.group_id = g.id))
        order by g.created_at, g.id), '[]')
      from app.table_groups g where g.location_id = p_location_id),
    'closure', (select c.reason from app.closures c where c.location_id = p_location_id and c.span @> v_at),
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.code, 'areaId', t.area_id,
        'min', t.min_guests, 'max', t.max_guests, 'shape', t.shape, 'x', t.x, 'y', t.y,
        'autoBook', t.auto_book, 'active', t.active, 'version', t.version,
        'booking', case when r.id is not null then private.booking_summary(r) end,
        'turnover', r.id is not null and r.ends_at <= v_at and r.status <> 'seated',
        'block', case when b.id is not null then jsonb_build_object('id', b.id, 'reason', b.reason,
          'endsAt', upper(b.span)) end,
        'nextAt', (select min(lower(n.span)) from app.table_occupancy n
          where n.table_id = t.id and n.active and lower(n.span) > v_at and lower(n.span) < v_at + interval '12 hours'))
        order by t.area_id, length(t.code), t.code), '[]')
      from app.dining_tables t
      left join app.table_occupancy o on o.table_id = t.id and o.active and o.span @> v_at
      left join app.reservations r on r.id = o.reservation_id
        and (r.expires_at is null or r.expires_at > now())
      left join app.table_blocks b on b.id = o.block_id
      where t.location_id = p_location_id));
end;
$$;

create function api.save_area(p_location_id uuid, p_area_id uuid, p_name text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_name text := trim(p_name);
  v_id uuid := p_area_id;
begin
  perform private.lock_bookings(p_location_id);
  if not private.is_text(v_name, 1, 60) then
    perform private.fail_fields('{"name": "Enter a name of up to 60 characters."}');
  end if;
  if exists (select 1 from app.dining_areas where location_id = p_location_id and name = v_name
    and id is distinct from p_area_id) then
    perform private.fail_fields('{"name": "Another area already has this name."}');
  end if;
  perform private.count_demo_write(v_org);
  if p_area_id is null then
    if (select count(*) from app.dining_areas where location_id = p_location_id) >= 12 then
      perform private.fail(409, 'limit_reached', 'A restaurant can have 12 areas.');
    end if;
    insert into app.dining_areas (org_id, location_id, name, position)
    values (v_org, p_location_id, v_name,
      (select count(*) from app.dining_areas where location_id = p_location_id)) returning id into v_id;
  else
    update app.dining_areas set name = v_name where id = p_area_id and location_id = p_location_id;
    if not found then
      perform private.fail(404, 'not_found', 'This area was not found.');
    end if;
  end if;
  perform private.audit(v_org, p_location_id, 'floor.area_saved', 'area', v_id, jsonb_build_object('name', v_name));
  return v_id;
end;
$$;

-- p_table_id is empty for a new table.
create function api.save_table(
  p_location_id uuid, p_table_id uuid, p_version integer, p_area_id uuid, p_code text, p_min integer,
  p_max integer, p_shape text, p_x integer, p_y integer, p_auto_book boolean, p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_code text := upper(trim(p_code));
  v_old app.dining_tables;
  v_id uuid;
begin
  perform private.lock_bookings(p_location_id);
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'area', case when not exists (select 1 from app.dining_areas where id = p_area_id
      and location_id = p_location_id) then 'Choose an area.' end,
    'code', case when coalesce(v_code, '') !~ '^[A-Z0-9][A-Z0-9-]{0,7}$'
        then 'Use up to 8 letters, numbers or hyphens.'
      when exists (select 1 from app.dining_tables where location_id = p_location_id and code = v_code
        and id is distinct from p_table_id) then 'Another table already has this code.' end,
    'min', case when p_min is null or p_min not between 1 and 30 or p_min > p_max
      then 'Enter a number from 1 up to the largest party.' end,
    'max', case when p_max is null or p_max not between 1 and 30 then 'Enter 1 to 30 guests.' end,
    'shape', case when coalesce(p_shape, '') not in ('round', 'rectangle') then 'Choose a shape.' end,
    'x', case when p_x is null or p_x not between 0 and 23 then 'Enter 0 to 23.' end,
    'y', case when p_y is null or p_y not between 0 and 13 then 'Enter 0 to 13.' end)));
  if p_auto_book is null or p_active is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  if p_table_id is null then
    if (select count(*) from app.dining_tables where location_id = p_location_id) >= 100 then
      perform private.fail(409, 'limit_reached', 'A restaurant can have 100 tables.');
    end if;
    perform private.count_demo_write(v_org);
    insert into app.dining_tables (org_id, location_id, area_id, code, min_guests, max_guests, shape, x, y,
      auto_book, active)
    values (v_org, p_location_id, p_area_id, v_code, p_min, p_max, p_shape, p_x, p_y, p_auto_book, p_active)
    returning id into v_id;
  else
    select * into v_old from app.dining_tables where id = p_table_id and location_id = p_location_id for update;
    if v_old.id is null then
      perform private.fail(404, 'not_found', 'This table was not found.');
    elsif v_old.version is distinct from p_version then
      perform private.fail(409, 'changed_elsewhere',
        'Someone else changed this table. Load the latest version, then try again.');
    end if;
    -- Guests who already have this table keep it.
    if (not p_active or p_max < v_old.max_guests) and exists (
      select 1 from app.table_occupancy o join app.reservations r on r.id = o.reservation_id
      where o.table_id = p_table_id and o.active and upper(o.span) > now()
        and (not p_active or r.party_size > p_max)) then
      perform private.fail(409, 'not_allowed',
        'Guests are booked at this table. Move their bookings first.');
    end if;
    perform private.count_demo_write(v_org);
    update app.dining_tables set area_id = p_area_id, code = v_code, min_guests = p_min, max_guests = p_max,
      shape = p_shape, x = p_x, y = p_y, auto_book = p_auto_book, active = p_active, version = version + 1
    where id = p_table_id;
    v_id := p_table_id;
  end if;
  perform private.audit(v_org, p_location_id, 'floor.table_saved', 'table', v_id, jsonb_build_object('code', v_code));
  return v_id;
end;
$$;

create function api.add_table_group(p_location_id uuid, p_table_ids uuid[], p_min integer, p_max integer)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_ids uuid[] := array(select distinct id from unnest(p_table_ids) id order by id);
  v_seats integer;
  v_id uuid;
begin
  perform private.lock_bookings(p_location_id);
  select sum(max_guests) into v_seats from app.dining_tables
  where location_id = p_location_id and id = any (v_ids) having count(*) = cardinality(v_ids)
    and count(distinct area_id) = 1;
  if v_seats is null or cardinality(v_ids) not between 2 and 6 then
    perform private.fail_fields('{"tables": "Choose 2 to 6 tables in the same area."}');
  end if;
  if p_max is null or p_min is null or p_min < 1 or p_min > p_max or p_max > least(v_seats, 60) then
    perform private.fail_fields(jsonb_build_object('max',
      format('Together these tables seat up to %s guests.', least(v_seats, 60))));
  end if;
  if exists (select 1 from app.table_groups g where g.location_id = p_location_id and v_ids =
    array(select m.table_id from app.table_group_members m where m.group_id = g.id order by m.table_id)) then
    perform private.fail_fields('{"tables": "These tables are already a group."}');
  end if;
  if (select count(*) from app.table_groups where location_id = p_location_id) >= 40 then
    perform private.fail(409, 'limit_reached', 'A restaurant can have 40 groups.');
  end if;
  perform private.count_demo_write(v_org);
  insert into app.table_groups (org_id, location_id, min_guests, max_guests)
  values (v_org, p_location_id, p_min, p_max) returning id into v_id;
  insert into app.table_group_members (location_id, group_id, table_id)
  select p_location_id, v_id, id from unnest(v_ids) id;
  perform private.audit(v_org, p_location_id, 'floor.group_added', 'table_group', v_id);
  return v_id;
end;
$$;

-- Bookings that already use the tables together keep them.
create function api.remove_table_group(p_location_id uuid, p_group_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  perform private.lock_bookings(p_location_id);
  delete from app.table_groups where id = p_group_id and location_id = p_location_id;
  if not found then
    perform private.fail(404, 'not_found', 'This group was not found.');
  end if;
  perform private.count_demo_write(v_org);
  perform private.audit(v_org, p_location_id, 'floor.group_removed', 'table_group', p_group_id);
end;
$$;

create function private.span_errors(p_from timestamptz, p_to timestamptz, p_reason text, p_longest interval)
returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'from', case when p_from is null or not isfinite(p_from) or p_from > now() + interval '400 days'
      then 'Choose a start.' end,
    'to', case when p_to is null or not isfinite(p_to) or p_to <= p_from or p_to <= now()
        then 'The end must be later than the start and later than now.'
      when p_to > p_from + p_longest then format('Choose an end within %s days.', extract(day from p_longest)) end,
    'reason', case when not private.is_text(trim(p_reason), 1, 120) then 'Give a reason of up to 120 characters.' end));
$$;

create function api.block_tables(
  p_location_id uuid, p_table_ids uuid[], p_from timestamptz, p_to timestamptz, p_reason text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'reservations.write');
  v_ids uuid[] := array(select distinct id from unnest(p_table_ids) id order by id);
  v_id uuid;
begin
  perform private.lock_bookings(p_location_id);
  perform private.fail_fields(private.span_errors(p_from, p_to, p_reason, interval '60 days')
    || case when cardinality(v_ids) = 0 or (select count(*) from app.dining_tables
        where location_id = p_location_id and id = any (v_ids)) <> cardinality(v_ids)
      then '{"tables": "Choose at least one table."}'::jsonb else '{}' end);
  perform private.count_demo_write(v_org);
  perform private.expire_holds(p_location_id);
  insert into app.table_blocks (org_id, location_id, span, reason)
  values (v_org, p_location_id, tstzrange(p_from, p_to), trim(p_reason)) returning id into v_id;
  begin
    insert into app.table_occupancy (org_id, location_id, table_id, block_id, span)
    select v_org, p_location_id, id, v_id, tstzrange(p_from, p_to) from unnest(v_ids) id;
  exception when exclusion_violation then
    perform private.fail(409, 'no_table',
      'A table is booked or blocked in that time. Move the booking first, or choose another time.');
  end;
  perform private.audit(v_org, p_location_id, 'floor.tables_blocked', 'table_block', v_id,
    jsonb_build_object('tables', (select jsonb_agg(code order by code) from app.dining_tables where id = any (v_ids))));
  return v_id;
end;
$$;

create function api.release_block(p_location_id uuid, p_block_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'reservations.write');
begin
  perform private.lock_bookings(p_location_id);
  update app.table_blocks set released_at = now()
  where id = p_block_id and location_id = p_location_id and released_at is null;
  if not found then
    perform private.fail(404, 'not_found', 'This block was not found, or it was already lifted.');
  end if;
  perform private.count_demo_write(v_org);
  update app.table_occupancy set active = false where block_id = p_block_id;
  perform private.audit(v_org, p_location_id, 'floor.block_released', 'table_block', p_block_id);
end;
$$;

-- Existing bookings never disappear with a closure. Without p_keep_bookings the answer is a refusal
-- that says how many there are.
create function api.add_closure(
  p_location_id uuid, p_from timestamptz, p_to timestamptz, p_reason text, p_keep_bookings boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_count integer;
  v_id uuid;
begin
  perform private.lock_bookings(p_location_id);
  perform private.fail_fields(private.span_errors(p_from, p_to, p_reason, interval '90 days'));
  if exists (select 1 from app.closures where location_id = p_location_id and span && tstzrange(p_from, p_to)) then
    perform private.fail_fields('{"from": "Another closure overlaps this time."}');
  end if;
  select count(*) into v_count from app.reservations where location_id = p_location_id
    and status in ('pending_request', 'held', 'confirmed', 'seated')
    and tstzrange(starts_at, ends_at) && tstzrange(p_from, p_to);
  if v_count > 0 and p_keep_bookings is not true then
    perform private.fail_fields(jsonb_build_object('keep', format(
      '%s %s in this time and will stay until you move or cancel them. Confirm to continue.',
      v_count, case when v_count = 1 then 'booking falls' else 'bookings fall' end)));
  end if;
  perform private.count_demo_write(v_org);
  insert into app.closures (org_id, location_id, span, reason)
  values (v_org, p_location_id, tstzrange(p_from, p_to), trim(p_reason)) returning id into v_id;
  perform private.audit(v_org, p_location_id, 'floor.closure_added', 'closure', v_id);
  return v_id;
end;
$$;

create function api.remove_closure(p_location_id uuid, p_closure_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  perform private.lock_bookings(p_location_id);
  delete from app.closures where id = p_closure_id and location_id = p_location_id;
  if not found then
    perform private.fail(404, 'not_found', 'This closure was not found.');
  end if;
  perform private.count_demo_write(v_org);
  perform private.audit(v_org, p_location_id, 'floor.closure_removed', 'closure', p_closure_id);
end;
$$;

create function api.set_manual_confirmation(p_location_id uuid, p_version integer, p_manual boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  if p_manual is null then
    perform private.fail(400, 'invalid', 'Choose how bookings are confirmed.');
  end if;
  perform private.lock_location(p_location_id, p_version);
  perform private.count_demo_write(v_org);
  update app.locations set confirm_manually = p_manual, version = version + 1 where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.details_changed', 'location', p_location_id);
end;
$$;

grant execute on function api.list_reservations(uuid, date, integer), api.get_reservation(uuid),
  api.find_staff_times(uuid, date, integer, uuid),
  api.add_reservation(uuid, timestamptz, integer, text, text, text, text, uuid[], boolean, uuid),
  api.move_reservation(uuid, integer, timestamptz, integer, uuid[]),
  api.set_reservation_status(uuid, integer, text, text), api.correct_reservation(uuid, integer, text, text),
  api.get_floor(uuid, timestamptz), api.save_area(uuid, uuid, text),
  api.save_table(uuid, uuid, integer, uuid, text, integer, integer, text, integer, integer, boolean, boolean),
  api.add_table_group(uuid, uuid[], integer, integer), api.remove_table_group(uuid, uuid),
  api.block_tables(uuid, uuid[], timestamptz, timestamptz, text), api.release_block(uuid, uuid),
  api.add_closure(uuid, timestamptz, timestamptz, text, boolean), api.remove_closure(uuid, uuid),
  api.set_manual_confirmation(uuid, integer, boolean)
  to authenticated;

drop function api.get_location(uuid);
create function api.get_location(p_location_id uuid) returns table (
  slug text, name text, city text, currency text, time_zone text, locale text, version integer,
  published boolean, identity_locked boolean, intro text, access_note text,
  booking_window_days integer, min_notice_minutes integer, max_party integer,
  slot_minutes integer, seating_minutes integer, turnover_minutes integer,
  confirm_manually boolean, hours jsonb, publish_problems text[], closures jsonb
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'branch.read');
  return query
    select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.version,
      l.published, l.first_published_at is not null, l.intro, l.access_note,
      l.booking_window_days, l.min_notice_minutes, l.max_party,
      l.slot_minutes, l.seating_minutes, l.turnover_minutes, l.confirm_manually,
      coalesce((select jsonb_agg(jsonb_build_object(
          'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
          order by p.day_of_week, p.start_minute)
        from app.service_periods p where p.location_id = l.id), '[]'),
      private.publish_problems(l.id),
      coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'startsAt', lower(c.span),
          'endsAt', upper(c.span), 'reason', c.reason) order by lower(c.span))
        from app.closures c where c.location_id = l.id and upper(c.span) > now()), '[]')
    from app.locations l where l.id = p_location_id;
end;
$$;
grant execute on function api.get_location(uuid) to authenticated;
