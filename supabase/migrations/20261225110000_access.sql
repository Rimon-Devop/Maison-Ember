-- Who may do what. Authority comes from a live session plus membership rows, never from the token's
-- metadata or from anything the browser sends.

-- ---------------------------------------------------------------------------
-- Permission matrix from ADR-003

create table private.role_capabilities (
  role app.branch_role not null,
  capability text not null check (capability ~ '^[a-z_]+\.[a-z_]+$'),
  primary key (role, capability)
);
alter table private.role_capabilities enable row level security;

insert into private.role_capabilities (role, capability)
select r::app.branch_role, c.capability
from (values
  ('branch.read', '{owner,manager,host,server,cashier,kitchen,inventory,content}'),
  ('branch.write', '{owner,manager}'),
  ('staff.manage', '{owner,manager}'),
  ('reservations.write', '{owner,manager,host}'),
  ('floor.read', '{owner,manager,host,server}'),
  ('guest_contact.read', '{owner,manager}'),
  ('guest_contact.read_minimal', '{owner,manager,host}'),
  ('events.write', '{owner,manager,host}'),
  ('events.quote', '{owner,manager}'),
  ('content.read', '{owner,manager,host,server,cashier,kitchen,inventory,content}'),
  ('content.write', '{owner,manager,content}'),
  ('orders.write', '{owner,manager,server,cashier}'),
  ('kitchen.read', '{owner,manager,server,kitchen}'),
  ('kitchen.write', '{owner,manager,kitchen}'),
  ('tender.write', '{owner,manager,cashier}'),
  -- A cashier can refund only with the separate can_refund grant.
  ('refund.write', '{owner,manager}'),
  ('stock.write', '{owner,manager,inventory}'),
  ('stock_reports.read', '{owner,manager,inventory}'),
  ('vouchers.write', '{owner,manager}'),
  ('vouchers.redeem', '{owner,manager,cashier}'),
  ('reports.read', '{owner,manager}'),
  ('audit.read', '{owner,manager}')
) as c (capability, roles)
cross join lateral unnest(c.roles::text[]) as r;

-- ---------------------------------------------------------------------------
-- Identity and scope

-- A signed token stays valid until it expires. Checking the session as well makes sign-out, a
-- password change and a ban take effect on the next request. The API gateway checks the signature
-- and expiry but not the audience, so that is checked here.
create function private.session_user_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id
  from auth.sessions s join auth.users u on u.id = s.user_id
  where s.id = (auth.jwt() ->> 'session_id')::uuid
    and s.user_id = auth.uid()
    and auth.jwt() ->> 'aud' = 'authenticated'
    and (s.not_after is null or s.not_after > now())
    and (u.banned_until is null or u.banned_until <= now());
$$;

-- Every branch the caller works at, with one role per branch. An expired demo returns nothing.
create function private.my_branches() returns table (
  org_id uuid, location_id uuid, membership_id uuid, role app.branch_role, can_refund boolean
)
language sql stable security definer set search_path = '' as $$
  select m.org_id, l.id, m.id,
    case when m.is_owner then 'owner'::app.branch_role else lm.role end,
    coalesce(lm.can_refund, false)
  from app.memberships m
  join app.organizations o on o.id = m.org_id and o.active
  join app.locations l on l.org_id = m.org_id and l.archived_at is null
  left join app.location_memberships lm on lm.membership_id = m.id and lm.location_id = l.id
  where m.user_id = (select private.session_user_id())
    and m.active
    and (m.is_owner or lm.role is not null)
    and (o.kind <> 'demo' or exists (
      select 1 from app.demo_sessions d where d.org_id = o.id and d.expires_at > now()));
$$;

