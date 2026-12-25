-- Restaurant settings, opening hours, publishing and archiving.

create extension if not exists btree_gist with schema extensions;

alter table app.locations
  add column intro text not null default '' check (char_length(intro) <= 400),
  add column access_note text not null default '' check (char_length(access_note) <= 400),
  add column booking_window_days integer not null default 45
    check (booking_window_days between 1 and 180),
  add column min_notice_minutes integer not null default 120
    check (min_notice_minutes between 0 and 10080),
  add column max_party integer not null default 6 check (max_party between 1 and 20),
  add column slot_minutes integer not null default 30 check (slot_minutes in (15, 30, 60)),
  add column seating_minutes integer not null default 120 check (seating_minutes between 30 and 360),
  add column turnover_minutes integer not null default 15 check (turnover_minutes between 0 and 120),
  -- Set once. Currency and time zone are fixed from then on, because bookings and prices rely on them.
  add column first_published_at timestamptz,
  add constraint locations_archived_not_published check (archived_at is null or not published);

-- Local opening times in minutes after midnight. A service must end by midnight on the same day.
create table app.service_periods (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  day_of_week smallint not null check (day_of_week between 0 and 6), -- 0 is Sunday
  start_minute integer not null check (start_minute >= 0),
  end_minute integer not null check (end_minute <= 1440),
  created_at timestamptz not null default now(),
  check (start_minute < end_minute),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  exclude using gist (
    location_id with =, day_of_week with =, int4range(start_minute, end_minute) with &&)
);
alter table app.service_periods enable row level security;

create function private.is_public_location(p_location_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.locations l join app.organizations o on o.id = l.org_id
    where l.id = p_location_id and l.published and l.archived_at is null
      and o.kind = 'portfolio' and o.active);
$$;
grant execute on function private.is_public_location(uuid) to anon, authenticated;

create policy public_read on app.service_periods for select to anon, authenticated
  using (private.is_public_location(location_id));
create policy staff_read on app.service_periods for select to authenticated
  using (location_id in (select private.my_locations_with('branch.read')));

grant select (location_id, day_of_week, start_minute, end_minute)
  on app.service_periods to anon, authenticated;
grant select (id, intro, access_note, booking_window_days, min_notice_minutes, max_party,
  slot_minutes, seating_minutes) on app.locations to anon, authenticated;

