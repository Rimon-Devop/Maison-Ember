-- Reading, saving and publishing the documents of the previous migration.

create function private.clean_document(p_doc app.documents, p_content jsonb, out content jsonb, out errors jsonb)
language plpgsql volatile set search_path = '' as $$
declare
  v record;
begin
  if p_doc.kind = 'menu' then
    select * into v from private.clean_menu(p_doc.org_id, p_doc.location_id, p_content);
  else
    select * into v from private.clean_page(p_doc.org_id, p_doc.key, p_content);
  end if;
  content := v.content;
  errors := v.errors;
end;
$$;

-- A menu belongs to one restaurant. Website pages belong to the group, so a role with content
-- rights at any of its restaurants is enough.
create function private.require_document(p_document_id uuid, p_capability text) returns app.documents
language plpgsql stable set search_path = '' as $$
declare
  v_doc app.documents;
begin
  perform private.require_user();
  select d.* into v_doc from app.documents d where d.id = p_document_id
    and exists (select 1 from private.my_branches() b
      where b.org_id = d.org_id and (d.location_id is null or b.location_id = d.location_id));
  if v_doc.id is null then
    perform private.fail(404, 'not_found', 'This text or menu was not found.');
  elsif not exists (select 1 from private.my_branches() b
    join private.role_capabilities c on c.role = b.role and c.capability = p_capability
    where b.org_id = v_doc.org_id and (v_doc.location_id is null or b.location_id = v_doc.location_id)) then
    perform private.fail(403, 'forbidden', 'Your role does not allow this.');
  end if;
  return v_doc;
end;
$$;

-- Checks the right to edit, locks the row and refuses an edit based on an older copy.
create function private.lock_document(p_document_id uuid, p_version integer) returns app.documents
language plpgsql volatile set search_path = '' as $$
declare
  v_doc app.documents := private.require_document(p_document_id, 'content.write');
begin
  -- One content change at a time in a group, so a photograph cannot be withdrawn while it is published.
  perform pg_advisory_xact_lock(hashtext('content ' || v_doc.org_id));
  select * into v_doc from app.documents where id = p_document_id for update;
  if v_doc.version is distinct from p_version then
    perform private.fail(409, 'changed_elsewhere',
      'Someone else changed this. Load the latest version, then try again.');
  end if;
  perform private.count_demo_write(v_doc.org_id);
  return v_doc;
end;
$$;

-- What keeps a draft from being published.
create function private.document_problems(p_doc app.documents) returns text[]
language sql volatile set search_path = '' as $$
  select case p_doc.kind when 'menu' then array_remove(array[
      case when not jsonb_path_exists(p_doc.draft, '$.sections[*].items[*]') then 'empty' end,
      case when jsonb_path_exists(p_doc.draft, '$.sections[*].items[*] ? (@.price == null)') then 'prices' end,
      case when jsonb_path_exists(p_doc.draft, '$.sections[*] ? (@.items.size() == 0)') then 'empty_section' end], null)
    when 'page' then array(select 'field' from jsonb_object_keys(
      (private.clean_page(p_doc.org_id, p_doc.key, p_doc.draft)).errors) limit 1) end;
$$;

-- Stores the draft as the next version and makes it the one guests see.
create function private.publish_document(p_doc app.documents, p_restored_from integer default null)
returns integer
language plpgsql volatile set search_path = '' as $$
declare
  v_number integer;
begin
  select coalesce(max(number), 0) + 1 into v_number
  from app.document_versions where document_id = p_doc.id;
  insert into app.document_versions (org_id, document_id, number, content, published_by, restored_from)
  values (p_doc.org_id, p_doc.id, v_number, p_doc.draft,
    (select id from app.memberships where org_id = p_doc.org_id and user_id = auth.uid()),
    p_restored_from);
  update app.documents set draft = p_doc.draft, published_number = v_number, version = version + 1
  where id = p_doc.id;
  if p_doc.kind = 'menu' then
    update app.menu_items set on_menu = false where location_id = p_doc.location_id and on_menu;
    update app.menu_items m set on_menu = true, code = i ->> 'code', name = i ->> 'name',
      price_minor = (i ->> 'price')::integer
    from jsonb_path_query(p_doc.draft, '$.sections[*].items[*]') i
    where m.id = (i ->> 'id')::uuid and m.location_id = p_doc.location_id;
  end if;
  return v_number;
