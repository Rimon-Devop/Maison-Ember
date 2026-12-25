-- Tables, blocks, closures and bookings. One occupancy table records everything that takes a dining
-- table, and the database itself refuses overlaps (ADR-002, ADR-013).

create table app.dining_areas (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  name text not null check (char_length(name) between 1 and 60),
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (location_id, id),
  unique (location_id, name)
);

-- x and y are cells of a 24 by 14 grid, used only to draw the plan.
create table app.dining_tables (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  area_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{0,7}$'),
  min_guests smallint not null check (min_guests >= 1),
  max_guests smallint not null check (max_guests <= 30),
  shape text not null check (shape in ('round', 'rectangle')),
  x smallint not null check (x between 0 and 23),
  y smallint not null check (y between 0 and 13),
  auto_book boolean not null default true,
  active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_guests <= max_guests),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (location_id, area_id) references app.dining_areas (location_id, id) on delete restrict,
  unique (location_id, id),
  unique (location_id, code)
);
create trigger dining_tables_touch before update on app.dining_tables
  for each row execute function private.touch_updated_at();

-- Tables that staff really push together. Nothing else is ever combined.
create table app.table_groups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  min_guests smallint not null check (min_guests >= 1),
  max_guests smallint not null check (max_guests <= 60),
  created_at timestamptz not null default now(),
  check (min_guests <= max_guests),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (location_id, id)
);
create table app.table_group_members (
  location_id uuid not null,
  group_id uuid not null,
  table_id uuid not null,
  primary key (group_id, table_id),
  foreign key (location_id, group_id) references app.table_groups (location_id, id) on delete cascade,
  foreign key (location_id, table_id) references app.dining_tables (location_id, id) on delete restrict
);
create index table_group_members_table on app.table_group_members (location_id, table_id);

create table app.closures (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  span tstzrange not null check (not isempty(span) and lower(span) is not null and upper(span) is not null),
  reason text not null check (char_length(reason) between 1 and 120),
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  exclude using gist (location_id with =, span with &&)
);

create table app.table_blocks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  span tstzrange not null check (not isempty(span)),
  reason text not null check (char_length(reason) between 1 and 120),
  released_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (location_id, id)
);

-- Contact details live apart from bookings, so they can be erased while the booking history stays.
create table app.guest_contacts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  name text not null check (char_length(name) between 1 and 80),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 30),
  erase_after timestamptz not null,
  erased_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create index guest_contacts_erase on app.guest_contacts (erase_after) where erased_at is null;

create type app.reservation_status as enum ('pending_request', 'held', 'confirmed', 'seated',
  'completed', 'cancelled', 'no_show', 'expired');

create table app.reservations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  contact_id uuid not null,
  reference text not null unique check (reference ~ '^[A-HJ-NP-Z2-9]{8}$'),
  source text not null check (source in ('online', 'staff', 'walk_in', 'waitlist')),
  status app.reservation_status not null,
  party_size smallint not null check (party_size between 1 and 60),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Includes the turnover. The table is free again from this moment.
  free_at timestamptz not null,
  -- The rules at the time of booking, so later settings do not change what a guest agreed to.
  time_zone text not null,
  change_until timestamptz not null,
  -- Set only while the table is kept for a request or a payment.
  expires_at timestamptz,
  note text check (char_length(note) <= 400),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at and ends_at <= free_at),
  check ((status in ('pending_request', 'held')) = (expires_at is not null)),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict,
  unique (location_id, id)
);
create index reservations_day on app.reservations (location_id, starts_at);
create index reservations_expiry on app.reservations (expires_at) where expires_at is not null;
create index reservations_contact on app.reservations (contact_id);
create trigger reservations_touch before update on app.reservations
  for each row execute function private.touch_updated_at();