create or replace view api.public_locations with (security_invoker = true) as
  select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale,
    l.intro, l.access_note, l.booking_window_days, l.min_notice_minutes, l.max_party,
    l.slot_minutes, l.seating_minutes,
    coalesce((select jsonb_agg(jsonb_build_object(
        'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
        order by p.day_of_week, p.start_minute)
      from app.service_periods p where p.location_id = l.id), '[]') as hours
  from app.locations l
  where l.published and l.archived_at is null and private.is_public_org(l.org_id);

-- ---------------------------------------------------------------------------
-- Second sign-in step

-- Staff of the public restaurant need a second step when they are an owner or manager, or when they
-- have set one up. Demo visitors have no password to protect and are not asked.
create function private.passed_second_step(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = p_user_id and s.aal = 'aal2');
$$;
create function private.has_second_step(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors f
    where f.user_id = p_user_id and f.status = 'verified');
$$;

create or replace function private.my_branches() returns table (
  org_id uuid, location_id uuid, membership_id uuid, role app.branch_role, can_refund boolean
)
language sql stable security definer set search_path = '' as $$
  with me as materialized (
    select u.id, private.passed_second_step(u.id) as passed, private.has_second_step(u.id) as enrolled
    from (select private.session_user_id() as id) u where u.id is not null
  )
  select m.org_id, l.id, m.id,
    case when m.is_owner then 'owner'::app.branch_role else lm.role end,
    coalesce(lm.can_refund, false)
  from me
  join app.memberships m on m.user_id = me.id and m.active
  join app.organizations o on o.id = m.org_id and o.active
  join app.locations l on l.org_id = m.org_id and l.archived_at is null
  left join app.location_memberships lm on lm.membership_id = m.id and lm.location_id = l.id
  where (m.is_owner or lm.role is not null)
    and case when o.kind = 'demo' then exists (
        select 1 from app.demo_sessions d where d.org_id = o.id and d.expires_at > now())
      else me.passed or not (me.enrolled or m.is_owner or lm.role = 'manager') end;
$$;

-- Tells the staff page what is missing: none, setup or verify.
create function api.my_second_step() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
begin
  if private.passed_second_step(v_user) then
    return 'none';
  elsif private.has_second_step(v_user) then
    return 'verify';
  elsif exists (
    select 1 from app.memberships m
    join app.organizations o on o.id = m.org_id and o.kind = 'portfolio' and o.active
    where m.user_id = v_user and m.active and (m.is_owner or exists (
      select 1 from app.location_memberships lm
      where lm.membership_id = m.id and lm.role = 'manager'))) then
    return 'setup';
  end if;
  return 'none';
end;
$$;

-- ---------------------------------------------------------------------------
-- Checks shared by the functions below

create function private.is_text(p_value text, p_min integer, p_max integer) returns boolean
language sql immutable set search_path = '' as $$
  select p_value is not null and char_length(p_value) between p_min and p_max
    and p_value !~ '[[:cntrl:]]';
$$;

create function private.fail_fields(p_errors jsonb) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_errors <> '{}' then
    perform private.fail(400, 'invalid', 'Check the highlighted fields.', p_errors);
  end if;
end;
$$;

create function private.identity_errors(
  p_name text, p_city text, p_currency text, p_time_zone text, p_locale text
) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', case when not private.is_text(p_name, 1, 80) then 'Enter a name of up to 80 characters.' end,
    'city', case when not private.is_text(p_city, 1, 80) then 'Enter a city of up to 80 characters.' end,
    'currency', case when coalesce(p_currency, '') not in ('GBP', 'EUR')
      then 'Choose pounds or euros.' end,
    'timeZone', case when p_time_zone is null or not exists (
      select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone)
      then 'Choose a time zone from the list.' end,
    'locale', case when coalesce(p_locale, '') !~ '^[a-z]{2}-[A-Z]{2}$'
      then 'Choose a format from the list.' end));
$$;

