-- Private links for guests without an account. Nothing here is callable from a browser yet: the
-- exchange is added with the first resource that uses it (bookings, Phase 6).

create table private.guest_access_tokens (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  location_id uuid not null,
  resource_type text not null check (resource_type in ('reservation', 'order')),
  resource_id uuid not null,
  -- Only the keyed hash is stored. A copy of this table opens nothing.
  secret_hash bytea not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict
);
create index guest_access_tokens_resource
  on private.guest_access_tokens (resource_type, resource_id) where revoked_at is null;
alter table private.guest_access_tokens enable row level security;

-- Returns the raw token once. Issuing a new link cancels earlier links to the same record.
create function private.issue_guest_token(
  p_org_id uuid, p_location_id uuid, p_resource_type text, p_resource_id uuid, p_valid_for interval
) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_token text := translate(
    encode(extensions.gen_random_bytes(32), 'base64'), '+/=' || chr(10), '-_');
begin
  if p_valid_for <= interval '0' or p_valid_for > interval '90 days' then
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

-- Returns no row for a wrong, expired, revoked or mismatched token, without saying which. It returns
-- instead of failing so that the attempt stays counted.
create function private.redeem_guest_token(p_token text, p_resource_type text)
returns table (org_id uuid, location_id uuid, resource_id uuid)
language plpgsql volatile set search_path = '' as $$
begin
  if not private.take_rate_slot('guest_token', private.network_key(), 20, interval '10 minutes') then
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
