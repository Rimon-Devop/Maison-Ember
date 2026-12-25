-- Waitlist, private event inquiries and messages, plus sample data for demos.

create table app.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  contact_id uuid not null,
  party_size smallint not null check (party_size between 1 and 60),
  local_date date not null,
  -- The start times the guest can accept.
  earliest timestamptz not null,
  latest timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'booked', 'closed')),
  offered_start timestamptz,
  offer_expires_at timestamptz,
  reservation_id uuid,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  check (earliest <= latest),
  check ((status = 'offered') = (offered_start is not null and offer_expires_at is not null)),
  check ((status = 'booked') = (reservation_id is not null)),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict,
  foreign key (location_id, reservation_id) references app.reservations (location_id, id) on delete restrict
);
create index waitlist_entries_day on app.waitlist_entries (location_id, local_date, created_at);

create table app.event_inquiries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  contact_id uuid not null,
  event_date date not null,
  party_size smallint not null check (party_size between 1 and 200),
  format text not null check (char_length(format) between 1 and 80),
  budget_minor integer check (budget_minor between 0 and 100000000),
  currency text not null,
  details text check (char_length(details) <= 1000),
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'quoted', 'accepted', 'declined', 'closed')),
  quote_minor integer check (quote_minor between 0 and 100000000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict,
  unique (location_id, id)
);
create index event_inquiries_location on app.event_inquiries (location_id, created_at desc);

create table app.event_inquiry_events (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  location_id uuid not null,
  inquiry_id uuid not null,
  stage text not null,
  note text check (char_length(note) <= 500),
  actor_user_id uuid,
  created_at timestamptz not null default now(),
  foreign key (location_id, inquiry_id) references app.event_inquiries (location_id, id) on delete restrict
);
create index event_inquiry_events_inquiry on app.event_inquiry_events (inquiry_id, id);
create trigger event_inquiry_events_protect before update or delete on app.event_inquiry_events
  for each row execute function private.protect_history();

create table app.guest_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  location_id uuid,
  contact_id uuid not null,
  message text not null check (char_length(message) between 1 and 1000),
  status text not null default 'new' check (status in ('new', 'answered', 'closed')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, contact_id) references app.guest_contacts (org_id, id) on delete restrict
);
create index guest_messages_org on app.guest_messages (org_id, created_at desc);

alter table app.waitlist_entries enable row level security;
alter table app.event_inquiries enable row level security;
alter table app.event_inquiry_events enable row level security;
alter table app.guest_messages enable row level security;

-- ---------------------------------------------------------------------------
-- Waitlist

create function private.guest_wait(p_row app.waitlist_entries) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('status', case when p_row.status in ('waiting', 'offered') and p_row.latest <= now()
      then 'closed' when p_row.status = 'offered' and p_row.offer_expires_at <= now() then 'waiting'
      else p_row.status end,
    'version', p_row.version, 'guests', p_row.party_size, 'date', p_row.local_date,
    'earliest', p_row.earliest, 'latest', p_row.latest, 'offeredStart', p_row.offered_start,
    'offerExpiresAt', p_row.offer_expires_at, 'timeZone', l.time_zone, 'city', l.city, 'restaurant', l.name)
  from app.locations l where l.id = p_row.location_id;
$$;

create function api.join_waitlist(
  p_location_id uuid, p_date date, p_guests integer, p_earliest timestamptz, p_latest timestamptz,
  p_name text, p_email text, p_phone text, p_agreed boolean
) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_location app.locations;
  v_contact uuid;
  v_row app.waitlist_entries;
begin
  perform private.require_rate_slot('join_waitlist', private.network_key(), 10, interval '1 hour');
  perform private.require_bookable(p_location_id);
  v_location := private.lock_bookings(p_location_id);
  perform private.fail_fields(private.request_errors(v_location, p_date, p_guests, false)
    || private.contact_errors(v_name, v_email, v_phone, true)
    || case when p_agreed is not true then '{"agreed": "Confirm this to continue."}'::jsonb else '{}' end);
  if p_earliest is null or p_latest is null or p_earliest > p_latest
    or not exists (select 1 from private.free_times(v_location, p_date, p_guests, false, null) f
      where f.starts_at = p_earliest)
    or not exists (select 1 from private.free_times(v_location, p_date, p_guests, false, null) f
      where f.starts_at = p_latest) then
    perform private.fail_fields('{"window": "Choose times from the list."}');
  end if;
  if exists (select 1 from private.free_times(v_location, p_date, p_guests, false, null) f
    where f.available and f.starts_at between p_earliest and p_latest) then
    perform private.fail(409, 'not_allowed', 'A table is free in that time. Book it instead of waiting.');
  end if;
  perform private.count_demo_write(v_location.org_id);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_location.org_id, v_name, v_email, v_phone, p_latest + interval '7 days') returning id into v_contact;
  insert into app.waitlist_entries (org_id, location_id, contact_id, party_size, local_date, earliest, latest)
  values (v_location.org_id, p_location_id, v_contact, p_guests, p_date, p_earliest, p_latest)
  returning * into v_row;
  perform private.queue(v_row.org_id, v_row.location_id, 'waitlist.joined', v_row.id, v_row.id::text);
  return private.guest_wait(v_row) || jsonb_build_object('token', private.issue_guest_token(v_row.org_id,
    v_row.location_id, 'waitlist', v_row.id, p_latest + interval '1 day' - now()));
