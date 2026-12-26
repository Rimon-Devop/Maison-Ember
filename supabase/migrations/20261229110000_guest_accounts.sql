-- Phase 7: what a guest with an account can see and do. Everything still works without an account.

alter table app.reservations add column customer_id uuid,
  add foreign key (org_id, customer_id) references app.customers (org_id, id) on delete set null (customer_id);
create index reservations_customer on app.reservations (org_id, customer_id) where customer_id is not null;
alter table app.orders add column customer_id uuid,
  add foreign key (org_id, customer_id) references app.customers (org_id, id) on delete set null (customer_id);
create index orders_customer on app.orders (org_id, customer_id) where customer_id is not null;

create table app.customer_preferences (
  customer_id uuid primary key references app.customers on delete cascade,
  location_id uuid references app.locations on delete set null,
  party_size smallint check (party_size between 1 and 20),
  note text check (char_length(note) <= 200),
  updated_at timestamptz not null default now()
);
create index customer_preferences_location on app.customer_preferences (location_id);
alter table app.customer_preferences enable row level security;
create trigger customer_preferences_touch before update on app.customer_preferences
  for each row execute function private.touch_updated_at();

create function private.my_customer(p_org_id uuid) returns uuid
language sql stable set search_path = '' as $$
  select c.id from app.customers c where c.org_id = p_org_id and c.user_id = private.session_user_id();
$$;

-- What a signed-in guest books or orders belongs to their account from the start.
create function private.attach_customer() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.customer_id := private.my_customer(new.org_id);
  return new;
end;
$$;
create trigger reservations_customer before insert on app.reservations
  for each row when (new.source in ('online', 'waitlist')) execute function private.attach_customer();
create trigger orders_customer before insert on app.orders
  for each row when (new.channel in ('online', 'table')) execute function private.attach_customer();

-- Tells the page of a private link whether the record is already in the reader's account.
alter function private.guest_booking(app.reservations) rename to booking_view;
create function private.guest_booking(p_row app.reservations) returns jsonb
language sql stable set search_path = '' as $$
  select private.booking_view(p_row)
    || jsonb_build_object('inAccount', coalesce(p_row.customer_id = private.my_customer(p_row.org_id), false));
$$;
alter function private.guest_order(app.orders) rename to order_view;
create function private.guest_order(p_row app.orders) returns jsonb
language sql stable set search_path = '' as $$
  select private.order_view(p_row)
    || jsonb_build_object('inAccount', coalesce(p_row.customer_id = private.my_customer(p_row.org_id), false));
$$;

-- Guest functions take the secret of a private link, or the ID of a record in the caller's account.
create or replace function private.redeem_guest_token(p_token text, p_resource_type text)
returns table (org_id uuid, location_id uuid, resource_id uuid)
language plpgsql volatile set search_path = '' as $$
begin
  if p_token ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return query
      select r.org_id, r.location_id, r.id from app.reservations r
      where p_resource_type = 'reservation' and r.id = p_token::uuid and r.customer_id = private.my_customer(r.org_id)
      union all
      select o.org_id, o.location_id, o.id from app.orders o
      where p_resource_type = 'order' and o.id = p_token::uuid and o.customer_id = private.my_customer(o.org_id);
    return;
  end if;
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

create function private.require_customer() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_customer uuid;
begin
  perform private.require_user();
  select private.my_customer(o.id) into v_customer from app.organizations o where o.kind = 'portfolio' and o.active;
  if v_customer is null then
    perform private.fail(403, 'forbidden', 'Open your guest account first.');
  end if;
  return v_customer;
end;
$$;