create function private.my_locations_with(p_capability text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select b.location_id from private.my_branches() b
  where exists (select 1 from private.role_capabilities c
      where c.role = b.role and c.capability = p_capability)
    or (p_capability = 'refund.write' and b.can_refund);
$$;

create function private.my_owned_orgs() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct org_id from private.my_branches() where role = 'owner';
$$;

create function private.is_public_org(p_org_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.organizations
    where id = p_org_id and kind = 'portfolio' and active);
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_user uuid := private.session_user_id();
begin
  if v_user is null then
    perform private.fail(401, 'sign_in_required', 'Please sign in again.');
  end if;
  return v_user;
end;
$$;

-- A branch the caller cannot see answers exactly like one that does not exist.
create function private.require_branch(p_location_id uuid, p_capability text) returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_org uuid;
begin
  perform private.require_user();
  select org_id into v_org from private.my_branches() where location_id = p_location_id;
  if v_org is null then
    perform private.fail(404, 'not_found', 'This restaurant was not found.');
  end if;
  if not exists (select 1 from private.my_locations_with(p_capability) l where l = p_location_id) then
    perform private.fail(403, 'forbidden', 'Your role does not allow this.');
  end if;
  return v_org;
end;
$$;

-- Each demo may change data a limited number of times.
create function private.count_demo_write(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    update app.demo_sessions set write_count = write_count + 1
    where org_id = p_org_id and write_count < write_limit and expires_at > now();
    if not found then
      perform private.fail(429, 'demo_limit', 'This demo has used all its changes. Start a new one later.');
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security: on for every table. There are no insert, update or delete policies, because
-- all writes go through the functions below.

alter table app.organizations enable row level security;
alter table app.locations enable row level security;
alter table app.profiles enable row level security;
alter table app.memberships enable row level security;
alter table app.location_memberships enable row level security;
alter table app.customers enable row level security;
alter table app.demo_sessions enable row level security;
alter table app.audit_events enable row level security;

create policy staff_read on app.organizations for select to authenticated
  using (id in (select b.org_id from private.my_branches() b));
create policy public_read on app.locations for select to anon, authenticated
  using (published and archived_at is null and private.is_public_org(org_id));
create policy staff_read on app.locations for select to authenticated
  using (id in (select private.my_locations_with('branch.read')));
create policy own_read on app.profiles for select to authenticated
  using (user_id = (select private.session_user_id()));
create policy own_read on app.memberships for select to authenticated
  using (user_id = (select private.session_user_id()));
create policy own_read on app.location_memberships for select to authenticated
  using ((membership_id, location_id) in (
    select b.membership_id, b.location_id from private.my_branches() b));
create policy own_read on app.customers for select to authenticated
  using (user_id = (select private.session_user_id()));
create policy own_read on app.demo_sessions for select to authenticated
  using (user_id = (select private.session_user_id()));
create policy scoped_read on app.audit_events for select to authenticated
  using (location_id in (select private.my_locations_with('audit.read'))
    or (location_id is null and org_id in (select private.my_owned_orgs())));

-- Policies run these as the caller. The private schema itself stays closed to browser roles.
grant execute on function private.is_public_org(uuid) to anon, authenticated;
grant execute on function private.session_user_id(), private.my_branches(),
  private.my_locations_with(text), private.my_owned_orgs() to authenticated;

-- ---------------------------------------------------------------------------
-- Read API: views run with the caller's rights, so the policies above apply

create view api.public_locations with (security_invoker = true) as
  select slug, name, city, currency, time_zone, locale
  from app.locations
  where published and archived_at is null and private.is_public_org(org_id);

create view api.my_profile with (security_invoker = true) as
  select user_id, display_name, created_at from app.profiles;

create view api.audit_events with (security_invoker = true) as
  select id, location_id, actor_user_id, action, resource_type, resource_id, correlation_id,
    summary, occurred_at
  from app.audit_events;

grant usage on schema app to anon, authenticated;
grant select (org_id, slug, name, city, currency, time_zone, locale, published, archived_at)
  on app.locations to anon, authenticated;
grant select (user_id, display_name, created_at) on app.profiles to authenticated;
grant select (id, org_id, location_id, actor_user_id, action, resource_type, resource_id,
  correlation_id, summary, occurred_at) on app.audit_events to authenticated;
grant select on api.public_locations to anon, authenticated;
grant select on api.my_profile, api.audit_events to authenticated;

-- ---------------------------------------------------------------------------
-- Functions the browser may call. Each one checks the caller before doing anything.

create function api.my_access() returns table (
  location_id uuid, slug text, name text, city text, currency text, time_zone text,
  role text, capabilities text[], is_demo boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  return query
    select l.id, l.slug, l.name, l.city, l.currency, l.time_zone, b.role::text,
      array(select c.capability from private.role_capabilities c where c.role = b.role
        union select 'refund.write' where b.can_refund order by 1),
      o.kind = 'demo'
    from private.my_branches() b
    join app.locations l on l.id = b.location_id
    join app.organizations o on o.id = b.org_id
    order by l.created_at, l.slug;
end;
$$;

create function api.update_my_profile(p_display_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_name text := trim(p_display_name);
begin
  if v_name is null or char_length(v_name) not between 1 and 80 or v_name ~ '[[:cntrl:]]' then
    perform private.fail(400, 'invalid', 'Check the highlighted field.',
      '{"displayName": "Enter a name of up to 80 characters."}');
  end if;
  perform private.require_rate_slot('profile', v_user::text, 20, interval '10 minutes');
  update app.profiles set display_name = v_name where user_id = v_user;
end;
$$;

-- Opens the caller's guest account at the public restaurant. Safe to call again.
create function api.open_guest_account() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_org uuid;
  v_since timestamptz;
begin
  if not exists (select 1 from auth.users
    where id = v_user and not is_anonymous and email_confirmed_at is not null) then
    perform private.fail(403, 'confirmed_email_required', 'Confirm your email address first.');
  end if;
  select id into v_org from app.organizations where kind = 'portfolio' and active;
  if v_org is null then
    perform private.fail(503, 'unavailable', 'Guest accounts are not available right now.');
  end if;
  insert into app.customers (org_id, user_id) values (v_org, v_user)
  on conflict (org_id, user_id) do nothing;
  select created_at into v_since from app.customers where org_id = v_org and user_id = v_user;
  return v_since;
end;
$$;

-- Managers may change only non-manager roles at their own branch, and nobody may change themselves.
create function private.may_edit_staff(
  p_actor app.branch_role, p_actor_membership uuid, p_target_membership uuid,
  p_target_is_owner boolean, p_target_role app.branch_role
) returns boolean
language sql immutable set search_path = '' as $$
  select p_actor_membership <> p_target_membership and not p_target_is_owner and (
    p_actor = 'owner' or (p_actor = 'manager' and p_target_role is not null
      and p_target_role <> 'manager'));
$$;

create function api.list_staff(p_location_id uuid) returns table (
  membership_id uuid, display_name text, role text, can_refund boolean, is_you boolean,
  can_edit boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'staff.manage');
  v_me record;
begin
  select b.role, b.membership_id into v_me
  from private.my_branches() b where b.location_id = p_location_id;
  return query
    select m.id, m.display_name,
      case when m.is_owner then 'owner' else lm.role::text end,
      coalesce(lm.can_refund, false),
      m.id = v_me.membership_id,
      private.may_edit_staff(v_me.role, v_me.membership_id, m.id, m.is_owner, lm.role)
    from app.memberships m
    left join app.location_memberships lm
      on lm.membership_id = m.id and lm.location_id = p_location_id
    where m.org_id = v_org and m.active and (m.is_owner or lm.role is not null)
    order by m.is_owner desc, lm.role, m.display_name;
end;
$$;

-- Without a role, the person is removed from this branch.
create function api.set_staff_role(
  p_location_id uuid, p_membership_id uuid, p_role text default null, p_can_refund boolean default false
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'staff.manage');
  v_me record;
  v_target record;
  v_old record;
begin
  if p_role is not null and p_role not in (
    'manager', 'host', 'server', 'cashier', 'kitchen', 'inventory', 'content') then
    perform private.fail(400, 'invalid', 'Check the highlighted field.',
      '{"role": "Choose a role from the list."}');
  end if;
  select b.role, b.membership_id into v_me
  from private.my_branches() b where b.location_id = p_location_id;

  -- The lock makes two simultaneous edits of one person run one after the other.
  select m.id, m.is_owner into v_target from app.memberships m
  where m.id = p_membership_id and m.org_id = v_org and m.active for update;
  select lm.role, lm.can_refund into v_old from app.location_memberships lm
  where lm.membership_id = p_membership_id and lm.location_id = p_location_id;

  -- A manager may not learn that someone works at another branch.
  if v_target.id is null
    or (v_me.role <> 'owner' and v_old.role is null and not v_target.is_owner) then
    perform private.fail(404, 'not_found', 'This person was not found.');
  end if;
  if not private.may_edit_staff(
      v_me.role, v_me.membership_id, v_target.id, v_target.is_owner, v_old.role)
    or (v_me.role <> 'owner' and (p_role = 'manager' or coalesce(p_can_refund, false))) then
    perform private.fail(403, 'forbidden', 'Your role does not allow this.');
  end if;
  perform private.count_demo_write(v_org);

  if p_role is null then
    delete from app.location_memberships
    where membership_id = p_membership_id and location_id = p_location_id;
  else
    insert into app.location_memberships as lm (org_id, membership_id, location_id, role, can_refund)
    values (v_org, p_membership_id, p_location_id, p_role::app.branch_role,
      p_role = 'cashier' and coalesce(p_can_refund, false))
    on conflict (membership_id, location_id)
      do update set role = excluded.role, can_refund = excluded.can_refund;
  end if;
  perform private.audit(v_org, p_location_id, 'staff.role_changed', 'membership', p_membership_id,
    jsonb_build_object('from', v_old.role, 'to', p_role,
      'canRefund', p_role = 'cashier' and coalesce(p_can_refund, false)));
end;
$$;

grant execute on function api.my_access(), api.update_my_profile(text), api.open_guest_account(),
  api.list_staff(uuid), api.set_staff_role(uuid, uuid, text, boolean) to authenticated;
