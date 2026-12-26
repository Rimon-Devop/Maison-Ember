-- Phase 11: messages to guests and the daily summary. A job reads the outbox every minute, checks that
-- each message is still true, writes the text and keeps it here. Nothing is ever sent.

-- Guests get messages in the language they use on the site. The site names it in a standard header.
create function private.request_language() returns text
language sql stable set search_path = '' as $$
  select case when lower(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'accept-language', ''))
    like 'nl%' then 'nl' else 'en' end;
$$;
alter table app.guest_contacts
  add column language text not null default 'en' check (language in ('en', 'nl'));
alter table app.guest_contacts alter column language set default private.request_language();

-- Only a private demo can switch this on, to show what happens when a mail service does not answer.
alter table app.locations add column messages_fail boolean not null default false;

alter table app.outbox_events
  drop constraint outbox_events_status_check,
  add constraint outbox_events_status_check check (status in ('queued', 'captured', 'skipped', 'failed')),
  add column planned_at timestamptz not null default now(),
  add column attempts smallint not null default 0,
  add column reason text check (char_length(reason) <= 200);
update app.outbox_events set planned_at = available_at;
create index outbox_events_location on app.outbox_events (location_id, id desc);

create table app.message_attempts (
  id bigint generated always as identity primary key,
  event_id bigint not null references app.outbox_events on delete cascade,
  outcome text not null check (outcome in ('captured', 'skipped', 'failed', 'retried')),
  -- Written by us. The technical error never reaches this table.
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);
create index message_attempts_event on app.message_attempts (event_id, id);

-- One text for each message, whatever happens. It holds no name, address or private link.
create table app.captured_messages (
  event_id bigint primary key references app.outbox_events on delete cascade,
  contact_id uuid references app.guest_contacts on delete set null,
  language text not null check (language in ('en', 'nl')),
  subject text not null check (char_length(subject) <= 200),
  body text not null check (char_length(body) <= 2000),
  created_at timestamptz not null default now()
);
create index captured_messages_contact on app.captured_messages (contact_id);

alter table app.message_attempts enable row level security;
alter table app.captured_messages enable row level security;

-- Steps that nobody is told about are left out, and so are orders taken at the table.
create or replace function private.queue(
  p_org_id uuid, p_location_id uuid, p_topic text, p_resource_id uuid, p_dedup text,
  p_available_at timestamptz default now()
) returns void
language sql volatile set search_path = '' as $$
  insert into app.outbox_events (org_id, location_id, topic, resource_id, dedup_key, available_at, planned_at)
  select p_org_id, p_location_id, p_topic, p_resource_id, p_topic || ':' || p_dedup, p_available_at, p_available_at
  where p_topic not in ('booking.held', 'booking.seated', 'booking.completed', 'booking.no_show',
      'order.preparing', 'order.served', 'order.collected', 'order.completed')
    and (p_topic not like 'order.%'
      or exists (select 1 from app.orders where id = p_resource_id and contact_id is not null))
  on conflict (dedup_key) do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Words. The Dutch text is a draft that no language reviewer has seen.

create function private.say_time(p_at timestamptz, p_zone text, p_language text) returns text
language sql stable set search_path = '' as $$
  select case p_language
    when 'nl' then (array['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'])
        [extract(isodow from l)::integer] || ' ' || extract(day from l) || ' '
      || (array['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september',
        'oktober', 'november', 'december'])[extract(month from l)::integer] || ' om ' || to_char(l, 'HH24:MI')
    else to_char(l, 'FMDay FMDD FMMonth') || ' at ' || to_char(l, 'HH24:MI') end
  from (select p_at at time zone p_zone as l) t;
$$;

create function private.say_money(p_minor bigint, p_currency text, p_language text) returns text
language sql immutable set search_path = '' as $$
  select case p_currency when 'GBP' then '£' else '€' end || case p_language
    when 'nl' then ' ' || (p_minor / 100) || ',' || lpad((p_minor % 100)::text, 2, '0')
    else (p_minor / 100) || '.' || lpad((p_minor % 100)::text, 2, '0') end;