end;
$$;

create function api.open_waitlist(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.waitlist_entries;
begin
  select w.* into v_row from private.redeem_guest_token(p_token, 'waitlist') t
  join app.waitlist_entries w on w.id = t.resource_id;
  return case when v_row.id is not null then private.guest_wait(v_row) end;
end;
$$;

create function private.lock_wait(p_id uuid, p_version integer) returns app.waitlist_entries
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.waitlist_entries;
begin
  select * into v_row from app.waitlist_entries where id = p_id for update;
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'This entry changed in the meantime. Load the latest version, then try again.');
  end if;
  return v_row;
end;
$$;

-- Accepting looks for a table again. The offer itself keeps nothing.
create function api.accept_offer(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_location app.locations;
  v_row app.waitlist_entries;
  v_booking app.reservations;
begin
  select w.id, l.id into v_id, v_location.id
  from private.redeem_guest_token(p_token, 'waitlist') t
  join app.waitlist_entries w on w.id = t.resource_id join app.locations l on l.id = w.location_id;
  if v_id is null then
    perform private.fail(404, 'not_found', 'This link does not open a waitlist entry.');
  end if;
  v_location := private.lock_bookings(v_location.id);
  select * into v_row from app.waitlist_entries where id = v_id for update;
  if v_row.status = 'booked' then
    select * into v_booking from app.reservations where id = v_row.reservation_id;
    return private.guest_booking(v_booking) || jsonb_build_object('token', private.booking_link(v_booking));
  end if;
  if v_row.status <> 'offered' or v_row.offer_expires_at <= now() or v_row.offered_start <= now() then
    perform private.fail(409, 'not_allowed', 'This offer has ended.');
  end if;
  perform private.require_start(v_location, v_row.offered_start, true);
  perform private.count_demo_write(v_row.org_id);
  v_booking := private.insert_booking(v_location, v_row.contact_id, 'waitlist', v_row.offered_start,
    v_row.party_size, null, null, 'guest');
  update app.guest_contacts set erase_after = v_booking.ends_at + interval '30 days' where id = v_row.contact_id;
  update app.waitlist_entries set status = 'booked', reservation_id = v_booking.id, offered_start = null,
    offer_expires_at = null, version = version + 1 where id = v_id;
  return private.guest_booking(v_booking) || jsonb_build_object('token', private.booking_link(v_booking));
end;
$$;

create function api.leave_waitlist(p_token text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.waitlist_entries;
begin
  select w.* into v_row from private.redeem_guest_token(p_token, 'waitlist') t
  join app.waitlist_entries w on w.id = t.resource_id for update of w;
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This link does not open a waitlist entry.');
  end if;
  if v_row.status in ('waiting', 'offered') then
    update app.waitlist_entries set status = 'closed', offered_start = null, offer_expires_at = null,
      version = version + 1 where id = v_row.id;
  end if;
end;
$$;

create function api.list_waitlist(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'reservations.write');
  return (select coalesce(jsonb_agg(private.guest_wait(w) || jsonb_build_object('id', w.id,
      'createdAt', w.created_at, 'offerEnded', w.status = 'offered' and w.offer_expires_at <= now(),
      'reservationId', w.reservation_id, 'contact', private.contact_view(w.contact_id, w.location_id))
      order by w.local_date, w.created_at), '[]')
    from (select * from app.waitlist_entries where location_id = p_location_id
      and latest > now() - interval '1 day' order by local_date, created_at limit 200) w);
end;
$$;

create function api.offer_table(p_entry_id uuid, p_version integer, p_starts_at timestamptz, p_minutes integer)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.waitlist_entries;
  v_location app.locations;
begin
  perform private.require_user();
  select w.* into v_row from app.waitlist_entries w
  where w.id = p_entry_id and w.location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This entry was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'reservations.write');
  v_location := private.lock_bookings(v_row.location_id);
  v_row := private.lock_wait(p_entry_id, p_version);
  if v_row.status not in ('waiting', 'offered') then
    perform private.fail(409, 'not_allowed', 'This guest is no longer waiting.');
  end if;
  if p_minutes is null or p_minutes not between 10 and 240 then
    perform private.fail_fields('{"minutes": "Enter 10 to 240 minutes."}');
  end if;
  if p_starts_at is null or p_starts_at < v_row.earliest or p_starts_at > v_row.latest or not exists (
    select 1 from private.free_times(v_location, v_row.local_date, v_row.party_size, true, null) f
    where f.starts_at = p_starts_at and f.available) then
    perform private.fail_fields('{"time": "No table is free then. Choose another time."}');
  end if;
  perform private.count_demo_write(v_row.org_id);
  update app.waitlist_entries set status = 'offered', offered_start = p_starts_at,
    offer_expires_at = least(now() + p_minutes * interval '1 minute', p_starts_at), version = version + 1
  where id = p_entry_id returning * into v_row;
  perform private.queue(v_row.org_id, v_row.location_id, 'waitlist.offered', v_row.id,
    v_row.id || ':' || v_row.version);
  perform private.audit(v_row.org_id, v_row.location_id, 'waitlist.offered', 'waitlist_entry', v_row.id);
end;
$$;

create function api.close_waitlist_entry(p_entry_id uuid, p_version integer) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.waitlist_entries;
begin
  perform private.require_user();
  select w.* into v_row from app.waitlist_entries w
  where w.id = p_entry_id and w.location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This entry was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'reservations.write');
  v_row := private.lock_wait(p_entry_id, p_version);
  if v_row.status not in ('waiting', 'offered') then
    perform private.fail(409, 'not_allowed', 'This guest is no longer waiting.');
  end if;
  perform private.count_demo_write(v_row.org_id);
  update app.waitlist_entries set status = 'closed', offered_start = null, offer_expires_at = null,
    version = version + 1 where id = p_entry_id;
  perform private.audit(v_row.org_id, v_row.location_id, 'waitlist.closed', 'waitlist_entry', v_row.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Private event inquiries. No stage books anything.

create function api.send_event_inquiry(
  p_location_id uuid, p_date date, p_guests integer, p_format text, p_budget_minor integer,
  p_details text, p_name text, p_email text, p_phone text, p_agreed boolean
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_details text := nullif(trim(p_details), '');
  v_location app.locations;
  v_contact uuid;
  v_id uuid;
begin
  perform private.require_rate_slot('send_inquiry', private.network_key(), 5, interval '1 hour');
  perform private.require_bookable(p_location_id);
  select * into v_location from app.locations where id = p_location_id;
  perform private.fail_fields(private.contact_errors(v_name, v_email, v_phone, true)
    || jsonb_strip_nulls(jsonb_build_object(
      'date', case when p_date is null or p_date <= (now() at time zone v_location.time_zone)::date
          or p_date > (now() at time zone v_location.time_zone)::date + 730
        then 'Choose a date from tomorrow to two years ahead.' end,
      'guests', case when p_guests is null or p_guests not between 1 and 200 then 'Enter 1 to 200 guests.' end,
      'format', case when not private.is_text(trim(p_format), 1, 80) then 'Choose the type of evening.' end,
      'budget', case when p_budget_minor not between 0 and 100000000 then 'Enter an amount, or leave it empty.' end,
      'details', case when v_details is not null and not private.is_long_text(v_details, 1, 1000)
        then 'Keep this under 1,000 characters.' end,
      'agreed', case when p_agreed is not true then 'Confirm this to continue.' end)));
  perform private.count_demo_write(v_location.org_id);
  insert into app.guest_contacts (org_id, name, email, phone, erase_after)
  values (v_location.org_id, v_name, v_email, v_phone, now() + interval '180 days') returning id into v_contact;
  insert into app.event_inquiries (org_id, location_id, contact_id, event_date, party_size, format,
    budget_minor, currency, details)
  values (v_location.org_id, p_location_id, v_contact, p_date, p_guests, trim(p_format), p_budget_minor,
    v_location.currency, v_details) returning id into v_id;
  perform private.queue(v_location.org_id, p_location_id, 'inquiry.received', v_id, v_id::text);
end;
$$;

create function api.list_inquiries(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'events.write');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'date', i.event_date,
      'guests', i.party_size, 'format', i.format, 'budget', i.budget_minor, 'quote', i.quote_minor,
      'currency', i.currency, 'details', i.details, 'stage', i.stage, 'version', i.version,
      'createdAt', i.created_at, 'contact', private.contact_view(i.contact_id, i.location_id),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.created_at,
          'stage', e.stage, 'note', e.note, 'actor', private.actor_name(e.org_id, 'staff', e.actor_user_id))
          order by e.id desc), '[]') from app.event_inquiry_events e where e.inquiry_id = i.id))
      order by i.created_at desc), '[]')
    from (select * from app.event_inquiries where location_id = p_location_id
      order by created_at desc limit 200) i);
