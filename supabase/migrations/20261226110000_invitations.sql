-- Staff invitations, and the demo functions extended with everything Phase 4 added.

create table app.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  display_name text not null check (char_length(display_name) between 1 and 80),
  email text not null check (email = lower(email) and char_length(email) <= 254),
  role app.branch_role not null check (role <> 'owner'),
  can_refund boolean not null default false check (role = 'cashier' or not can_refund),
  invited_by uuid not null,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  foreign key (org_id, invited_by) references app.memberships (org_id, id) on delete restrict
);
create unique index staff_invitations_open on app.staff_invitations (location_id, email)
  where accepted_at is null and revoked_at is null;
-- No policy: only the functions below read or write it.
alter table app.staff_invitations enable row level security;

-- Returns the secret for the link once. Only its keyed hash is stored. No email is sent.
create function api.invite_staff(
  p_location_id uuid, p_display_name text, p_email text, p_role text,
  p_can_refund boolean default false
) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'staff.manage');
  v_name text := trim(p_display_name);
  v_email text := lower(trim(p_email));
  v_me record;
  v_demo boolean;
  v_token text := rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  v_id uuid;
begin
  select b.role, b.membership_id into v_me
  from private.my_branches() b where b.location_id = p_location_id;
  select kind = 'demo' into v_demo from app.organizations where id = v_org;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'displayName', case when not private.is_text(v_name, 1, 80)
      then 'Enter a name of up to 80 characters.' end,
    'email', case
      when v_email is null or char_length(v_email) > 254
        or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$'
        then 'Enter a complete email address.'
      when v_demo and v_email !~ '@example\.invalid$'
        then 'In a demo, use an invented address that ends in @example.invalid.' end,
    'role', case when p_role is null or p_role not in (
      'manager', 'host', 'server', 'cashier', 'kitchen', 'inventory', 'content')
      then 'Choose a role from the list.' end)));
  if v_me.role <> 'owner' and (p_role = 'manager' or coalesce(p_can_refund, false)) then
    perform private.fail(403, 'forbidden', 'Your role does not allow this.');
  end if;
  perform private.require_rate_slot('invite', v_me.membership_id::text, 30, interval '1 hour');
  perform private.count_demo_write(v_org);
  -- A new invitation replaces an open one for the same person.
  perform pg_advisory_xact_lock(hashtextextended(p_location_id::text || v_email, 0));
  update app.staff_invitations set revoked_at = now()
  where location_id = p_location_id and email = v_email and accepted_at is null and revoked_at is null;
  insert into app.staff_invitations (org_id, location_id, display_name, email, role, can_refund,
    invited_by, token_hash, expires_at)
  values (v_org, p_location_id, v_name, v_email, p_role::app.branch_role,
    p_role = 'cashier' and coalesce(p_can_refund, false), v_me.membership_id,
    private.keyed_hash('staff_invitation|' || v_token), now() + interval '7 days')
  returning id into v_id;
  perform private.audit(v_org, p_location_id, 'staff.invited', 'invitation', v_id,
    jsonb_build_object('to', p_role));
  return v_token;
end;
$$;

create function api.list_invitations(p_location_id uuid) returns table (
  invitation_id uuid, display_name text, email text, role text, expires_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'staff.manage');
  return query
    select i.id, i.display_name, i.email, i.role::text, i.expires_at
    from app.staff_invitations i
    where i.location_id = p_location_id and i.accepted_at is null and i.revoked_at is null
      and i.expires_at > now()
    order by i.created_at desc;
end;
$$;

create function api.revoke_invitation(p_location_id uuid, p_invitation_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'staff.manage');
  v_role app.branch_role;
begin
  select i.role into v_role from app.staff_invitations i
  where i.id = p_invitation_id and i.location_id = p_location_id
    and i.accepted_at is null and i.revoked_at is null for update;
  if v_role is null then
    perform private.fail(404, 'not_found', 'This invitation is no longer open.');
  end if;
  if v_role = 'manager' and not exists (select 1 from private.my_owned_orgs() o where o = v_org) then
    perform private.fail(403, 'forbidden', 'Your role does not allow this.');
  end if;
  perform private.count_demo_write(v_org);
  update app.staff_invitations set revoked_at = now() where id = p_invitation_id;
  perform private.audit(v_org, p_location_id, 'staff.invitation_revoked', 'invitation', p_invitation_id);
end;
$$;

-- An invitation works only while the person who sent it could still give that role.
create function private.open_invitation(p_token text) returns app.staff_invitations
language sql volatile set search_path = '' as $$
  select i.*
  from app.staff_invitations i
  join app.locations l on l.id = i.location_id and l.archived_at is null
  join app.organizations o on o.id = i.org_id and o.active and o.kind = 'portfolio'
  join app.memberships m on m.id = i.invited_by and m.active
  left join app.location_memberships lm on lm.membership_id = m.id and lm.location_id = i.location_id
  where p_token ~ '^[A-Za-z0-9_-]{43}$'
    and i.token_hash = private.keyed_hash('staff_invitation|' || p_token)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and (m.is_owner or (lm.role = 'manager' and i.role <> 'manager' and not i.can_refund))
  for update of i;
$$;

-- Shows what a link offers before the person accepts. A refused or unknown link returns nothing.
create function api.preview_invitation(p_token text) returns table (
  restaurant text, city text, role text, right_account boolean
)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_invite app.staff_invitations;
begin
  perform private.require_rate_slot('invitation_preview', v_user::text, 30, interval '10 minutes');
  v_invite := private.open_invitation(p_token);
  return query
    select l.name, l.city, v_invite.role::text, exists (
      select 1 from auth.users u where u.id = v_user and not u.is_anonymous
        and u.email_confirmed_at is not null and lower(u.email) = v_invite.email)
    from app.locations l where l.id = v_invite.location_id;