create function private.require_owned_org(p_org_id uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  perform private.require_user();
  if p_org_id is null or not exists (select 1 from private.my_owned_orgs() o where o = p_org_id) then
    perform private.fail(404, 'not_found', 'This restaurant group was not found.');
  end if;
end;
$$;

create function private.require_branch_owner(p_location_id uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  if not exists (select 1 from private.my_owned_orgs() o where o = v_org) then
    perform private.fail(403, 'forbidden', 'Only an owner can do this.');
  end if;
  return v_org;
end;
$$;

-- Locks the row and refuses an edit based on an older copy.
create function private.lock_location(p_location_id uuid, p_version integer) returns app.locations
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.locations;
begin
  select * into v_row from app.locations where id = p_location_id for update;
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'Someone else changed this restaurant. Load the latest version, then try again.');
  end if;
  return v_row;
end;
$$;

-- What is still missing before the public may see a restaurant.
create function private.publish_problems(p_location_id uuid) returns text[]
language sql stable set search_path = '' as $$
  select array_remove(array[
    case when l.intro = '' then 'intro' end,
    case when l.access_note = '' then 'accessNote' end,
    case when not exists (select 1 from app.service_periods p where p.location_id = l.id)
      then 'hours' end], null)
  from app.locations l where l.id = p_location_id;
$$;

-- ---------------------------------------------------------------------------
-- Reading

drop function api.my_access();
create function api.my_access() returns table (
  org_id uuid, location_id uuid, slug text, name text, city text, currency text, time_zone text,
  locale text, published boolean, role text, capabilities text[], is_demo boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  return query
    select l.org_id, l.id, l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.published,
      b.role::text,
      array(select c.capability from private.role_capabilities c where c.role = b.role
        union select 'refund.write' where b.can_refund order by 1),
      o.kind = 'demo'
    from private.my_branches() b
    join app.locations l on l.id = b.location_id
    join app.organizations o on o.id = b.org_id
    order by l.created_at, l.slug;
end;
$$;

create function api.get_location(p_location_id uuid) returns table (
  slug text, name text, city text, currency text, time_zone text, locale text, version integer,
  published boolean, identity_locked boolean, intro text, access_note text,
  booking_window_days integer, min_notice_minutes integer, max_party integer,
  slot_minutes integer, seating_minutes integer, turnover_minutes integer,
  hours jsonb, publish_problems text[]
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'branch.read');
  return query
    select l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.version,
      l.published, l.first_published_at is not null, l.intro, l.access_note,
      l.booking_window_days, l.min_notice_minutes, l.max_party,
      l.slot_minutes, l.seating_minutes, l.turnover_minutes,
      coalesce((select jsonb_agg(jsonb_build_object(
          'day', p.day_of_week, 'start', p.start_minute, 'end', p.end_minute)
          order by p.day_of_week, p.start_minute)
        from app.service_periods p where p.location_id = l.id), '[]'),
      private.publish_problems(l.id)
    from app.locations l where l.id = p_location_id;
end;
$$;

-- The owner's view of every restaurant, archived ones included.
create function api.list_locations(p_org_id uuid) returns table (
  location_id uuid, slug text, name text, city text, currency text, time_zone text,
  status text, version integer, staff_count integer, days_open integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owned_org(p_org_id);
  return query
    select l.id, l.slug, l.name, l.city, l.currency, l.time_zone,
      case when l.archived_at is not null then 'archived' when l.published then 'published'
        else 'draft' end,
      l.version,
      (select count(*)::integer from app.location_memberships lm
        join app.memberships m on m.id = lm.membership_id and m.active
        where lm.location_id = l.id),
      (select count(distinct p.day_of_week)::integer from app.service_periods p
        where p.location_id = l.id)
    from app.locations l where l.org_id = p_org_id
    order by l.archived_at is not null, l.created_at, l.slug;
end;
$$;

-- ---------------------------------------------------------------------------
-- Writing

create function api.create_location(
  p_org_id uuid, p_name text, p_city text, p_slug text, p_currency text, p_time_zone text,
  p_locale text
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_city text := trim(p_city);
  v_slug text := trim(p_slug);
  v_errors jsonb := private.identity_errors(v_name, v_city, p_currency, p_time_zone, p_locale);
  v_kind app.org_kind;
  v_id uuid;
begin
  perform private.require_owned_org(p_org_id);
  if v_slug is null or char_length(v_slug) > 60 or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    v_errors := v_errors || '{"slug": "Use small letters, numbers and single hyphens."}';
  end if;
  perform private.fail_fields(v_errors);
  -- The lock keeps the count below correct when two requests arrive together.
  select kind into v_kind from app.organizations where id = p_org_id for update;
  if (select count(*) from app.locations where org_id = p_org_id)
    >= (case v_kind when 'demo' then 8 else 30 end) then
    perform private.fail(409, 'limit_reached', 'No more restaurants can be added.');
  end if;
  if exists (select 1 from app.locations where org_id = p_org_id and slug = v_slug) then
    perform private.fail_fields('{"slug": "Another restaurant already uses this address."}');
  end if;
  perform private.count_demo_write(p_org_id);
  insert into app.locations (org_id, slug, name, city, currency, time_zone, locale)
  values (p_org_id, v_slug, v_name, v_city, p_currency, p_time_zone, p_locale)
  returning id into v_id;
  perform private.audit(p_org_id, v_id, 'location.created', 'location', v_id);
  return v_id;
end;
$$;

-- Name, city, currency and formats: owners only.
create function api.save_location_identity(
  p_location_id uuid, p_version integer, p_name text, p_city text, p_currency text,
  p_time_zone text, p_locale text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch_owner(p_location_id);
  v_name text := trim(p_name);
  v_city text := trim(p_city);
  v_old app.locations;
begin
  perform private.fail_fields(
    private.identity_errors(v_name, v_city, p_currency, p_time_zone, p_locale));
  v_old := private.lock_location(p_location_id, p_version);
  if v_old.first_published_at is not null then
    perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
      'currency', case when v_old.currency <> p_currency
        then 'The currency is fixed once a restaurant has been published.' end,
      'timeZone', case when v_old.time_zone <> p_time_zone
        then 'The time zone is fixed once a restaurant has been published.' end)));
  end if;
  perform private.count_demo_write(v_org);
  update app.locations set name = v_name, city = v_city, currency = p_currency,
    time_zone = p_time_zone, locale = p_locale, version = version + 1
  where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.identity_changed', 'location', p_location_id);
end;
$$;

-- Guest information and booking rules: owners and managers.
create function api.save_location_details(
  p_location_id uuid, p_version integer, p_intro text, p_access_note text,
  p_booking_window_days integer, p_min_notice_minutes integer, p_max_party integer
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_intro text := trim(p_intro);
  v_access text := trim(p_access_note);
  v_old app.locations;
begin
  v_old := private.lock_location(p_location_id, p_version);
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'intro', case when not private.is_text(v_intro, case when v_old.published then 1 else 0 end, 400)
      then 'Describe the restaurant in up to 400 characters.' end,
    'accessNote', case when not private.is_text(v_access, case when v_old.published then 1 else 0 end, 400)
      then 'Describe the access in up to 400 characters.' end,
    'bookingWindowDays', case when p_booking_window_days is null
      or p_booking_window_days not between 1 and 180 then 'Enter 1 to 180 days.' end,
    'minNoticeMinutes', case when p_min_notice_minutes is null
      or p_min_notice_minutes not between 0 and 10080 then 'Enter 0 to 168 hours.' end,
    'maxParty', case when p_max_party is null or p_max_party not between 1 and 20
      then 'Enter 1 to 20 guests.' end)));
  perform private.count_demo_write(v_org);
  update app.locations set intro = v_intro, access_note = v_access,
    booking_window_days = p_booking_window_days, min_notice_minutes = p_min_notice_minutes,
    max_party = p_max_party, version = version + 1
  where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.details_changed', 'location', p_location_id);