end;
$$;

create function api.update_inquiry(
  p_inquiry_id uuid, p_version integer, p_stage text, p_quote_minor integer, p_note text
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_note text := nullif(trim(p_note), '');
  v_row app.event_inquiries;
begin
  perform private.require_user();
  select i.* into v_row from app.event_inquiries i
  where i.id = p_inquiry_id and i.location_id in (select location_id from private.my_branches()) for update;
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This inquiry was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'events.write');
  if v_row.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'Someone else changed this inquiry. Load the latest version, then try again.');
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'stage', case when coalesce(p_stage, '') not in
      ('new', 'contacted', 'quoted', 'accepted', 'declined', 'closed') then 'Choose a stage.' end,
    'quote', case when p_quote_minor not between 0 and 100000000
      or (p_stage in ('quoted', 'accepted') and p_quote_minor is null) then 'Enter the quoted amount.' end,
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 500)
      then 'Keep the note under 500 characters.' end)));
  if p_quote_minor is distinct from v_row.quote_minor
    or (p_stage <> v_row.stage and p_stage in ('quoted', 'accepted')) then
    perform private.require_branch(v_row.location_id, 'events.quote');
  end if;
  perform private.count_demo_write(v_row.org_id);
  update app.event_inquiries set stage = p_stage, quote_minor = p_quote_minor, version = version + 1
  where id = p_inquiry_id;
  insert into app.event_inquiry_events (org_id, location_id, inquiry_id, stage, note, actor_user_id)
  values (v_row.org_id, v_row.location_id, v_row.id, p_stage, v_note, auth.uid());
  perform private.audit(v_row.org_id, v_row.location_id, 'inquiry.updated', 'event_inquiry', v_row.id,
    jsonb_build_object('from', v_row.stage, 'to', p_stage));