$$;

-- Subject and body of one message. {when}, {guests} and the others are filled in by the caller.
create function private.message_text(p_topic text, p_language text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_language when 'nl' then case p_topic
    when 'booking.requested' then array['Uw aanvraag bij {place}',
      'We hebben uw aanvraag ontvangen: {guests}, {when}. Het restaurant bevestigt nog. Nummer {reference}.']
    when 'booking.confirmed' then array['Uw tafel bij {place} is bevestigd',
      'We verwachten u {when}, {guests}. Nummer {reference}. Wijzigen of annuleren kan tot 24 uur van tevoren met uw privélink.']
    when 'booking.changed' then array['Uw reservering bij {place} is gewijzigd',
      'Uw reservering is nu {when}, {guests}. Nummer {reference}.']
    when 'booking.reminder' then array['Morgen bij {place}',
      'We verwachten u {when}, {guests}. Nummer {reference}. Kunt u niet komen? Neem dan contact op met het restaurant.']
    when 'booking.cancelled' then array['Uw reservering bij {place} is geannuleerd',
      'Uw tafel van {when} is geannuleerd. Nummer {reference}.']
    when 'booking.expired' then array['Uw tafel bij {place} is niet meer vastgehouden',
      'Uw aanvraag voor {when} is niet op tijd bevestigd. Er staat geen tafel voor u klaar. Nummer {reference}.']
    when 'waitlist.joined' then array['U staat op de wachtlijst van {place}',
      'We laten het weten als er op {when} of later een tafel vrijkomt voor {guests}.']
    when 'waitlist.offered' then array['Er is een tafel vrij bij {place}',
      'Er is een tafel voor {guests}, {when}. Neem het aanbod aan vóór {until} met uw privélink. Daarna vervalt het.']
    when 'order.placed' then array['We hebben uw bestelling bij {place}',
      'Uw bestelling {reference} is ontvangen, {amount}. Het restaurant bevestigt nog.']
    when 'order.accepted' then array['Uw bestelling bij {place} is bevestigd',
      'De keuken maakt bestelling {reference}. {pickup}']
    when 'order.ready' then array['Uw bestelling bij {place} is klaar', 'Bestelling {reference} is klaar.']
    when 'order.rejected' then array['Uw bestelling bij {place} gaat niet door',
      'Het restaurant kan bestelling {reference} niet maken. Wat u betaalde, krijgt u terug.']
    when 'order.cancelled' then array['Uw bestelling bij {place} is geannuleerd',
      'Bestelling {reference} is geannuleerd. Wat u betaalde, krijgt u terug.']
    when 'payment.refunded' then array['{amount} terug van {place}',
      '{amount} is teruggegeven op de manier waarop u betaalde. Nummer {reference}.']
    when 'inquiry.received' then array['Uw aanvraag bij {place}',
      'We hebben uw aanvraag voor {guests} ontvangen. Een manager bekijkt wat mogelijk is. Dit is nog geen reservering.']
    when 'message.received' then array['We hebben uw bericht', 'Uw bericht aan {place} is ontvangen.'] end
  else case p_topic
    when 'booking.requested' then array['Your request at {place}',
      'We have your request: {guests}, {when}. The restaurant still has to confirm it. Reference {reference}.']
    when 'booking.confirmed' then array['Your table at {place} is confirmed',
      'We expect you on {when}, {guests}. Reference {reference}. You can change or cancel until 24 hours before, with your private link.']
    when 'booking.changed' then array['Your booking at {place} has changed',
      'Your booking is now {when}, {guests}. Reference {reference}.']
    when 'booking.reminder' then array['Tomorrow at {place}',
      'We expect you on {when}, {guests}. Reference {reference}. If you cannot come, please contact the restaurant.']
    when 'booking.cancelled' then array['Your booking at {place} is cancelled',
      'Your table on {when} is cancelled. Reference {reference}.']
    when 'booking.expired' then array['Your table at {place} is no longer held',
      'Your request for {when} was not confirmed in time. No table is kept for you. Reference {reference}.']
    when 'waitlist.joined' then array['You are on the waitlist at {place}',
      'We will tell you if a table for {guests} becomes free on {when} or later that day.']
    when 'waitlist.offered' then array['A table is free at {place}',
      'There is a table for {guests} on {when}. Accept it before {until} with your private link. After that the offer ends.']
    when 'order.placed' then array['We have your order at {place}',
      'We received order {reference}, {amount}. The restaurant still has to confirm it.']
    when 'order.accepted' then array['Your order at {place} is confirmed',
      'The kitchen is making order {reference}. {pickup}']
    when 'order.ready' then array['Your order at {place} is ready', 'Order {reference} is ready.']
    when 'order.rejected' then array['Your order at {place} cannot be made',
      'The restaurant cannot make order {reference}. Anything you paid is given back.']
    when 'order.cancelled' then array['Your order at {place} is cancelled',
      'Order {reference} is cancelled. Anything you paid is given back.']
    when 'payment.refunded' then array['{amount} back from {place}',
      '{amount} was given back the way you paid. Reference {reference}.']
    when 'inquiry.received' then array['Your inquiry at {place}',
      'We have your inquiry for {guests}. A manager reviews what is possible. This is not a booking yet.']
    when 'message.received' then array['We have your message', 'Your message to {place} has arrived.'] end end;
$$;

-- ---------------------------------------------------------------------------
-- The daily summary

create function private.summary_text(p_location app.locations, p_date date) returns text
language sql stable set search_path = '' as $$
  with day as (
    select p_date::timestamp at time zone p_location.time_zone as starts,
      (p_date + 1)::timestamp at time zone p_location.time_zone as ends,
      (p_date - 1)::timestamp at time zone p_location.time_zone as before
  )
  select format('Today: %s bookings for %s guests, and %s requests waiting for an answer.', b.bookings, b.guests, b.requests)
    || chr(10) || format('Yesterday: %s guests came, %s bookings were missed, %s orders were finished.', y.guests, y.missed, o.orders)
    || chr(10) || format('Stock at or below its warning level: %s ingredients.', s.low)
  from day, lateral (
    select count(*) filter (where status in ('confirmed', 'seated', 'completed')) as bookings,
      coalesce(sum(party_size) filter (where status in ('confirmed', 'seated', 'completed')), 0) as guests,
      count(*) filter (where status = 'pending_request') as requests
    from app.reservations where location_id = p_location.id and starts_at >= day.starts and starts_at < day.ends
  ) b, lateral (
    select coalesce(sum(party_size) filter (where status in ('seated', 'completed')), 0) as guests,
      count(*) filter (where status = 'no_show') as missed
    from app.reservations where location_id = p_location.id and starts_at >= day.before and starts_at < day.starts
  ) y, lateral (
    select count(*) as orders from app.orders where location_id = p_location.id and status = 'completed'
      and created_at >= day.before and created_at < day.starts
  ) o, lateral (
    select count(*) as low from app.ingredients where location_id = p_location.id and archived_at is null and balance <= threshold
  ) s;
$$;

-- One summary for each restaurant and date, at 08:00 on its own clock. Four hours of catching up is
-- enough for a paused server, and an older summary helps nobody.
create function private.plan_summaries(p_now timestamptz default now(), p_location_id uuid default null) returns void
language sql volatile set search_path = '' as $$
  select private.queue(l.org_id, l.id, 'summary.daily', l.id, l.id || ':' || d.today, d.due)
  from app.locations l, lateral (
    select (p_now at time zone l.time_zone)::date as today,
      ((p_now at time zone l.time_zone)::date + time '08:00') at time zone l.time_zone as due
  ) d
  where l.published and l.archived_at is null and (p_location_id is null or l.id = p_location_id)
    and p_now >= d.due and p_now < d.due + interval '4 hours';
$$;

-- ---------------------------------------------------------------------------
-- Handling one message

create type private.message as (skip text, contact_id uuid, language text, subject text, body text);

-- Reads what the message is about as it is now. A message that is no longer true says why in "skip".
create function private.compose(p_event app.outbox_events, p_now timestamptz) returns private.message
language plpgsql stable set search_path = '' as $$
declare
  v private.message;
  v_place app.locations;
  v_booking app.reservations;
  v_order app.orders;
  v_entry app.waitlist_entries;
  v_inquiry app.event_inquiries;
  v_payment app.payments;
  v_email text;
  v_at timestamptz;
  v_until timestamptz;
  v_guests integer;
  v_reference text;
  v_amount bigint;
  v_text text[];
begin
  if p_now > p_event.available_at + interval '24 hours' then
    v.skip := 'It is too late for this message.';
    return v;
  end if;
  select * into v_place from app.locations where id = p_event.location_id;
  if p_event.topic = 'summary.daily' then
    v.language := 'en';
    v.subject := format('%s, %s', v_place.city, to_char(p_event.planned_at at time zone v_place.time_zone, 'FMDay FMDD FMMonth YYYY'));
    v.body := private.summary_text(v_place, (p_event.planned_at at time zone v_place.time_zone)::date);
    return v;
  end if;

  if p_event.topic like 'booking.%' then
    select * into v_booking from app.reservations where id = p_event.resource_id;
  elsif p_event.topic like 'order.%' then
    select * into v_order from app.orders where id = p_event.resource_id;
  elsif p_event.topic = 'payment.refunded' then
    select * into v_payment from app.payments where id = p_event.resource_id;
    select * into v_booking from app.reservations where id = v_payment.reservation_id;
    select * into v_order from app.orders where id = v_payment.order_id;
    select amount_minor into v_amount from app.payment_events
    where key_hash = decode(split_part(p_event.dedup_key, ':', 3), 'hex');
  elsif p_event.topic like 'waitlist.%' then
    select * into v_entry from app.waitlist_entries where id = p_event.resource_id;
  elsif p_event.topic = 'inquiry.received' then
    select * into v_inquiry from app.event_inquiries where id = p_event.resource_id;
  elsif p_event.topic = 'message.received' then
    select contact_id into v.contact_id from app.guest_messages where id = p_event.resource_id;
  end if;
  v.contact_id := coalesce(v.contact_id, v_booking.contact_id, v_order.contact_id, v_entry.contact_id, v_inquiry.contact_id);
  v_at := coalesce(v_booking.starts_at, v_entry.offered_start, v_entry.earliest);
  v_guests := coalesce(v_booking.party_size, v_entry.party_size, v_inquiry.party_size);
  v_reference := coalesce(v_booking.reference, v_order.reference);
  v_amount := coalesce(v_amount, v_order.total_minor);
  v_until := v_entry.offer_expires_at;

  -- Only the newest message about a booking or an order is still true. The reminder has its own rule.
  if p_event.topic ~ '^(booking|order|waitlist)\.' and p_event.topic <> 'booking.reminder' and exists (
    select 1 from app.outbox_events e where e.resource_id = p_event.resource_id and e.id > p_event.id
      and e.topic ~ '^(booking|order|waitlist)\.' and e.topic <> 'booking.reminder') then
    v.skip := 'A newer message replaced it.';
  elsif p_event.topic = 'booking.reminder' and (v_booking.status <> 'confirmed'
      or v_booking.starts_at - interval '24 hours' <> p_event.planned_at
      or exists (select 1 from app.outbox_events e where e.resource_id = p_event.resource_id and e.id > p_event.id
        and e.topic = 'booking.reminder')) then
    v.skip := case v_booking.status when 'confirmed' then 'The booking was changed after this was planned.'
      else 'The booking is no longer confirmed.' end;
  elsif p_event.topic in ('booking.requested', 'booking.confirmed', 'booking.changed', 'booking.reminder')
      and v_booking.starts_at <= p_now then
    v.skip := 'The booking has already begun.';
  elsif p_event.topic = 'waitlist.offered' and (v_entry.status <> 'offered' or v_until <= p_now) then
    v.skip := 'The offer is no longer open.';
  end if;
  if v.skip is not null then
    return v;
  end if;

  select email, language into v_email, v.language from app.guest_contacts where id = v.contact_id;
  if v_email is null then
    v.skip := 'There is no email address for this guest.';
    return v;
  end if;
  v_text := private.message_text(p_event.topic, v.language);
  if v_text is null then
    raise exception 'no text for this topic';
  end if;
  for i in 1..2 loop
    v_text[i] := replace(v_text[i], '{place}', 'Maison Ember' || coalesce(' ' || v_place.city, ''));
    v_text[i] := replace(v_text[i], '{reference}', coalesce(v_reference, ''));
    v_text[i] := replace(v_text[i], '{when}', coalesce(private.say_time(v_at, v_place.time_zone, v.language), ''));
    v_text[i] := replace(v_text[i], '{until}', coalesce(private.say_time(v_until, v_place.time_zone, v.language), ''));
    v_text[i] := replace(v_text[i], '{amount}',
      coalesce(private.say_money(v_amount, v_place.currency, v.language), ''));
    v_text[i] := replace(v_text[i], '{guests}', coalesce(v_guests || case
      when v.language = 'nl' then case v_guests when 1 then ' gast' else ' gasten' end
      else case v_guests when 1 then ' guest' else ' guests' end end, ''));
    v_text[i] := trim(replace(v_text[i], '{pickup}', coalesce(case v.language
      when 'nl' then 'Ophalen: ' else 'Pickup: ' end
      || private.say_time(v_order.pickup_at, v_place.time_zone, v.language) || '.', '')));
  end loop;
  v.subject := v_text[1];
  v.body := v_text[2];
  return v;
end;
$$;

-- Stands in for a mail service. The same message can only be kept once.
create function private.keep_message(p_event app.outbox_events, p_message private.message) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if exists (select 1 from app.locations l join app.organizations o on o.id = l.org_id
    where l.id = p_event.location_id and l.messages_fail and o.kind = 'demo') then
    raise exception using errcode = 'MEM01', message = 'simulated failure';
  end if;
  insert into app.captured_messages (event_id, contact_id, language, subject, body)
  values (p_event.id, p_message.contact_id, p_message.language, p_message.subject, p_message.body)
  on conflict (event_id) do nothing;
end;
$$;

-- The caller holds the row. A failure is tried again after about 1, 5 and 25 minutes, then left for staff.
create function private.handle_message(p_event app.outbox_events, p_now timestamptz) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_message private.message;
  v_status text := 'captured';
  v_reason text;
  v_attempts integer := p_event.attempts + 1;
begin
  begin
    v_message := private.compose(p_event, p_now);
    if v_message.skip is null then
      perform private.keep_message(p_event, v_message);
    else
      v_status := 'skipped';
      v_reason := v_message.skip;
    end if;
  exception when others then
    v_status := 'failed';
    v_reason := case sqlstate when 'MEM01' then 'The simulated mail service did not answer.'
      else 'The message could not be written.' end;
  end;
  insert into app.message_attempts (event_id, outcome, reason) values (p_event.id, v_status, v_reason);
  update app.outbox_events set attempts = v_attempts, reason = v_reason,
    status = case when v_status = 'failed' and v_attempts < 4 then 'queued' else v_status end,
    available_at = case when v_status = 'failed' and v_attempts < 4
      then p_now + interval '1 minute' * power(5, v_attempts - 1) * (0.8 + random() * 0.4) else available_at end
  where id = p_event.id;
end;
$$;

-- Several runs at once each take different messages, and a message is never handled twice.
create function private.run_messages(p_now timestamptz default now(), p_location_id uuid default null) returns integer
language plpgsql volatile set search_path = '' as $$
declare
  v_event app.outbox_events;
  v_count integer := 0;
begin
  for v_event in select * from app.outbox_events where status = 'queued' and available_at <= p_now
      and (p_location_id is null or location_id = p_location_id)
    order by available_at, id limit 200 for update skip locked loop
    perform private.handle_message(v_event, p_now);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function private.purge_old_messages() returns void
language sql volatile set search_path = '' as $$
  delete from app.outbox_events where status <> 'queued' and created_at < now() - interval '90 days';
$$;

select cron.schedule('plan-summaries', '*/5 * * * *', 'select private.plan_summaries()');
select cron.schedule('run-messages', '* * * * *', 'select private.run_messages()');
select cron.schedule('purge-old-messages', '47 3 * * *', 'select private.purge_old_messages()');

-- ---------------------------------------------------------------------------
-- For staff

-- Messages of the last 90 days, newest first, with part of the address only. Messages to the whole group
-- are in the list of every restaurant.
create function api.get_notifications(p_location_id uuid, p_status text default null, p_before bigint default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'guest_contact.read');
begin
  return jsonb_build_object(
    'demo', (select kind = 'demo' from app.organizations where id = v_org),
    'failing', (select messages_fail from app.locations where id = p_location_id),
    'counts', (select jsonb_build_object('queued', count(*) filter (where status = 'queued'),
        'captured', count(*) filter (where status = 'captured'), 'skipped', count(*) filter (where status = 'skipped'),
        'failed', count(*) filter (where status = 'failed'))
      from app.outbox_events where org_id = v_org and (location_id = p_location_id or location_id is null)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'topic', e.topic, 'status', e.status,
        'plannedAt', e.planned_at, 'nextAt', case when e.status = 'queued' then e.available_at end,
        'reason', e.reason, 'language', m.language, 'subject', m.subject, 'body', m.body,
        'to', case when e.topic = 'summary.daily' then 'Managers'
          else left(c.email, 1) || '***@' || split_part(c.email, '@', 2) end,
        'log', (select coalesce(jsonb_agg(jsonb_build_object('at', a.created_at, 'outcome', a.outcome,
            'reason', a.reason) order by a.id), '[]') from app.message_attempts a where a.event_id = e.id)
      ) order by e.id desc), '[]')
      from (select * from app.outbox_events where org_id = v_org and (location_id = p_location_id or location_id is null)
          and (p_status is null or status = p_status) and (p_before is null or id < p_before)
        order by id desc limit 50) e
      left join app.captured_messages m on m.event_id = e.id
      left join app.guest_contacts c on c.id = m.contact_id));