create table app.table_occupancy (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  table_id uuid not null,
  reservation_id uuid,
  block_id uuid,
  -- Start included, end excluded, so one party may begin exactly when the last turnover ends.
  span tstzrange not null check (not isempty(span) and lower_inc(span) and not upper_inc(span)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (num_nonnulls(reservation_id, block_id) = 1),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (location_id, table_id) references app.dining_tables (location_id, id) on delete restrict,
  foreign key (location_id, reservation_id) references app.reservations (location_id, id) on delete restrict,
  foreign key (location_id, block_id) references app.table_blocks (location_id, id) on delete restrict,
  constraint table_occupancy_no_overlap
    exclude using gist (table_id with =, span with &&) where (active)
);
create index table_occupancy_reservation on app.table_occupancy (reservation_id) where active;
create index table_occupancy_block on app.table_occupancy (block_id) where active;
create index table_occupancy_location on app.table_occupancy using gist (location_id, span) where (active);

create table app.reservation_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  location_id uuid not null,
  reservation_id uuid not null,
  kind text not null check (kind in ('created', 'status', 'moved', 'corrected')),
  from_status app.reservation_status,
  to_status app.reservation_status not null,
  actor_kind text not null check (actor_kind in ('guest', 'staff', 'system')),
  actor_user_id uuid,
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  foreign key (location_id, reservation_id) references app.reservations (location_id, id) on delete restrict
);
create index reservation_events_reservation on app.reservation_events (reservation_id, id);
create trigger reservation_events_protect before update or delete on app.reservation_events
  for each row execute function private.protect_history();

-- Messages to prepare, written in the same transaction as the change they describe. Nothing reads
-- this table yet: the worker arrives in Phase 11 and only captures messages.
create table app.outbox_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references app.organizations on delete restrict,
  location_id uuid,
  topic text not null check (topic ~ '^[a-z]+\.[a-z_]+$'),
  resource_id uuid not null,
  dedup_key text not null unique,
  available_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued')),
  created_at timestamptz not null default now()
);
create index outbox_events_ready on app.outbox_events (available_at) where status = 'queued';
create index outbox_events_resource on app.outbox_events (resource_id);

-- Remembers a request, so sending it twice makes one booking.
create table private.booking_keys (
  key_hash bytea primary key,
  request_hash bytea not null,
  reservation_id uuid not null references app.reservations on delete cascade,
  created_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['app.dining_areas', 'app.dining_tables', 'app.table_groups',
    'app.table_group_members', 'app.closures', 'app.table_blocks', 'app.guest_contacts',
    'app.reservations', 'app.table_occupancy', 'app.reservation_events', 'app.outbox_events',
    'private.booking_keys'] loop
    execute format('alter table %s enable row level security', t);
  end loop;
end $$;

alter table app.locations add column confirm_manually boolean not null default false;

-- ---------------------------------------------------------------------------
-- Small helpers

create function private.is_long_text(p_value text, p_min integer, p_max integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_value is not null and char_length(p_value) between p_min and p_max
    and replace(p_value, chr(10), '') !~ '[[:cntrl:]]';
$$;

create function private.contact_errors(
  p_name text, p_email text, p_phone text, p_email_required boolean
) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', case when not private.is_text(p_name, 1, 80) then 'Enter a name of up to 80 characters.' end,
    'email', case when p_email is null and not p_email_required then null
      when p_email is null or char_length(p_email) > 254
        or p_email !~ '^[^\s@<>"(),;:\\]+@[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$'
      then 'Enter an email address such as name@example.com.' end,
    'phone', case when p_phone is not null and p_phone !~ '^\+?[0-9][0-9 ()-]{5,28}$'
      then 'Enter a phone number, or leave it empty.' end));
$$;

create function private.new_reference() returns text
language plpgsql volatile set search_path = '' as $$
declare
  c_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32, so each byte maps evenly
  v_bytes bytea := extensions.gen_random_bytes(8);
begin
  return (select string_agg(substr(c_letters, get_byte(v_bytes, i) % 32 + 1, 1), '')
    from generate_series(0, 7) i);
end;
$$;

create function private.queue(
  p_org_id uuid, p_location_id uuid, p_topic text, p_resource_id uuid, p_dedup text,
  p_available_at timestamptz default now()
) returns void
language sql volatile set search_path = '' as $$
  insert into app.outbox_events (org_id, location_id, topic, resource_id, dedup_key, available_at)
  values (p_org_id, p_location_id, p_topic, p_resource_id, p_topic || ':' || p_dedup, p_available_at)
  on conflict (dedup_key) do nothing;
$$;

-- Everything that takes or frees a table at one restaurant waits here, so two requests are handled
-- one after the other. The exclusion constraint above stays the last word.
create function private.lock_bookings(p_location_id uuid) returns app.locations
language sql volatile set search_path = '' as $$
  select l from app.locations l where l.id = p_location_id for no key update;
$$;