end;
$$;

-- ---------------------------------------------------------------------------
-- Messages from the contact page

create function api.send_message(
  p_location_id uuid, p_name text, p_email text, p_message text, p_agreed boolean
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_message text := trim(p_message);
  v_org uuid;
  v_contact uuid;
  v_id uuid;
begin
  perform private.require_rate_slot('send_inquiry', private.network_key(), 5, interval '1 hour');
  if p_location_id is null then
    select id into v_org from app.organizations where kind = 'portfolio' and active;
  else
    perform private.require_bookable(p_location_id);
    select org_id into v_org from app.locations where id = p_location_id;
  end if;
  perform private.fail_fields(private.contact_errors(v_name, v_email, null, true)
    || jsonb_strip_nulls(jsonb_build_object(
      'message', case when not private.is_long_text(v_message, 1, 1000)
        then 'Write a message of up to 1,000 characters.' end,
      'agreed', case when p_agreed is not true then 'Confirm this to continue.' end)));
  perform private.count_demo_write(v_org);
  insert into app.guest_contacts (org_id, name, email, erase_after)
  values (v_org, v_name, v_email, now() + interval '90 days') returning id into v_contact;
  insert into app.guest_messages (org_id, location_id, contact_id, message)
  values (v_org, p_location_id, v_contact, v_message) returning id into v_id;
  perform private.queue(v_org, p_location_id, 'message.received', v_id, v_id::text);
end;
$$;

-- A restaurant sees its own messages and those sent to the whole group.
create function api.list_messages(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'events.write');
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'message', m.message, 'status', m.status,
      'version', m.version, 'createdAt', m.created_at, 'forGroup', m.location_id is null,
      'contact', private.contact_view(m.contact_id, p_location_id)) order by m.created_at desc), '[]')
    from (select * from app.guest_messages where org_id = v_org
      and (location_id = p_location_id or location_id is null) order by created_at desc limit 200) m);