end;
$$;

create function api.accept_invitation(p_token text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_invite app.staff_invitations := private.open_invitation(p_token);
  v_member app.memberships;
begin
  if v_invite.id is null then
    perform private.fail(404, 'not_found', 'This invitation has expired or was withdrawn.');
  end if;
  if not exists (select 1 from auth.users u where u.id = v_user and not u.is_anonymous
    and u.email_confirmed_at is not null and lower(u.email) = v_invite.email) then
    perform private.fail(403, 'forbidden', 'Sign in with the email address that was invited.');
  end if;
  insert into app.memberships (org_id, user_id, display_name)
  values (v_invite.org_id, v_user, v_invite.display_name)
  on conflict (org_id, user_id) do nothing;
  select * into v_member from app.memberships
  where org_id = v_invite.org_id and user_id = v_user for update;
  if v_member.is_owner or (v_member.active and exists (select 1 from app.location_memberships
    where membership_id = v_member.id and location_id = v_invite.location_id)) then
    perform private.fail(409, 'not_allowed', 'You already work at this restaurant.');
  end if;
  if not v_member.active then
    -- Someone who comes back gets this role only, never an earlier one.
    delete from app.location_memberships where membership_id = v_member.id;
    update app.memberships set active = true where id = v_member.id;
  end if;
  insert into app.location_memberships (org_id, membership_id, location_id, role, can_refund)
  values (v_invite.org_id, v_member.id, v_invite.location_id, v_invite.role, v_invite.can_refund);
  update app.staff_invitations set accepted_at = now() where id = v_invite.id;
  perform private.audit(v_invite.org_id, v_invite.location_id, 'staff.joined', 'membership',
    v_member.id, jsonb_build_object('to', v_invite.role));
end;
$$;

-- Ends a person's access to every restaurant at once.
create function api.deactivate_staff(p_org_id uuid, p_membership_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_target app.memberships;
begin
  perform private.require_owned_org(p_org_id);
  select * into v_target from app.memberships
  where id = p_membership_id and org_id = p_org_id and active for update;
  if v_target.id is null then
    perform private.fail(404, 'not_found', 'This person was not found.');
  elsif v_target.is_owner then
    perform private.fail(403, 'forbidden', 'An owner cannot be removed here.');
  end if;
  perform private.count_demo_write(p_org_id);
  delete from app.location_memberships where membership_id = p_membership_id;
  update app.memberships set active = false where id = p_membership_id;
  perform private.audit(p_org_id, null, 'staff.deactivated', 'membership', p_membership_id);
end;
$$;

grant execute on function api.invite_staff(uuid, text, text, text, boolean),
  api.list_invitations(uuid), api.revoke_invitation(uuid, uuid), api.preview_invitation(text),
  api.accept_invitation(text), api.deactivate_staff(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Demo copies now include settings, hours and invitations

create or replace function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, created_at,
    published, first_published_at, intro, access_note, booking_window_days, min_notice_minutes,
    max_party, slot_minutes, seating_minutes, turnover_minutes)
  select p_org_id, l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.created_at,
    true, now(), l.intro, l.access_note, l.booking_window_days, l.min_notice_minutes,
    l.max_party, l.slot_minutes, l.seating_minutes, l.turnover_minutes
  from app.locations l join app.organizations o on o.id = l.org_id and o.kind = 'portfolio'
  where l.published and l.archived_at is null
  order by l.created_at limit 6;

  insert into app.service_periods (org_id, location_id, day_of_week, start_minute, end_minute)
  select p_org_id, mine.id, p.day_of_week, p.start_minute, p.end_minute
  from app.locations mine
  join app.locations source on source.slug = mine.slug
  join app.organizations o on o.id = source.org_id and o.kind = 'portfolio'
  join app.service_periods p on p.location_id = source.id
  where mine.org_id = p_org_id;

  insert into app.memberships (org_id, user_id, display_name, is_owner)
  values (p_org_id, p_user_id, 'You', true);

  with people as (
    insert into app.memberships (org_id, display_name)
    values (p_org_id, 'Imogen Vale'), (p_org_id, 'Tomas Rell'), (p_org_id, 'Adaeze Orrin'),
      (p_org_id, 'Luc Marchetti'), (p_org_id, 'Pia Lindqvist')
    returning id, display_name
  )
  insert into app.location_memberships (org_id, membership_id, location_id, role)
  select p_org_id, p.id, l.id, j.role::app.branch_role
  from (values ('Imogen Vale', 'london', 'manager'), ('Tomas Rell', 'london', 'host'),
      ('Adaeze Orrin', 'london', 'kitchen'), ('Luc Marchetti', 'paris', 'manager'),
      ('Pia Lindqvist', 'amsterdam', 'cashier')) as j (person, branch, role)
  join people p on p.display_name = j.person
  join app.locations l on l.org_id = p_org_id and l.slug = j.branch;
end;
$$;

create or replace function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.audit_events where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from private.guest_access_tokens where org_id = p_org_id;
  delete from app.staff_invitations where org_id = p_org_id;
  delete from app.location_memberships where org_id = p_org_id;
  delete from app.memberships where org_id = p_org_id;
  delete from app.service_periods where org_id = p_org_id;
  delete from app.locations where org_id = p_org_id;
end;
$$;

-- An email address is kept for 30 days after an invitation is used, withdrawn or out of date.
create function private.purge_old_invitations() returns void
language sql volatile set search_path = '' as $$
  delete from app.staff_invitations
  where coalesce(accepted_at, revoked_at, expires_at) < now() - interval '30 days';
$$;
select cron.schedule('purge-old-invitations', '17 3 * * *', 'select private.purge_old_invitations()');