-- A restaurant the caller may book at: a public one, or one where the caller takes bookings.
create function private.require_bookable(p_location_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not coalesce(private.is_public_location(p_location_id), false) and not exists (
    select 1 from private.my_locations_with('reservations.write') l where l = p_location_id) then
    perform private.fail(404, 'not_found', 'This restaurant was not found.');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Times

-- Every start time a service offers on a local date. Both ends are turned into real instants first
-- and the steps are taken between them, so a clock change never produces a time that does not exist
-- or the same instant twice.
create function private.service_starts(p_location app.locations, p_date date)
returns table (starts_at timestamptz)
language sql stable set search_path = '' as $$
  select s from app.service_periods p
  cross join lateral generate_series(
    (p_date + p.start_minute * interval '1 minute') at time zone p_location.time_zone,
    (p_date + p.end_minute * interval '1 minute') at time zone p_location.time_zone
      - p_location.seating_minutes * interval '1 minute',
    p_location.slot_minutes * interval '1 minute') s
  where p.location_id = p_location.id and p.day_of_week = extract(dow from p_date)
  order by s;
$$;

-- Single tables first, then approved groups, each from the smallest that fits.
create function private.table_options(p_location_id uuid, p_party integer, p_staff boolean)
returns table (table_ids uuid[], rank bigint)
language sql stable set search_path = '' as $$
  with options as (
    select array[t.id] as ids, t.max_guests as seats, not t.auto_book as by_hand, 1 as tables, t.code as label
    from app.dining_tables t
    where t.location_id = p_location_id and t.active and (p_staff or t.auto_book)
      and p_party between t.min_guests and t.max_guests
    union all
    select array_agg(t.id order by t.id), g.max_guests, not bool_and(t.auto_book), count(*)::integer,
      min(t.code)
    from app.table_groups g
    join app.table_group_members m on m.group_id = g.id
    join app.dining_tables t on t.id = m.table_id
    where g.location_id = p_location_id and p_party between g.min_guests and g.max_guests
    group by g.id, g.max_guests
    having bool_and(t.active) and (p_staff or bool_and(t.auto_book))
  )
  select ids, row_number() over (order by by_hand, tables > 1, seats, tables, label) from options;
$$;

-- An estimate. Only the booking itself, made under the lock, is a promise.
create function private.free_times(
  p_location app.locations, p_date date, p_party integer, p_staff boolean, p_except uuid
) returns table (starts_at timestamptz, available boolean)
language sql stable set search_path = '' as $$
  select s.starts_at, exists (
    select 1 from private.table_options(p_location.id, p_party, p_staff) o
    where not exists (
      select 1 from app.table_occupancy t
      left join app.reservations r on r.id = t.reservation_id
      where t.active and t.table_id = any (o.table_ids)
        and t.span && tstzrange(s.starts_at, s.starts_at
          + (p_location.seating_minutes + p_location.turnover_minutes) * interval '1 minute')
        and (r.id is null or (r.id is distinct from p_except
          and (r.expires_at is null or r.expires_at > now())))))
  from private.service_starts(p_location, p_date) s
  where s.starts_at >= now() + case when p_staff then interval '0'
      else p_location.min_notice_minutes * interval '1 minute' end
    and not exists (select 1 from app.closures c where c.location_id = p_location.id
      and c.span && tstzrange(s.starts_at,
        s.starts_at + p_location.seating_minutes * interval '1 minute'));
$$;

create function private.request_errors(
  p_location app.locations, p_date date, p_party integer, p_staff boolean
) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'guests', case when p_party is null or p_party < 1
        or p_party > case when p_staff then 60 else p_location.max_party end
      then case when p_staff then 'Enter 1 to 60 guests.'
        else format('Choose between 1 and %s guests.', p_location.max_party) end end,
    'date', case when p_date is null then 'Choose a date.'
      when p_date < (now() at time zone p_location.time_zone)::date then 'That date has passed. Choose a later one.'
      when p_date > (now() at time zone p_location.time_zone)::date
          + case when p_staff then 365 else p_location.booking_window_days end
      then format('Tables open %s days ahead. Choose an earlier date.',
        case when p_staff then 365 else p_location.booking_window_days end) end));
$$;

