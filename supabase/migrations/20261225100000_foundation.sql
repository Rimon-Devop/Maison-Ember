-- Schemas, error format, rate limits, audit log and tenancy tables.
-- Nothing in app or private is reachable over HTTP. Only the api schema is exposed.

create schema app;
create schema api;
create schema private;

revoke all on schema app, api, private from public;
revoke all on schema public from public, anon, authenticated;
grant usage on schema api to anon, authenticated;

-- New functions are closed to everyone until a migration grants them.
alter default privileges for role postgres revoke execute on functions from public;

-- ---------------------------------------------------------------------------
-- Errors and request context

create function private.request_header(p_name text) returns text
language sql stable set search_path = '' as $$
  select nullif(current_setting('request.headers', true), '')::json ->> p_name;
$$;

-- One ID per request. The caller may send its own so both sides can be matched in the logs.
create function private.correlation_id() returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  v_id text := nullif(current_setting('app.correlation_id', true), '');
begin
  if v_id is null then
    v_id := private.request_header('x-correlation-id');
    if v_id is null
      or v_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_id := gen_random_uuid()::text;
    end if;
    perform set_config('app.correlation_id', v_id, true);
  end if;
  return v_id::uuid;
end;
$$;

-- Stops the request with a stable code. Never include internal detail in p_message.
create function private.fail(
  p_status integer,
  p_code text,
  p_message text,
  p_field_errors jsonb default '{}',
  p_retry_after integer default null
) returns void
language plpgsql volatile set search_path = '' as $$
begin
  raise sqlstate 'PGRST' using
    message = jsonb_build_object(
      'code', p_code,
      'message', p_message,
      'details', jsonb_build_object(
        'correlationId', private.correlation_id(), 'fieldErrors', p_field_errors)::text,
      'hint', null)::text,
    detail = jsonb_build_object(
      'status', p_status,
      'headers', case when p_retry_after is null then '{}'::jsonb
        else jsonb_build_object('Retry-After', p_retry_after::text) end)::text;
end;
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Secrets created inside each database, so none is ever written to the repository

select vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'base64'), 'hash_pepper',
  'Keys the hashes of guest links and network addresses');

create function private.keyed_hash(p_value text) returns bytea
language sql stable security definer set search_path = '' as $$
  select extensions.hmac(p_value, s.decrypted_secret, 'sha256')
  from vault.decrypted_secrets s where s.name = 'hash_pepper';
$$;

-- ---------------------------------------------------------------------------
-- Rate limits: fixed windows held in the database, so restarts do not clear them

create table private.rate_limits (
  bucket text not null,
  key_hash bytea not null,
  window_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (bucket, key_hash, window_start)
);
alter table private.rate_limits enable row level security;

-- Returns false when the limit is used up. The refused attempt is counted too.
create function private.take_rate_slot(
  p_bucket text, p_key text, p_limit integer, p_window interval
) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  insert into private.rate_limits as r (bucket, key_hash, window_start, hits)
  values (p_bucket, private.keyed_hash(p_key),
    date_bin(p_window, now(), timestamptz '2026-01-01 00:00:00+00'), 1)
  on conflict (bucket, key_hash, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end;
$$;

create function private.require_rate_slot(
  p_bucket text, p_key text, p_limit integer, p_window interval
) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not private.take_rate_slot(p_bucket, p_key, p_limit, p_window) then
    perform private.fail(429, 'rate_limited', 'Too many attempts. Please wait and try again.',
      '{}', extract(epoch from p_window)::integer);
  end if;
end;
$$;

-- The hosted proxy overwrites cf-connecting-ip. Without it, use the address added by the last
-- proxy, because earlier entries in x-forwarded-for can be written by the caller. The date is part
-- of the hash, so a visitor cannot be followed from one day to the next.
create function private.network_key() returns text
language sql stable set search_path = '' as $$
  select current_date::text || '|' || coalesce(
    nullif(private.request_header('cf-connecting-ip'), ''),
    nullif(trim(split_part(private.request_header('x-forwarded-for'), ',', -1)), ''),
    'unknown');
$$;

-- ---------------------------------------------------------------------------
-- Tenancy

create type app.org_kind as enum ('portfolio', 'demo');
create type app.branch_role as enum (
  'owner', 'manager', 'host', 'server', 'cashier', 'kitchen', 'inventory', 'content');

create table app.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  kind app.org_kind not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- The public site shows exactly one organisation.
create unique index organizations_one_portfolio on app.organizations (kind) where kind = 'portfolio';

create table app.locations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  name text not null check (char_length(name) between 1 and 80),
  city text not null check (char_length(city) between 1 and 80),
  currency text not null check (currency in ('GBP', 'EUR')),
  time_zone text not null,
  locale text not null check (locale ~ '^[a-z]{2}-[A-Z]{2}$'),
  published boolean not null default false,
  archived_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, slug),
  -- Lets branch-owned rows prove that their branch belongs to the same organisation.
  unique (org_id, id)
);