end;
$$;

create function api.set_message_status(p_location_id uuid, p_message_id uuid, p_version integer, p_status text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'events.write');
  v_version integer;
begin
  if p_status is null or p_status not in ('new', 'answered', 'closed') then
    perform private.fail(400, 'invalid', 'Choose a status from the list.');
  end if;
  select version into v_version from app.guest_messages where id = p_message_id and org_id = v_org
    and (location_id = p_location_id or location_id is null) for update;
  if v_version is null then
    perform private.fail(404, 'not_found', 'This message was not found.');
  elsif v_version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'Someone else changed this message. Load the latest version, then try again.');
  end if;
  perform private.count_demo_write(v_org);
  update app.guest_messages set status = p_status, version = version + 1 where id = p_message_id;
  perform private.audit(v_org, p_location_id, 'message.updated', 'guest_message', p_message_id,
    jsonb_build_object('to', p_status));
end;
$$;

grant execute on function
  api.join_waitlist(uuid, date, integer, timestamptz, timestamptz, text, text, text, boolean),
  api.open_waitlist(text), api.accept_offer(text), api.leave_waitlist(text),
  api.send_event_inquiry(uuid, date, integer, text, integer, text, text, text, text, boolean),
  api.send_message(uuid, text, text, text, boolean)
  to anon, authenticated;