-- The answer both guests and staff get. A label that would appear twice, in the hour a clock is set
-- back, also shows its offset.
create function private.times_answer(
  p_location app.locations, p_date date, p_party integer, p_staff boolean, p_except uuid
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_times jsonb;
  v_reason text;
begin
  perform private.fail_fields(private.request_errors(p_location, p_date, p_party, p_staff));
  with times as (
    select f.starts_at, f.available, to_char(f.starts_at at time zone p_location.time_zone, 'HH24:MI') as clock,
      extract(epoch from f.starts_at at time zone p_location.time_zone - f.starts_at at time zone 'UTC')
        / 3600 as offset_hours
    from private.free_times(p_location, p_date, p_party, p_staff, p_except) f
  )
  select coalesce(jsonb_agg(jsonb_build_object('startsAt', t.starts_at, 'available', t.available,
    'label', case when (select count(*) from times o where o.clock = t.clock) = 1 then t.clock
      else t.clock || ' (UTC+' || t.offset_hours::integer || ')' end) order by t.starts_at), '[]')
  into v_times from times t;
  if v_times = '[]' then
    v_reason := case
      when not exists (select 1 from private.service_starts(p_location, p_date)) then 'closed'
      when exists (select 1 from app.closures c where c.location_id = p_location.id
        and c.span && tstzrange(p_date::timestamp at time zone p_location.time_zone,
          (p_date + 1)::timestamp at time zone p_location.time_zone)) then 'closed_that_day'
      else 'too_late' end;
  elsif not exists (select 1 from app.dining_tables t where t.location_id = p_location.id
    and t.active and (p_staff or t.auto_book)) then
    v_reason := 'no_tables';
  elsif not exists (select 1 from jsonb_array_elements(v_times) t where (t ->> 'available')::boolean) then
    v_reason := 'full';
  end if;
  return jsonb_build_object('times', v_times, 'reason', v_reason, 'timeZone', p_location.time_zone);
end;
$$;

-- ---------------------------------------------------------------------------
-- Taking and freeing tables

create function private.record_event(
  p_row app.reservations, p_kind text, p_from app.reservation_status, p_actor text, p_reason text default null
) returns void
language sql volatile set search_path = '' as $$
  insert into app.reservation_events
    (org_id, location_id, reservation_id, kind, from_status, to_status, actor_kind, actor_user_id, reason)
  values (p_row.org_id, p_row.location_id, p_row.id, p_kind, p_from, p_row.status, p_actor,
    case when p_actor = 'staff' then auth.uid() end, p_reason);
$$;

create function private.free_tables(p_reservation_id uuid) returns void
language sql volatile set search_path = '' as $$
  update app.table_occupancy set active = false where reservation_id = p_reservation_id and active;
$$;

-- Ends requests and payment holds that ran out of time. Call it while holding the booking lock.
create function private.expire_holds(p_location_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
  v_from app.reservation_status;
begin
  for v_row in select * from app.reservations
    where location_id = p_location_id and expires_at <= now() order by id for update loop
    v_from := v_row.status;
    update app.reservations set status = 'expired', expires_at = null, version = version + 1
    where id = v_row.id returning * into v_row;
    perform private.free_tables(v_row.id);
    perform private.record_event(v_row, 'status', v_from, 'system');
    perform private.queue(v_row.org_id, v_row.location_id, 'booking.expired', v_row.id, v_row.id::text);
  end loop;
end;
$$;

create function private.expire_all_holds() returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_location uuid;
begin
  for v_location in select distinct location_id from app.reservations where expires_at <= now()
    order by 1 loop
    perform private.lock_bookings(v_location);
    perform private.expire_holds(v_location);
  end loop;
end;
$$;

-- Gives a booking its tables. p_table_ids is a member of staff's own choice. Returns false when
-- nothing is free.
create function private.take_tables(p_row app.reservations, p_staff boolean, p_table_ids uuid[])
returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  v_ids uuid[];
begin
  for v_ids in
    select o.table_ids from private.table_options(p_row.location_id, p_row.party_size, p_staff) o
    where p_table_ids is null and not exists (select 1 from app.table_occupancy t
      where t.active and t.table_id = any (o.table_ids)
        and t.span && tstzrange(p_row.starts_at, p_row.free_at))
    union all select p_table_ids where p_table_ids is not null
    limit 5
  loop
    begin
      insert into app.table_occupancy (org_id, location_id, table_id, reservation_id, span)
      select p_row.org_id, p_row.location_id, t, p_row.id, tstzrange(p_row.starts_at, p_row.free_at)
      from unnest(v_ids) t order by t;
      return true;
    exception when exclusion_violation then
      null; -- Taken in the meantime. The next option is tried.
    end;
  end loop;
  return false;
end;
$$;

-- Staff may choose one table or one approved group, never an invented combination.
create function private.require_table_choice(p_location_id uuid, p_party integer, p_table_ids uuid[])
returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_table_ids is not null and not exists (
    select 1 from app.dining_tables t where cardinality(p_table_ids) = 1 and t.id = p_table_ids[1]
      and t.location_id = p_location_id and t.active and t.max_guests >= p_party
    union all
    select 1 from app.table_groups g where g.location_id = p_location_id and g.max_guests >= p_party
      and (select array_agg(m.table_id order by m.table_id) from app.table_group_members m
        join app.dining_tables t on t.id = m.table_id and t.active where m.group_id = g.id)
        = (select array_agg(id order by id) from unnest(p_table_ids) id)
      and not exists (select 1 from app.table_group_members m join app.dining_tables t on t.id = m.table_id
        where m.group_id = g.id and not t.active)) then
    perform private.fail_fields('{"table": "Choose a table or group with enough seats."}');
  end if;
end;
$$;

create function private.fail_no_table() returns void
language sql volatile set search_path = '' as $$
  select private.fail(409, 'no_table', 'That table has just been taken. Choose another time.');
$$;

-- Checks a start time against the live rules. Staff may start at any minute of a service.
create function private.require_start(p_location app.locations, p_starts_at timestamptz, p_staff boolean)
returns void
language plpgsql stable set search_path = '' as $$
declare
  v_date date := (p_starts_at at time zone p_location.time_zone)::date;
  v_ok boolean;
begin
  if p_starts_at is null or not isfinite(p_starts_at) then
    perform private.fail_fields('{"time": "Choose a time."}');
  end if;
  if p_staff then
    v_ok := p_starts_at >= now() - interval '15 minutes'
      and exists (select 1 from app.service_periods p
        where p.location_id = p_location.id and p.day_of_week = extract(dow from v_date)
          and p_starts_at >= (v_date + p.start_minute * interval '1 minute') at time zone p_location.time_zone
          and p_starts_at < (v_date + p.end_minute * interval '1 minute') at time zone p_location.time_zone);
  else
    v_ok := p_starts_at >= now() + p_location.min_notice_minutes * interval '1 minute'
      and exists (select 1 from private.service_starts(p_location, v_date) s where s.starts_at = p_starts_at);
  end if;
  if not v_ok then
    perform private.fail_fields('{"time": "This time cannot be booked. Choose another."}');
  end if;
  if exists (select 1 from app.closures c where c.location_id = p_location.id
    and c.span && tstzrange(p_starts_at, p_starts_at + p_location.seating_minutes * interval '1 minute')) then
    perform private.fail_fields('{"time": "The restaurant is closed then. Choose another time."}');
  end if;
end;
$$;

-- Tells the guest what changed, and plans the reminder.
create function private.queue_booking(p_row app.reservations, p_topic text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform private.queue(p_row.org_id, p_row.location_id, p_topic, p_row.id, p_row.id || ':' || p_row.version);
  if p_row.status = 'confirmed' and p_row.starts_at - interval '24 hours' > now() then
    perform private.queue(p_row.org_id, p_row.location_id, 'booking.reminder', p_row.id,
      p_row.id || ':' || p_row.version, p_row.starts_at - interval '24 hours');
  end if;
end;
$$;

-- The one place that creates bookings. The caller holds the booking lock and has checked the rules.
create function private.insert_booking(
  p_location app.locations, p_contact_id uuid, p_source text, p_starts_at timestamptz, p_party integer,
  p_note text, p_table_ids uuid[], p_actor text
) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
  v_ends timestamptz := p_starts_at + p_location.seating_minutes * interval '1 minute';
  v_asks boolean := p_source = 'online' and p_location.confirm_manually;
  v_status app.reservation_status := case when p_source = 'walk_in' then 'seated'
    when p_source = 'online' and p_location.confirm_manually then 'pending_request' else 'confirmed' end;
begin
  perform private.expire_holds(p_location.id);
  insert into app.reservations (org_id, location_id, contact_id, reference, source, status, party_size,
    starts_at, ends_at, free_at, time_zone, change_until, expires_at, note)
  values (p_location.org_id, p_location.id, p_contact_id, private.new_reference(), p_source, v_status,
    p_party, p_starts_at, v_ends, v_ends + p_location.turnover_minutes * interval '1 minute',
    p_location.time_zone, p_starts_at - interval '24 hours',
    -- A request keeps its table for a day at most, and never past the start.
    case when v_asks then least(now() + interval '24 hours', p_starts_at) end, p_note)
  returning * into v_row;
  if not private.take_tables(v_row, p_source <> 'online', p_table_ids) then
    perform private.fail_no_table();
  end if;
  perform private.record_event(v_row, 'created', null, p_actor);
  if p_source <> 'walk_in' then
    perform private.queue_booking(v_row, case when v_asks then 'booking.requested' else 'booking.confirmed' end);
  end if;
  return v_row;
end;
$$;

create function private.lock_booking(p_reservation_id uuid, p_version integer) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
begin
  select * into v_row from app.reservations where id = p_reservation_id for update;
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'This booking changed in the meantime. Load the latest version, then try again.');
  end if;
  return v_row;
end;
$$;

-- Moves a booking in one step. If nothing is free the whole change is undone and the old booking,
-- with its table, is untouched.
create function private.move_booking(
  p_location app.locations, p_row app.reservations, p_starts_at timestamptz, p_party integer,
  p_table_ids uuid[], p_actor text
) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
  v_ends timestamptz := p_starts_at + p_location.seating_minutes * interval '1 minute';
begin
  if p_row.status not in ('pending_request', 'confirmed') then
    perform private.fail(409, 'not_allowed', 'This booking can no longer be moved.');
  end if;
  perform private.free_tables(p_row.id);
  update app.reservations set starts_at = p_starts_at, ends_at = v_ends, party_size = p_party,
    free_at = v_ends + p_location.turnover_minutes * interval '1 minute',
    change_until = p_starts_at - interval '24 hours',
    expires_at = case when status = 'pending_request' then least(now() + interval '24 hours', p_starts_at) end,
    version = version + 1
  where id = p_row.id returning * into v_row;
  if not private.take_tables(v_row, p_actor = 'staff', p_table_ids) then
    perform private.fail_no_table();
  end if;
  update app.guest_contacts set erase_after = v_row.ends_at + interval '30 days'
  where id = v_row.contact_id and erased_at is null;
  perform private.record_event(v_row, 'moved', p_row.status, p_actor);
  perform private.queue_booking(v_row, 'booking.changed');
  return v_row;
end;
$$;

create function private.set_booking_status(
  p_row app.reservations, p_status app.reservation_status, p_actor text, p_reason text
) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.reservations;
begin
  if (p_row.status, p_status) not in (('pending_request', 'confirmed'), ('pending_request', 'cancelled'),
    ('held', 'confirmed'), ('held', 'cancelled'), ('confirmed', 'seated'), ('confirmed', 'cancelled'),
    ('confirmed', 'no_show'), ('seated', 'completed')) then
    perform private.fail(409, 'not_allowed', 'This booking cannot change that way.');
  end if;
  if p_row.status in ('pending_request', 'held') and p_row.expires_at <= now() then
    perform private.fail(409, 'not_allowed', 'This request has expired. Make a new booking.');
  end if;
  if p_status = 'no_show' and p_row.starts_at > now() then
    perform private.fail(409, 'not_allowed', 'A guest can be a no-show only after the start time.');
  end if;
  if p_status = 'seated' and p_row.starts_at > now() + interval '2 hours' then
    perform private.fail(409, 'not_allowed', 'It is too early to seat this booking.');
  end if;
  update app.reservations set status = p_status, expires_at = null, version = version + 1
  where id = p_row.id returning * into v_row;
  if p_status in ('completed', 'cancelled', 'no_show') then
    perform private.free_tables(v_row.id);
  end if;
  perform private.record_event(v_row, 'status', p_row.status, p_actor, p_reason);
  if p_status in ('confirmed', 'cancelled') then
    perform private.queue_booking(v_row, 'booking.' || p_status);
  end if;
  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest functions

alter table private.guest_access_tokens drop constraint guest_access_tokens_resource_type_check;
alter table private.guest_access_tokens add constraint guest_access_tokens_resource_type_check
  check (resource_type in ('reservation', 'order', 'waitlist'));

create function private.takes_bookings(p_location_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_public_location(p_location_id) and exists (select 1 from app.dining_tables t
    where t.location_id = p_location_id and t.active and t.auto_book);
$$;
grant execute on function private.takes_bookings(uuid) to anon, authenticated;
grant select (confirm_manually) on app.locations to anon, authenticated;

create or replace view api.public_locations with (security_invoker = true) as
  select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale,
    l.intro, l.access_note, l.booking_window_days, l.min_notice_minutes, l.max_party,
    l.slot_minutes, l.seating_minutes,
    coalesce((select jsonb_agg(jsonb_build_object(
        'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
        order by p.day_of_week, p.start_minute)
      from app.service_periods p where p.location_id = l.id), '[]') as hours,
    l.id as location_id, l.confirm_manually, private.takes_bookings(l.id) as takes_bookings
  from app.locations l
  where l.published and l.archived_at is null and private.is_public_org(l.org_id);

create function api.find_times(p_location_id uuid, p_date date, p_guests integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.require_rate_slot('find_times', private.network_key(), 120, interval '10 minutes');
  perform private.require_bookable(p_location_id);
  select * into v_location from app.locations where id = p_location_id;
  return private.times_answer(v_location, p_date, p_guests, false, null);
end;
$$;

-- What the holder of a private link sees. It names no table and no member of staff.
create function private.guest_booking(p_row app.reservations) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference,
    'status', case when p_row.expires_at <= now() then 'expired' else p_row.status::text end,
    'version', p_row.version, 'guests', p_row.party_size, 'startsAt', p_row.starts_at,
    'endsAt', p_row.ends_at, 'timeZone', p_row.time_zone, 'changeUntil', p_row.change_until,
    'canChange', p_row.status in ('pending_request', 'confirmed') and now() < p_row.change_until
      and (p_row.expires_at is null or p_row.expires_at > now()),
    'expiresAt', p_row.expires_at, 'name', c.name, 'note', p_row.note,
    'locationId', l.id, 'city', l.city, 'restaurant', l.name, 'maxGuests', l.max_party,
    'windowDays', l.booking_window_days)
  from app.locations l, app.guest_contacts c where l.id = p_row.location_id and c.id = p_row.contact_id;
$$;

create function private.booking_link(p_row app.reservations) returns text
language sql volatile set search_path = '' as $$
  select private.issue_guest_token(p_row.org_id, p_row.location_id, 'reservation', p_row.id,
    p_row.ends_at + interval '1 day' - now());
$$;

-- A booking can be up to 180 days ahead for guests and a year ahead for staff.
create or replace function private.issue_guest_token(
  p_org_id uuid, p_location_id uuid, p_resource_type text, p_resource_id uuid, p_valid_for interval
) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_token text := translate(
    encode(extensions.gen_random_bytes(32), 'base64'), '+/=' || chr(10), '-_');
begin
  if p_valid_for <= interval '0' or extract(epoch from p_valid_for) > 370 * 86400 then
    raise invalid_parameter_value using message = 'token lifetime out of range';
  end if;
  update private.guest_access_tokens set revoked_at = now()
  where resource_type = p_resource_type and resource_id = p_resource_id and revoked_at is null;
  insert into private.guest_access_tokens
    (org_id, location_id, resource_type, resource_id, secret_hash, expires_at)
  values (p_org_id, p_location_id, p_resource_type, p_resource_id,
    private.keyed_hash(v_token), now() + p_valid_for);
  return v_token;
end;
$$;

create function api.create_booking(
  p_location_id uuid, p_starts_at timestamptz, p_guests integer, p_name text, p_email text,
  p_phone text, p_note text, p_agreed boolean, p_key uuid
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_note text := nullif(trim(p_note), '');
  v_location app.locations;
  v_row app.reservations;
  v_contact uuid;
  v_seen private.booking_keys;
  v_request bytea;
begin
  perform private.require_rate_slot('create_booking', private.network_key(), 20, interval '1 hour');
  perform private.require_bookable(p_location_id);
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  v_location := private.lock_bookings(p_location_id);
  -- The key belongs to one browser, so whoever repeats it also sent the first request.
  v_request := private.keyed_hash(jsonb_build_array(p_location_id, p_starts_at, p_guests, v_name,
    v_email, v_phone, v_note)::text);
  select * into v_seen from private.booking_keys where key_hash = private.keyed_hash(p_key::text);
  if found then
    if v_seen.request_hash <> v_request then
      perform private.fail(409, 'not_allowed', 'This booking was already sent. Reload the page to make another.');
    end if;
    select * into v_row from app.reservations where id = v_seen.reservation_id;
    return private.guest_booking(v_row) || jsonb_build_object('token', private.booking_link(v_row));
  end if;
  perform private.fail_fields(
    private.request_errors(v_location, (p_starts_at at time zone v_location.time_zone)::date, p_guests, false)
    || private.contact_errors(v_name, v_email, v_phone, true)
    || jsonb_strip_nulls(jsonb_build_object(
      'note', case when v_note is not null and not private.is_long_text(v_note, 1, 400)
        then 'Keep the note under 400 characters.' end,
      'agreed', case when p_agreed is not true then 'Confirm this to continue.' end)));
  perform private.require_start(v_location, p_starts_at, false);
  perform private.count_demo_write(v_location.org_id);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_location.org_id, v_name, v_email, v_phone, p_starts_at + interval '31 days')
  returning id into v_contact;
  v_row := private.insert_booking(v_location, v_contact, 'online', p_starts_at, p_guests, v_note, null, 'guest');
  insert into private.booking_keys (key_hash, request_hash, reservation_id)
  values (private.keyed_hash(p_key::text), v_request, v_row.id);
  return private.guest_booking(v_row) || jsonb_build_object('token', private.booking_link(v_row));
end;
$$;

-- The link may be opened more often than an invitation, because each step of a change uses it.
create or replace function private.redeem_guest_token(p_token text, p_resource_type text)
returns table (org_id uuid, location_id uuid, resource_id uuid)
language plpgsql volatile set search_path = '' as $$
begin
  if not private.take_rate_slot('guest_token', private.network_key(), 60, interval '10 minutes') then
    perform private.fail(429, 'rate_limited', 'Too many attempts. Please wait and try again.', '{}', 600);
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return;
  end if;
  return query
    update private.guest_access_tokens t set last_used_at = now()
    where t.secret_hash = private.keyed_hash(p_token)
      and t.resource_type = p_resource_type
      and t.revoked_at is null and t.expires_at > now()
    returning t.org_id, t.location_id, t.resource_id;
end;
$$;

-- A bad link returns nothing instead of failing, so the attempt stays counted.
create function api.open_booking(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations;
begin
  select r.* into v_row from private.redeem_guest_token(p_token, 'reservation') t
  join app.reservations r on r.id = t.resource_id;
  return case when v_row.id is not null then private.guest_booking(v_row) end;
end;
$$;

create function private.require_guest_booking(p_token text, p_version integer) returns app.reservations
language plpgsql volatile set search_path = '' as $$
declare
  v_id uuid;
  v_location uuid;
  v_row app.reservations;
begin
  select t.resource_id, t.location_id into v_id, v_location
  from private.redeem_guest_token(p_token, 'reservation') t;
  if v_id is null then
    perform private.fail(404, 'not_found', 'This link does not open a booking.');
  end if;
  perform private.lock_bookings(v_location);
  v_row := private.lock_booking(v_id, p_version);
  if v_row.status not in ('pending_request', 'confirmed') or v_row.expires_at <= now() then
    perform private.fail(409, 'not_allowed', 'This booking can no longer be changed.');
  end if;
  if now() >= v_row.change_until then
    perform private.fail(409, 'not_allowed',
      'Online changes stop 24 hours before the booking.');
  end if;
  return v_row;
end;
$$;

create function api.find_new_times(p_token text, p_date date, p_guests integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations;
  v_location app.locations;
begin
  select r.* into v_row from private.redeem_guest_token(p_token, 'reservation') t
  join app.reservations r on r.id = t.resource_id;
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This link does not open a booking.');
  end if;
  select * into v_location from app.locations where id = v_row.location_id;
  return private.times_answer(v_location, p_date, p_guests, false, v_row.id);
end;
$$;

create function api.move_booking(p_token text, p_version integer, p_starts_at timestamptz, p_guests integer)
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
  perform private.count_demo_write(v_row.org_id);
  perform private.expire_holds(v_row.location_id);
  v_row := private.move_booking(v_location, v_row, p_starts_at, p_guests, null, 'guest');
  -- The link lasts until the day after the new date.
  update private.guest_access_tokens set expires_at = v_row.ends_at + interval '1 day'
  where resource_type = 'reservation' and resource_id = v_row.id and revoked_at is null;
  return private.guest_booking(v_row);
end;
$$;

create function api.cancel_booking(p_token text, p_version integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.reservations := private.require_guest_booking(p_token, p_version);
begin
  perform private.count_demo_write(v_row.org_id);
  return private.guest_booking(private.set_booking_status(v_row, 'cancelled', 'guest', null));
end;
$$;

grant execute on function api.find_times(uuid, date, integer),
  api.create_booking(uuid, timestamptz, integer, text, text, text, text, boolean, uuid),
  api.open_booking(text), api.find_new_times(text, date, integer),
  api.move_booking(text, integer, timestamptz, integer), api.cancel_booking(text, integer)
  to anon, authenticated;

select cron.schedule('expire-holds', '* * * * *', 'select private.expire_all_holds()');
