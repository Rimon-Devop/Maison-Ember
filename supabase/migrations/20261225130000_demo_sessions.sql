-- A private, temporary organisation for each demo visitor (ADR-008). It uses the same membership
-- rules as everything else, so visitors meet real permission checks.

-- Copies the public branches and adds invented colleagues. Every name here is made up.
create function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, created_at)
  select p_org_id, l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.created_at
  from app.locations l join app.organizations o on o.id = l.org_id and o.kind = 'portfolio'
  where l.published and l.archived_at is null;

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

-- Removes one demo's rows. Later phases add their tables here.
create function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.audit_events where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from private.guest_access_tokens where org_id = p_org_id;
  delete from app.location_memberships where org_id = p_org_id;
  delete from app.memberships where org_id = p_org_id;
  delete from app.locations where org_id = p_org_id;
end;
$$;

create function private.delete_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform private.empty_demo(p_org_id);
  delete from app.demo_sessions where org_id = p_org_id;
  delete from app.organizations where id = p_org_id;
end;
$$;

-- The caller's running demo. Locked, so two requests cannot change it at the same time.
create function private.require_demo() returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_org uuid;
begin
  select org_id into v_org from app.demo_sessions
  where user_id = v_user and expires_at > now() for update;
  if v_org is null then
    perform private.fail(404, 'no_demo', 'No demo is running. Start a new one.');
  end if;
  return v_org;
end;
$$;

create function api.my_demo() returns table (
  expires_at timestamptz, writes_left integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
begin
  return query select d.expires_at, d.write_limit - d.write_count
    from app.demo_sessions d where d.user_id = v_user and d.expires_at > now();
end;
$$;

create function api.start_demo() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  c_max_active constant integer := 40;
  v_user uuid := private.require_user();
  v_old record;
  v_org uuid;
  v_expires timestamptz := now() + interval '2 hours';
begin
  -- Real accounts keep their own memberships and never receive demo rights.
  if not exists (select 1 from auth.users where id = v_user and is_anonymous) then
    perform private.fail(403, 'forbidden', 'Sign out before you start a demo.');
  end if;
  -- One start at a time, so the cap below cannot be passed by simultaneous requests.
  perform pg_advisory_xact_lock(hashtext('start_demo'));

  select d.org_id, d.expires_at into v_old from app.demo_sessions d where d.user_id = v_user;
  if v_old.expires_at > now() then
    return v_old.expires_at;
  end if;
  perform private.require_rate_slot('demo_start', private.network_key(), 3, interval '1 hour');
  if (select count(*) from app.demo_sessions d where d.expires_at > now()) >= c_max_active then
    perform private.fail(503, 'demo_full', 'All demo places are in use. Please try again later.', '{}', 600);
  end if;
  if v_old.org_id is not null then
    perform private.delete_demo(v_old.org_id);
  end if;

  insert into app.organizations (name, slug, kind)
  values ('Maison Ember demo', 'demo-' || replace(gen_random_uuid()::text, '-', ''), 'demo')
  returning id into v_org;
  insert into app.demo_sessions (org_id, user_id, expires_at) values (v_org, v_user, v_expires);
  perform private.fill_demo(v_org, v_user);
  perform private.audit(v_org, null, 'demo.started', 'organization', v_org);
  return v_expires;
end;
$$;

-- Changes the visitor's own role inside their own demo, and nowhere else.
create function api.switch_demo_role(p_location_slug text, p_role text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_demo();
  v_member uuid;
  v_location uuid;
begin
  if p_role is null or not (p_role = any (enum_range(null::app.branch_role)::text[])) then
    perform private.fail(400, 'invalid', 'Check the highlighted field.',
      '{"role": "Choose a role from the list."}');
  end if;
  select id into v_location from app.locations where org_id = v_org and slug = p_location_slug;
  if v_location is null then
    perform private.fail(404, 'not_found', 'This restaurant was not found.');
  end if;
  perform private.count_demo_write(v_org);
  update app.memberships set is_owner = (p_role = 'owner')
  where org_id = v_org and user_id = private.session_user_id() returning id into v_member;
  delete from app.location_memberships where membership_id = v_member;
  if p_role <> 'owner' then
    insert into app.location_memberships (org_id, membership_id, location_id, role)
    values (v_org, v_member, v_location, p_role::app.branch_role);
  end if;
  perform private.audit(v_org, v_location, 'demo.role_switched', 'membership', v_member,
    jsonb_build_object('to', p_role));
end;
$$;

-- Restores the starting data. The time limit and the change limit carry on.
create function api.reset_demo() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_demo();
begin
  perform private.count_demo_write(v_org);
  perform private.empty_demo(v_org);
  perform private.fill_demo(v_org, private.session_user_id());
  perform private.audit(v_org, null, 'demo.reset', 'organization', v_org);
end;
$$;

create function api.end_demo() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.delete_demo(private.require_demo());
end;
$$;

grant execute on function api.my_demo(), api.start_demo(), api.switch_demo_role(text, text),
  api.reset_demo(), api.end_demo() to authenticated;

-- ---------------------------------------------------------------------------
-- Cleanup. Access already stops at expiry; this removes what is left, in small batches.

create function private.purge_expired_demos(p_batch integer default 20) returns integer
language plpgsql volatile set search_path = '' as $$
declare
  v_row record;
  v_done integer := 0;
begin
  for v_row in
    select org_id, user_id from app.demo_sessions
    where expires_at <= now() order by expires_at limit p_batch for update skip locked
  loop
    perform private.delete_demo(v_row.org_id);
    delete from auth.users where id = v_row.user_id and is_anonymous;
    v_done := v_done + 1;
  end loop;
  -- Anonymous visitors who never started a demo, or who ended it.
  delete from auth.users where id in (
    select u.id from auth.users u
    where u.is_anonymous and u.created_at < now() - interval '1 day'
      and not exists (select 1 from app.demo_sessions d where d.user_id = u.id)
    limit p_batch);
  delete from private.rate_limits where window_start < now() - interval '2 days';
  return v_done;
end;
$$;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('purge-expired-demos', '*/10 * * * *', 'select private.purge_expired_demos()');