grant execute on function api.list_waitlist(uuid), api.offer_table(uuid, integer, timestamptz, integer),
  api.close_waitlist_entry(uuid, integer), api.list_inquiries(uuid),
  api.update_inquiry(uuid, integer, text, integer, text), api.list_messages(uuid),
  api.set_message_status(uuid, uuid, integer, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Retention: contact details go, counts and history stay

create function private.erase_old_contacts() returns void
language plpgsql volatile set search_path = '' as $$
begin
  with gone as (
    update app.guest_contacts set name = 'Erased', email = null, phone = null, erased_at = now()
    where erased_at is null and erase_after < now() returning id
  ), notes as (
    update app.reservations set note = null where contact_id in (select id from gone) and note is not null
  ), inquiries as (
    update app.event_inquiries set details = null where contact_id in (select id from gone)
  )
  update app.guest_messages set message = 'Erased' where contact_id in (select id from gone);
  delete from private.booking_keys where created_at < now() - interval '2 days';
  delete from private.guest_access_tokens where expires_at < now() - interval '30 days';
end;
$$;
select cron.schedule('erase-old-contacts', '37 3 * * *', 'select private.erase_old_contacts()');

-- ---------------------------------------------------------------------------
-- Demos: the public restaurants' tables, and invented bookings for the next open day

alter function private.fill_demo(uuid, uuid) rename to fill_demo_content;
alter function private.empty_demo(uuid) rename to empty_demo_content;

create function private.fill_demo_bookings(p_location app.locations) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_date date;
  v_guest record;
  v_contact uuid;
  v_row app.reservations;
  v_starts timestamptz[];
  v_start timestamptz;
begin
  -- The first of the next eight days that still has at least three start times.
  select d::date into v_date
  from generate_series((now() at time zone p_location.time_zone)::date::timestamp,
    (now() at time zone p_location.time_zone)::date + 8, interval '1 day') d
  where (select count(*) from private.free_times(p_location, d::date, 2, true, null)) >= 3
  order by d limit 1;
  if v_date is null then
    return;
  end if;
  v_starts := array(select starts_at from private.free_times(p_location, v_date, 2, true, null) order by 1);
  for v_guest in select * from (values
    (1, 'Sample A. Hart', 2, 0, null), (2, 'Sample B. Osei', 4, 0, 'One guest uses a wheelchair.'),
    (3, 'Sample C. Lund', 2, 1, null), (4, 'Sample D. Moreau', 6, 1, 'Birthday, no announcement please.'),
    (5, 'Sample E. Nair', 3, 2, null), (6, 'Sample F. Klein', 1, 2, null),
    (7, 'Sample G. Costa', 5, 3, null), (8, 'Sample H. Byrne', 2, 4, null),
    (9, 'Sample J. Vos', 4, 5, null), (10, 'Sample K. Adler', 2, 5, null)) as g (n, name, party, slot, note)
    order by n loop
    v_start := v_starts[1 + v_guest.slot % cardinality(v_starts)];
    begin
      insert into app.guest_contacts (org_id, name, email, phone, erase_after)
      values (p_location.org_id, v_guest.name, format('guest%s@example.invalid', v_guest.n), null,
        v_start + interval '31 days') returning id into v_contact;
      v_row := private.insert_booking(p_location, v_contact, 'staff', v_start, v_guest.party, v_guest.note,
        null, 'system');
    exception when sqlstate 'PGRST' then
      null; -- A small restaurant may have no table for every sample guest.
    end;
  end loop;

  insert into app.guest_contacts (org_id, name, email, erase_after)
  values (p_location.org_id, 'Sample L. Duarte', 'guest11@example.invalid', v_starts[1] + interval '8 days')
  returning id into v_contact;
  insert into app.waitlist_entries (org_id, location_id, contact_id, party_size, local_date, earliest, latest)
  values (p_location.org_id, p_location.id, v_contact, 2, v_date, v_starts[2], v_starts[cardinality(v_starts)]);

  insert into app.guest_contacts (org_id, name, email, erase_after)
  values (p_location.org_id, 'Sample M. Farrow', 'guest12@example.invalid', now() + interval '180 days')
  returning id into v_contact;
  insert into app.event_inquiries (org_id, location_id, contact_id, event_date, party_size, format, budget_minor,
    currency, details)
  values (p_location.org_id, p_location.id, v_contact, v_date + 30, 10, 'The Hearth Table', 90000,
    p_location.currency, 'A family dinner with two vegetarians.');

  insert into app.guest_contacts (org_id, name, email, erase_after)
  values (p_location.org_id, 'Sample N. Weiss', 'guest13@example.invalid', now() + interval '90 days')
  returning id into v_contact;
  insert into app.guest_messages (org_id, location_id, contact_id, message)
  values (p_location.org_id, p_location.id, v_contact, 'Is the counter by the hearth free for two at lunch?');
end;
$$;

create function private.copy_floor(p_from uuid, p_to app.locations) returns void
language plpgsql volatile set search_path = '' as $$
begin
  insert into app.dining_areas (org_id, location_id, name, position)
  select p_to.org_id, p_to.id, name, position from app.dining_areas where location_id = p_from;
  insert into app.dining_tables (org_id, location_id, area_id, code, min_guests, max_guests, shape, x, y,
    auto_book, active)
  select p_to.org_id, p_to.id, mine.id, t.code, t.min_guests, t.max_guests, t.shape, t.x, t.y, t.auto_book, t.active
  from app.dining_tables t join app.dining_areas a on a.id = t.area_id
  join app.dining_areas mine on mine.location_id = p_to.id and mine.name = a.name
  where t.location_id = p_from;
  with pairs as (
    select g.id as old_id, gen_random_uuid() as new_id, g.min_guests, g.max_guests
    from app.table_groups g where g.location_id = p_from
  ), made as (
    insert into app.table_groups (id, org_id, location_id, min_guests, max_guests)
    select new_id, p_to.org_id, p_to.id, min_guests, max_guests from pairs returning id
  )
  insert into app.table_group_members (location_id, group_id, table_id)
  select p_to.id, p.new_id, mine.id
  from made join pairs p on p.new_id = made.id
  join app.table_group_members m on m.group_id = p.old_id
  join app.dining_tables t on t.id = m.table_id
  join app.dining_tables mine on mine.location_id = p_to.id and mine.code = t.code;
end;
$$;

create function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_location app.locations;
begin
  perform private.fill_demo_content(p_org_id, p_user_id);
  for v_location in select * from app.locations where org_id = p_org_id loop
    perform private.copy_floor((select l.id from app.locations l join app.organizations o on o.id = l.org_id
      where o.kind = 'portfolio' and l.slug = v_location.slug), v_location);
    perform private.fill_demo_bookings(v_location);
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
  delete from app.reservation_events where org_id = p_org_id;
  delete from app.event_inquiry_events where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.outbox_events where org_id = p_org_id;
  delete from app.guest_messages where org_id = p_org_id;
  delete from app.event_inquiries where org_id = p_org_id;
  delete from app.waitlist_entries where org_id = p_org_id;
  delete from app.table_occupancy where org_id = p_org_id;
  delete from app.table_blocks where org_id = p_org_id;
  delete from app.closures where org_id = p_org_id;
  delete from app.reservations where org_id = p_org_id;
  delete from app.guest_contacts where org_id = p_org_id;
  delete from app.table_groups where org_id = p_org_id;
  delete from app.dining_tables where org_id = p_org_id;
  delete from app.dining_areas where org_id = p_org_id;
  perform private.empty_demo_content(p_org_id);
end;
$$;