end;
$$;

-- Replaces the whole week at once. p_hours is [{"day": 0-6, "start": minutes, "end": minutes}].
create function api.save_service_hours(
  p_location_id uuid, p_version integer, p_slot_minutes integer, p_seating_minutes integer,
  p_turnover_minutes integer, p_hours jsonb
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_old app.locations;
  v_errors jsonb;
begin
  v_errors := jsonb_strip_nulls(jsonb_build_object(
    'slotMinutes', case when coalesce(p_slot_minutes, 0) not in (15, 30, 60)
      then 'Choose 15, 30 or 60 minutes.' end,
    'seatingMinutes', case when p_seating_minutes is null or p_seating_minutes not between 30 and 360
      then 'Enter 30 to 360 minutes.' end,
    'turnoverMinutes', case when p_turnover_minutes is null or p_turnover_minutes not between 0 and 120
      then 'Enter 0 to 120 minutes.' end));
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 21
    or exists (select 1 from jsonb_array_elements(p_hours) h
      where jsonb_typeof(h) <> 'object'
        or coalesce(h ->> 'day', '') !~ '^[0-6]$'
        or coalesce(h ->> 'start', '') !~ '^\d{1,4}$' or coalesce(h ->> 'end', '') !~ '^\d{1,4}$') then
    perform private.fail_fields(v_errors || '{"hours": "Check the opening times."}');
  end if;
  if exists (select 1 from jsonb_array_elements(p_hours) h
    where (h ->> 'end')::integer > 1440
      or (h ->> 'end')::integer - (h ->> 'start')::integer < greatest(coalesce(p_seating_minutes, 1), 1)) then
    v_errors := v_errors
      || '{"hours": "Each service must end by midnight and be long enough for one sitting."}';
  elsif exists (
    select 1 from jsonb_array_elements(p_hours) with ordinality a (h, i)
    join jsonb_array_elements(p_hours) with ordinality b (h, i) on a.i < b.i
      and a.h ->> 'day' = b.h ->> 'day'
      and (a.h ->> 'start')::integer < (b.h ->> 'end')::integer
      and (b.h ->> 'start')::integer < (a.h ->> 'end')::integer) then
    v_errors := v_errors || '{"hours": "Two services on the same day overlap."}';
  end if;
  v_old := private.lock_location(p_location_id, p_version);
  if v_old.published and jsonb_array_length(p_hours) = 0 then
    v_errors := v_errors || '{"hours": "A published restaurant needs at least one open day."}';
  end if;
  perform private.fail_fields(v_errors);
  perform private.count_demo_write(v_org);
  delete from app.service_periods where location_id = p_location_id;
  insert into app.service_periods (org_id, location_id, day_of_week, start_minute, end_minute)
  select v_org, p_location_id, (h ->> 'day')::smallint, (h ->> 'start')::integer, (h ->> 'end')::integer
  from jsonb_array_elements(p_hours) h;
  update app.locations set slot_minutes = p_slot_minutes, seating_minutes = p_seating_minutes,
    turnover_minutes = p_turnover_minutes, version = version + 1
  where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.hours_changed', 'location', p_location_id);
end;
$$;

-- draft <-> published, draft <-> archived. Later phases add their own reasons not to archive, such
-- as upcoming bookings.
create function api.set_location_status(p_location_id uuid, p_version integer, p_status text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid;
  v_row app.locations;
  v_from text;
begin
  perform private.require_user();
  -- An archived restaurant is hidden from require_branch, so ownership is checked directly.
  select l.org_id into v_org from app.locations l
  where l.id = p_location_id and l.org_id in (select private.my_owned_orgs());
  if v_org is null then
    v_org := private.require_branch_owner(p_location_id);
  end if;
  if p_status is null or p_status not in ('draft', 'published', 'archived') then
    perform private.fail_fields('{"status": "Choose a status from the list."}');
  end if;
  -- Archiving two restaurants at once must not remove the last one.
  perform 1 from app.organizations where id = v_org for update;
  v_row := private.lock_location(p_location_id, p_version);
  v_from := case when v_row.archived_at is not null then 'archived'
    when v_row.published then 'published' else 'draft' end;
  if v_from = p_status then
    return;
  end if;
  if v_from = 'archived' and p_status = 'published' then
    perform private.fail(409, 'not_allowed', 'Restore this restaurant before you publish it.');
  elsif p_status = 'archived' then
    if v_from = 'published' then
      perform private.fail(409, 'not_allowed', 'Take this restaurant off the public site first.');
    elsif not exists (select 1 from app.locations
      where org_id = v_org and id <> p_location_id and archived_at is null) then
      perform private.fail(409, 'not_allowed', 'The last restaurant cannot be archived.');
    end if;
  elsif p_status = 'published' and cardinality(private.publish_problems(p_location_id)) > 0 then
    perform private.fail(409, 'not_ready',
      'Add an introduction, access details and opening hours before you publish.');
  end if;
  perform private.count_demo_write(v_org);
  update app.locations set
    published = (p_status = 'published'),
    archived_at = case when p_status = 'archived' then now() end,
    first_published_at = case when p_status = 'published'
      then coalesce(first_published_at, now()) else first_published_at end,
    version = version + 1
  where id = p_location_id;
  perform private.audit(v_org, p_location_id, 'location.status_changed', 'location', p_location_id,
    jsonb_build_object('from', v_from, 'to', p_status));
end;
$$;

grant execute on function api.my_access(), api.my_second_step(), api.get_location(uuid),
  api.list_locations(uuid), api.create_location(uuid, text, text, text, text, text, text),
  api.save_location_identity(uuid, integer, text, text, text, text, text),
  api.save_location_details(uuid, integer, text, text, integer, integer, integer),
  api.save_service_hours(uuid, integer, integer, integer, integer, jsonb),
  api.set_location_status(uuid, integer, text) to authenticated;