end;
$$;

-- For the starting data of the restaurant and of each demo.
create function private.install_document(
  p_org_id uuid, p_location_id uuid, p_kind text, p_key text, p_locale text, p_content jsonb
) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_doc app.documents;
  v record;
begin
  insert into app.documents (org_id, location_id, kind, key, locale, draft)
  values (p_org_id, p_location_id, p_kind::app.document_kind, p_key, p_locale, '{}')
  on conflict (org_id, location_id, kind, key, locale) do update set key = excluded.key
  returning * into v_doc;
  select * into v from private.clean_document(v_doc, p_content);
  if v.errors <> '{}' then
    raise check_violation using message = format('%s %s: %s', p_kind, p_key, v.errors);
  end if;
  v_doc.draft := v.content;
  perform private.publish_document(v_doc);
end;
$$;

-- A copied menu gets its own dishes, so an order at one restaurant never points at another.
create function private.without_ids(p_menu jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select regexp_replace(p_menu::text, '"id": "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"', '"id": null', 'g')::jsonb;
$$;

create function private.start_menu() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into app.documents (org_id, location_id, kind, key, draft)
  values (new.org_id, new.id, 'menu', 'menu', '{"sections": []}');
  return new;
end;
$$;
create trigger locations_start_menu after insert on app.locations
  for each row execute function private.start_menu();
insert into app.documents (org_id, location_id, kind, key, draft)
select org_id, id, 'menu', 'menu', '{"sections": []}' from app.locations;

-- ---------------------------------------------------------------------------
-- What guests see

create policy public_read on app.documents for select to anon, authenticated
  using (published_number is not null and private.is_public_org(org_id)
    and (location_id is null or private.is_public_location(location_id)));

-- The current version only. Older ones may hold text that was withdrawn.
create function private.is_current_version(p_document_id uuid, p_number integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.documents d where d.id = p_document_id
    and d.published_number = p_number and private.is_public_org(d.org_id)
    and (d.location_id is null or private.is_public_location(d.location_id)));
$$;
grant execute on function private.is_current_version(uuid, integer) to anon, authenticated;
create policy public_read on app.document_versions for select to anon, authenticated
  using (private.is_current_version(document_id, number));
create policy public_read on app.menu_items for select to anon, authenticated
  using (on_menu and private.is_public_location(location_id));

grant select (id, org_id, location_id, kind, key, locale, published_number) on app.documents to anon, authenticated;
grant select (document_id, number, content, published_at) on app.document_versions to anon, authenticated;
grant select (id, location_id, on_menu, sold_out) on app.menu_items to anon, authenticated;

create view api.public_documents with (security_invoker = true) as
  select d.kind::text as kind, d.key, d.locale, l.slug as location_slug, l.currency,
    v.number, v.published_at, v.content,
    case when d.kind = 'menu' then array(select m.id from app.menu_items m
      where m.location_id = d.location_id and m.on_menu and m.sold_out order by m.id) end as sold_out
  from app.documents d
  join app.document_versions v on v.document_id = d.id and v.number = d.published_number
  left join app.locations l on l.id = d.location_id
  where private.is_public_org(d.org_id)
    and (d.location_id is null or private.is_public_location(d.location_id));
grant select on api.public_documents to anon, authenticated;

-- ---------------------------------------------------------------------------
-- What staff do

create function api.list_documents(p_location_id uuid) returns table (
  document_id uuid, kind text, key text, locale text, version integer, published_number integer,
  published_at timestamptz, changed boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'content.read');
begin
  return query
    select d.id, d.kind::text, d.key, d.locale, d.version, d.published_number, v.published_at,
      v.content is distinct from d.draft
    from app.documents d
    left join app.document_versions v on v.document_id = d.id and v.number = d.published_number
    where d.org_id = v_org and (d.location_id = p_location_id or d.location_id is null)
    order by d.kind, d.key, d.locale;
end;
$$;

create function api.get_document(p_document_id uuid) returns table (
  version integer, content jsonb, published_number integer, changed boolean, problems text[],
  sold_out uuid[], history jsonb
)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_doc app.documents := private.require_document(p_document_id, 'content.read');
begin
  return query
    select v_doc.version, v_doc.draft, v_doc.published_number,
      v_doc.draft is distinct from (select v.content from app.document_versions v
        where v.document_id = v_doc.id and v.number = v_doc.published_number),
      private.document_problems(v_doc),
      array(select m.id from app.menu_items m
        where m.location_id = v_doc.location_id and m.sold_out order by m.id),
      coalesce((select jsonb_agg(jsonb_build_object('number', h.number, 'at', h.published_at,
          'by', h.display_name, 'restoredFrom', h.restored_from) order by h.number desc)
        from (select v.number, v.published_at, v.restored_from, m.display_name
          from app.document_versions v left join app.memberships m on m.id = v.published_by
          where v.document_id = v_doc.id order by v.number desc limit 20) h), '[]');
end;
$$;

create function private.audit_document(p_doc app.documents, p_action text, p_summary jsonb default '{}')
returns void
language sql volatile set search_path = '' as $$
  select private.audit(p_doc.org_id, p_doc.location_id, 'content.' || p_action, p_doc.kind::text,
    p_doc.id, p_summary || jsonb_build_object('page', p_doc.key));
$$;

-- Saves the whole draft at once. Guests see nothing of it until it is published.
create function api.save_document(p_document_id uuid, p_version integer, p_content jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_doc app.documents := private.lock_document(p_document_id, p_version);
  v record;
begin
  if pg_column_size(p_content) > 200000 then
    perform private.fail(400, 'invalid', 'This is too long to save.');
  end if;
  select * into v from private.clean_document(v_doc, p_content);
  perform private.fail_fields(v.errors);
  update app.documents set draft = v.content, version = version + 1 where id = v_doc.id;
  perform private.audit_document(v_doc, 'draft_saved');
end;
$$;

create function api.publish_document(p_document_id uuid, p_version integer) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_doc app.documents := private.lock_document(p_document_id, p_version);
  v record;
  v_number integer;
begin
  -- Checked again, because a photograph may have been withdrawn since the draft was saved.
  select * into v from private.clean_document(v_doc, v_doc.draft);
  if v.errors <> '{}' or cardinality(private.document_problems(v_doc)) > 0 then
    perform private.fail(409, 'not_ready', 'Finish the draft before you publish it.', v.errors);
  end if;
  v_number := private.publish_document(v_doc);
  perform private.audit_document(v_doc, 'published', jsonb_build_object('number', v_number));
  return v_number;
end;
$$;

-- Publishes an earlier version again under a new number. The record of what guests saw stays whole.
create function api.restore_document(p_document_id uuid, p_version integer, p_number integer)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_doc app.documents := private.lock_document(p_document_id, p_version);
  v record;
  v_old jsonb;
  v_number integer;
begin
  select content into v_old from app.document_versions
  where document_id = v_doc.id and number = p_number;
  if v_old is null then
    perform private.fail(404, 'not_found', 'This earlier version was not found.');
  end if;
  select * into v from private.clean_document(v_doc, v_old);
  if v.errors <> '{}' then
    perform private.fail(409, 'not_allowed',
      'This version uses a photograph that is no longer approved, so it cannot be restored.');
  end if;
  v_doc.draft := v.content;
  v_number := private.publish_document(v_doc, p_number);
  perform private.audit_document(v_doc, 'restored',
    jsonb_build_object('number', v_number, 'from', p_number::text));
  return v_number;
end;
$$;

-- Takes effect at once, without publishing, because a dish can run out during service.
create function api.set_sold_out(p_location_id uuid, p_item_id uuid, p_sold_out boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'content.write');
begin
  if p_sold_out is null then
    perform private.fail(400, 'invalid', 'Say whether the dish is sold out.');
  end if;
  perform private.count_demo_write(v_org);
  update app.menu_items set sold_out = p_sold_out
  where id = p_item_id and location_id = p_location_id and on_menu;
  if not found then
    perform private.fail(404, 'not_found', 'This dish is not on the published menu.');
  end if;
  perform private.audit(v_org, p_location_id, 'content.sold_out_changed', 'menu_item', p_item_id,
    jsonb_build_object('to', case when p_sold_out then 'sold_out' else 'available' end));
end;
$$;

-- Fills a restaurant's draft from another menu. Prices are left empty when the currency differs:
-- they are set by a person and never converted.
create function api.copy_menu(p_document_id uuid, p_version integer, p_from_document_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_from app.documents := private.require_document(p_from_document_id, 'content.read');
  v_doc app.documents := private.lock_document(p_document_id, p_version);
  v_menu jsonb;
  v record;
begin
  if v_doc.kind <> 'menu' or v_from.kind <> 'menu' or v_from.org_id <> v_doc.org_id
    or v_from.id = v_doc.id then
    perform private.fail(400, 'invalid', 'Choose the menu of another restaurant.');
  end if;
  select private.without_ids(content) into v_menu from app.document_versions
  where document_id = v_from.id and number = v_from.published_number;
  if v_menu is null then
    perform private.fail(409, 'not_allowed', 'That restaurant has no published menu.');
  end if;
  if (select count(distinct currency) from app.locations
    where id in (v_doc.location_id, v_from.location_id)) > 1 then
    v_menu := regexp_replace(v_menu::text, '"price": [0-9]+', '"price": null', 'g')::jsonb;
    -- An extra with a price needs a new one too, so choices are not carried over.
    v_menu := jsonb_set(v_menu, '{sections}', (select jsonb_agg(jsonb_set(s, '{items}',
        (select coalesce(jsonb_agg(i || '{"choices": []}' order by n), '[]')
          from jsonb_array_elements(s -> 'items') with ordinality e (i, n))) order by m)
      from jsonb_array_elements(v_menu -> 'sections') with ordinality t (s, m)));
  end if;
  select * into v from private.clean_menu(v_doc.org_id, v_doc.location_id, v_menu);
  perform private.fail_fields(v.errors);
  update app.documents set draft = v.content, version = version + 1 where id = v_doc.id;
  perform private.audit_document(v_doc, 'menu_copied');
end;
$$;

-- ---------------------------------------------------------------------------
-- Photographs

create function api.list_photos(p_location_id uuid) returns table (
  id text, alt text, rights_note text, status text, width integer, height integer, uploaded boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'content.read');
begin
  return query select m.id, m.alt, m.rights_note, m.status, m.width, m.height, m.file is not null
    from app.media_assets m where m.org_id = v_org order by m.file is not null, m.id;
end;
$$;

-- The file comes from a visitor's computer, so only its content is trusted, never its name or type.
create function api.upload_photo(p_location_id uuid, p_alt text, p_rights_note text, p_file text)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'content.write');
  v_alt text := trim(p_alt);
  v_note text := trim(p_rights_note);
  v_file bytea;
  v_size integer[];
  v_id text := gen_random_uuid();
begin
  if exists (select 1 from app.organizations where id = v_org and kind = 'demo') then
    perform private.fail(409, 'not_allowed', 'Photographs cannot be uploaded in a demo.');
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'alt', case when not private.is_text(v_alt, 1, 200) then 'Describe the photograph in up to 200 characters.' end,
    'rightsNote', case when not private.is_text(v_note, 1, 300)
      then 'Say who made it and who allowed its use, in up to 300 characters.' end)));
  perform private.require_rate_slot('photo_upload', auth.uid()::text, 20, interval '1 hour');
  if (select count(*) from app.media_assets where org_id = v_org) >= 200 then
    perform private.fail(409, 'limit_reached', 'No more photographs can be added.');
  end if;
  if p_file is not null and length(p_file) <= 933336 and p_file ~ '^[A-Za-z0-9+/]+={0,2}$'
    and length(p_file) % 4 = 0 then
    v_file := decode(p_file, 'base64');
    v_size := private.jpeg_size(v_file);
  end if;
  if v_size is null or v_size[1] not between 200 and 4000 or v_size[2] not between 200 and 4000 then
    perform private.fail_fields('{"file": "Choose a photograph between 200 and 4,000 pixels on each side."}');
  end if;
  insert into app.media_assets (org_id, id, alt, rights_note, status, width, height, file)
  values (v_org, v_id, v_alt, v_note, 'waiting', v_size[1], v_size[2], v_file);
  perform private.audit(v_org, p_location_id, 'content.photo_added', 'photo', v_id::uuid);
  return v_id;