create function private.check_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise check_violation using message = 'unknown time zone';
  end if;
  return new;
end;
$$;
create trigger locations_time_zone before insert or update of time_zone on app.locations
  for each row execute function private.check_time_zone();

create table app.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A staff record. user_id stays empty until a real person accepts an invitation (Phase 4), and for
-- the invented colleagues in a demo.
create table app.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  user_id uuid references auth.users on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  is_owner boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, user_id),
  unique (org_id, id)
);
create index memberships_user on app.memberships (user_id);

create table app.location_memberships (
  membership_id uuid not null,
  location_id uuid not null,
  org_id uuid not null,
  role app.branch_role not null check (role <> 'owner'),
  can_refund boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (membership_id, location_id),
  foreign key (org_id, membership_id) references app.memberships (org_id, id) on delete restrict,
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  check (role = 'cashier' or not can_refund)
);
create index location_memberships_location on app.location_memberships (org_id, location_id);

-- A guest account at one organisation. Bookings and orders will reference it.
create table app.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  unique (org_id, user_id),
  unique (org_id, id)
);
create index customers_user on app.customers (user_id);

create table app.demo_sessions (
  org_id uuid primary key references app.organizations on delete restrict,
  user_id uuid not null unique references auth.users on delete restrict,
  expires_at timestamptz not null,
  write_count integer not null default 0 check (write_count >= 0),
  write_limit integer not null default 200 check (write_limit > 0),
  created_at timestamptz not null default now()
);
create index demo_sessions_expiry on app.demo_sessions (expires_at);

create table app.audit_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references app.organizations on delete restrict,
  location_id uuid,
  actor_user_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  resource_type text not null,
  resource_id uuid,
  correlation_id uuid not null,
  summary jsonb not null default '{}' check (pg_column_size(summary) < 2048),
  occurred_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict
);
create index audit_events_scope on app.audit_events (org_id, location_id, id desc);

create function private.audit(
  p_org_id uuid, p_location_id uuid, p_action text, p_resource_type text,
  p_resource_id uuid, p_summary jsonb default '{}'
) returns void
language sql volatile set search_path = '' as $$
  insert into app.audit_events
    (org_id, location_id, actor_user_id, action, resource_type, resource_id, correlation_id, summary)
  values (p_org_id, p_location_id, auth.uid(), p_action, p_resource_type, p_resource_id,
    private.correlation_id(), p_summary);
$$;

-- The log is append-only, even for the table owner. Removing a whole expired demo is the exception.
create function private.protect_audit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('app.purging_demo', true) = old.org_id::text
    and exists (select 1 from app.organizations where id = old.org_id and kind = 'demo') then
    return old;
  end if;
  raise insufficient_privilege using message = 'audit events cannot be changed';
end;
$$;
create trigger audit_events_protect before update or delete on app.audit_events
  for each row execute function private.protect_audit();
create trigger audit_events_no_truncate before truncate on app.audit_events
  for each statement execute function private.protect_audit();

create trigger organizations_touch before update on app.organizations
  for each row execute function private.touch_updated_at();
create trigger locations_touch before update on app.locations
  for each row execute function private.touch_updated_at();
create trigger profiles_touch before update on app.profiles
  for each row execute function private.touch_updated_at();
create trigger memberships_touch before update on app.memberships
  for each row execute function private.touch_updated_at();
create trigger location_memberships_touch before update on app.location_memberships
  for each row execute function private.touch_updated_at();

-- Every account gets an empty profile. Sign-up metadata is written by the visitor, so it is ignored.
create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into app.profiles (user_id) values (new.id);
  return new;
end;
$$;
create trigger create_profile after insert on auth.users
  for each row execute function private.create_profile();