-- Holding the private link is the proof. An email address that looks the same is not.
create function api.claim_link(p_token text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
  v_type text;
  v_id uuid;
  v_owner uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    perform private.fail(404, 'not_found', 'This link does not open a booking or an order.');
  end if;
  foreach v_type in array array['reservation', 'order'] loop
    select t.resource_id into v_id from private.redeem_guest_token(p_token, v_type) t;
    exit when v_id is not null;
  end loop;
  if v_id is null then
    perform private.fail(404, 'not_found', 'This link does not open a booking or an order.');
  end if;
  if v_type = 'reservation' then
    update app.reservations set customer_id = v_customer
    where id = v_id and (customer_id is null or customer_id = v_customer)
      and org_id = (select c.org_id from app.customers c where c.id = v_customer) returning customer_id into v_owner;
  else
    update app.orders set customer_id = v_customer
    where id = v_id and (customer_id is null or customer_id = v_customer)
      and org_id = (select c.org_id from app.customers c where c.id = v_customer) returning customer_id into v_owner;
  end if;
  if v_owner is null then
    perform private.fail(409, 'not_allowed', 'This cannot be added to your account.');
  end if;
end;
$$;

create function api.my_visits() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
begin
  return jsonb_build_object(
    'bookings', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reference', r.reference,
        'status', case when r.expires_at <= now() then 'expired' else r.status::text end,
        'guests', r.party_size, 'startsAt', r.starts_at, 'endsAt', r.ends_at, 'timeZone', r.time_zone, 'city', l.city)
        order by r.starts_at desc), '[]')
      from (select * from app.reservations where customer_id = v_customer order by starts_at desc limit 50) r
      join app.locations l on l.id = r.location_id),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'reference', o.reference, 'status', o.status,
        'mode', o.mode, 'placedAt', o.created_at, 'pickupAt', o.pickup_at, 'timeZone', o.time_zone,
        'total', o.total_minor, 'currency', o.currency, 'city', l.city,
        'dishes', (select string_agg(i.quantity || ' ' || i.name, ', ' order by i.position)
          from app.order_items i where i.order_id = o.id)) order by o.created_at desc), '[]')
      from (select * from app.orders where customer_id = v_customer order by created_at desc limit 50) o
      join app.locations l on l.id = o.location_id));
end;
$$;

create function api.my_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
begin
  return (select jsonb_build_object('locationId', p.location_id, 'guests', p.party_size, 'note', p.note)
    from (select 1) one left join app.customer_preferences p on p.customer_id = v_customer);
end;
$$;

create function api.save_preferences(p_location_id uuid, p_guests integer, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_customer uuid := private.require_customer();
  v_note text := nullif(trim(p_note), '');
begin
  perform private.require_rate_slot('preferences', v_customer::text, 20, interval '10 minutes');
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'location', case when p_location_id is not null and not private.is_public_location(p_location_id)
      then 'Choose a restaurant from the list.' end,
    'guests', case when p_guests is not null and p_guests not between 1 and 20 then 'Enter 1 to 20 guests.' end,
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 200)
      then 'Keep the note under 200 characters.' end)));
  insert into app.customer_preferences (customer_id, location_id, party_size, note)
  values (v_customer, p_location_id, p_guests, v_note)
  on conflict (customer_id) do update set location_id = excluded.location_id,
    party_size = excluded.party_size, note = excluded.note;
end;
$$;

-- Deletes the sign-in, the preferences and the contact details of past visits. The bookings and orders
-- themselves stay, without a name, because the restaurant's figures depend on them.
create function api.delete_my_account() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_customers uuid[] := array(select id from app.customers where user_id = v_user);
  v_contacts uuid[];
begin
  if exists (select 1 from app.memberships where user_id = v_user and active)
    or exists (select 1 from app.demo_sessions where user_id = v_user) then
    perform private.fail(409, 'not_allowed', 'This is a staff sign-in. An owner has to end that access first.');
  end if;
  if exists (select 1 from app.reservations where customer_id = any (v_customers) and ends_at > now()
      and status in ('pending_request', 'held', 'confirmed', 'seated'))
    or exists (select 1 from app.orders where customer_id = any (v_customers)
      and status in ('placed', 'accepted', 'preparing', 'ready')) then
    perform private.fail(409, 'not_allowed',
      'You still have a booking or an order. Cancel it, or wait until it is over.');
  end if;
  v_contacts := array(select contact_id from app.reservations where customer_id = any (v_customers)
    union select contact_id from app.orders where customer_id = any (v_customers) and contact_id is not null);
  update app.guest_contacts set erase_after = now() - interval '1 second'
  where id = any (v_contacts) and erased_at is null;
  perform private.erase_old_contacts();
  delete from auth.users where id = v_user;
end;
$$;

grant execute on function api.claim_link(text), api.my_visits(), api.my_preferences(),
  api.save_preferences(uuid, integer, text), api.delete_my_account() to authenticated;