end;
$$;

-- Only an owner decides that a photograph may be used.
create function api.set_photo_status(p_location_id uuid, p_photo_id text, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch_owner(p_location_id);
begin
  if p_status is null or p_status not in ('approved', 'withdrawn') then
    perform private.fail(400, 'invalid', 'Choose a status from the list.');
  end if;
  perform pg_advisory_xact_lock(hashtext('content ' || v_org));
  if p_status = 'withdrawn' and exists (select 1 from app.documents d
    join app.document_versions v on v.document_id = d.id and v.number = d.published_number
    where d.org_id = v_org and (jsonb_path_exists(v.content, '$.** ? (@ == $id)', jsonb_build_object('id', p_photo_id)))) then
    perform private.fail(409, 'not_allowed', 'Guests can see this photograph now. Replace it on the site first.');
  end if;
  perform private.count_demo_write(v_org);
  update app.media_assets set status = p_status where org_id = v_org and id = p_photo_id;
  if not found then
    perform private.fail(404, 'not_found', 'This photograph was not found.');
  end if;
  perform private.audit(v_org, p_location_id, 'content.photo_status_changed', 'photo', null,
    jsonb_build_object('to', p_status));
end;
$$;

-- Guests get approved photographs of the public restaurant; staff also get those still waiting.
create function api.get_photo(p_photo_id text) returns table (alt text, file text)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query select m.alt, replace(encode(m.file, 'base64'), E'\n', '') from app.media_assets m
    where m.id = p_photo_id and m.file is not null
      and ((m.status = 'approved' and private.is_public_org(m.org_id))
        or m.org_id in (select b.org_id from private.my_branches() b));
end;
$$;

grant execute on function api.get_photo(text) to anon, authenticated;
grant execute on function api.list_documents(uuid), api.get_document(uuid),
  api.save_document(uuid, integer, jsonb), api.publish_document(uuid, integer),
  api.restore_document(uuid, integer, integer), api.set_sold_out(uuid, uuid, boolean),
  api.copy_menu(uuid, integer, uuid), api.list_photos(uuid),
  api.upload_photo(uuid, text, text, text), api.set_photo_status(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Demo copies now include menus, pages and the photograph register

alter function private.fill_demo(uuid, uuid) rename to fill_demo_places;
create function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_source uuid;
begin
  perform private.fill_demo_places(p_org_id, p_user_id);
  select id into v_source from app.organizations where kind = 'portfolio' order by created_at limit 1;
  insert into app.media_assets (org_id, id, alt, rights_note, status)
  select p_org_id, id, alt, rights_note, status from app.media_assets
  where org_id = v_source and file is null;
  -- A page or menu that shows an uploaded photograph would fail, so uploads are left out.
  perform private.install_document(p_org_id, mine.id, d.kind::text, d.key, d.locale,
    private.without_uploads(case when d.kind = 'menu' then private.without_ids(v.content) else v.content end))
  from app.documents d
  join app.document_versions v on v.document_id = d.id and v.number = d.published_number
  left join app.locations l on l.id = d.location_id
  left join app.locations mine on mine.org_id = p_org_id and mine.slug = l.slug
  where d.org_id = v_source and (l.id is null or mine.id is not null);
  update app.menu_items m set sold_out = true
  from app.locations mine
  join app.locations l on l.slug = mine.slug and l.org_id = v_source
  join app.menu_items s on s.location_id = l.id and s.on_menu and s.sold_out
  where mine.org_id = p_org_id and m.location_id = mine.id and m.code = s.code;
end;
$$;

-- Uploads are swapped for the table photograph, and dropped from the gallery's list.
create function private.without_uploads(p_content jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_id text;
  v jsonb := p_content;
begin
  if jsonb_typeof(v -> 'photos') = 'array' then
    v := jsonb_set(v, '{photos}', coalesce((select jsonb_agg(x order by n)
      from jsonb_array_elements(v -> 'photos') with ordinality e (x, n)
      where x #>> '{}' like 'A%'), '["A04"]'));
  end if;
  for v_id in select id from app.media_assets where file is not null loop
    v := replace(v::text, '"' || v_id || '"', '"A04"')::jsonb;
  end loop;
  return v;
end;
$$;

alter function private.empty_demo(uuid) rename to empty_demo_places;
create function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.document_versions where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.documents where org_id = p_org_id;
  delete from app.menu_items where org_id = p_org_id;
  delete from app.media_assets where org_id = p_org_id;
  perform private.empty_demo_places(p_org_id);
end;
$$;