end;
$$;

-- Tries a failed message again. It is checked again first, so an outdated one is skipped.
create function api.retry_notification(p_location_id uuid, p_message_id bigint) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
  v_event app.outbox_events;
begin
  select * into v_event from app.outbox_events where id = p_message_id and org_id = v_org
    and (location_id = p_location_id or location_id is null) for update;
  if v_event.id is null then
    perform private.fail(404, 'not_found', 'This message was not found.');
  elsif v_event.status <> 'failed' then
    perform private.fail(409, 'not_allowed', 'Only a failed message can be tried again. Reload the page.');
  end if;
  perform private.count_demo_write(v_org);
  insert into app.message_attempts (event_id, outcome) values (v_event.id, 'retried');
  update app.outbox_events set status = 'queued', attempts = 0, reason = null, available_at = now()
  where id = v_event.id returning * into v_event;
  perform private.handle_message(v_event, now());
  perform private.audit(v_org, p_location_id, 'message.retried', 'outbox_event', v_event.resource_id,
    jsonb_build_object('topic', v_event.topic));
  return (select status from app.outbox_events where id = v_event.id);
end;
$$;

create function api.set_notifications_failing(p_location_id uuid, p_failing boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'branch.write');
begin
  if not exists (select 1 from app.organizations where id = v_org and kind = 'demo') then
    perform private.fail(409, 'not_allowed', 'This test exists only in a private demo.');
  end if;
  perform private.count_demo_write(v_org);
  update app.locations set messages_fail = coalesce(p_failing, false) where id = p_location_id;
end;
$$;

-- The booking page shows what happened to its messages.
create or replace function api.get_reservation(p_reservation_id uuid) returns jsonb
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
        'dueAt', o.available_at, 'status', o.status) order by o.id), '[]')
      from app.outbox_events o where o.resource_id = v_row.id));
end;
$$;

grant execute on function api.get_notifications(uuid, text, bigint), api.retry_notification(uuid, bigint),
  api.set_notifications_failing(uuid, boolean) to authenticated;
