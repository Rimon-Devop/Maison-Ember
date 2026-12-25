-- Phase 5: menus, website text and photographs.
-- A document is one restaurant's menu or one page of the website. Staff edit its draft. Publishing
-- stores an unchangeable version, and guests only ever see the current version.

create type app.document_kind as enum ('menu', 'page');

create table app.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references app.organizations on delete restrict,
  location_id uuid,
  kind app.document_kind not null,
  key text not null check (key ~ '^[a-z]+(-[a-z]+)*$'),
  locale text not null default 'en' check (locale in ('en', 'nl')),
  draft jsonb not null check (pg_column_size(draft) < 200000),
  version integer not null default 1,
  published_number integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (org_id, id),
  unique nulls not distinct (org_id, location_id, kind, key, locale),
  check ((kind = 'menu') = (location_id is not null))
);
create index documents_location on app.documents (location_id);
alter table app.documents enable row level security;
create trigger documents_touch before update on app.documents
  for each row execute function private.touch_updated_at();

create table app.document_versions (
  org_id uuid not null,
  document_id uuid not null,
  number integer not null check (number > 0),
  content jsonb not null,
  published_by uuid,
  restored_from integer,
  published_at timestamptz not null default now(),
  primary key (document_id, number),
  foreign key (org_id, document_id) references app.documents (org_id, id) on delete restrict,
  foreign key (org_id, published_by) references app.memberships (org_id, id) on delete restrict
);
create index document_versions_publisher on app.document_versions (org_id, published_by);
alter table app.document_versions enable row level security;
alter table app.documents add foreign key (id, published_number)
  references app.document_versions (document_id, number) deferrable initially deferred;

-- A version never changes. Removing a whole expired demo is the only exception.
create function private.protect_history() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('app.purging_demo', true) = old.org_id::text
    and exists (select 1 from app.organizations where id = old.org_id and kind = 'demo') then
    return old;
  end if;
  raise insufficient_privilege using message = 'this record cannot be changed';
end;
$$;
create trigger document_versions_protect before update or delete on app.document_versions
  for each row execute function private.protect_history();
create trigger document_versions_no_truncate before truncate on app.document_versions
  for each statement execute function private.protect_history();

-- Every dish ever saved keeps its row, so orders and recipes can point at it for good. The name and
-- price are those of the published menu; guests and staff cannot send their own.
create table app.menu_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  code text,
  name text,
  price_minor integer check (price_minor between 1 and 1000000),
  on_menu boolean not null default false,
  sold_out boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (org_id, location_id, id),
  check (not on_menu or (code is not null and name is not null and price_minor is not null))
);
create unique index menu_items_code on app.menu_items (location_id, code) where on_menu;
create index menu_items_scope on app.menu_items (org_id, location_id);
alter table app.menu_items enable row level security;

-- ---------------------------------------------------------------------------
-- Photographs: the register of what may be used, plus the files staff upload.

create table app.media_assets (
  org_id uuid not null references app.organizations on delete restrict,
  id text not null check (id ~ '^(A\d{2}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$'),
  alt text not null check (private.is_text(alt, 1, 200)),
  rights_note text not null check (private.is_text(rights_note, 1, 300)),
  status text not null check (status in ('waiting', 'approved', 'withdrawn')),
  width integer,
  height integer,
  -- Empty for photographs that are part of the website build.
  file bytea check (octet_length(file) <= 700000),
  created_at timestamptz not null default now(),
  primary key (org_id, id),
  check ((id like 'A%') = (file is null)),
  check ((file is null) = (width is null) and (file is null) = (height is null))
);
create unique index media_assets_upload on app.media_assets (id) where file is not null;
alter table app.media_assets enable row level security;

-- Accepts a plain JPEG and nothing else. It walks the file's own markers, so a renamed file, a file
-- with hidden details such as a place or camera, and a cut-off file are all refused.
create function private.jpeg_size(p_file bytea) returns integer[]
language plpgsql immutable set search_path = '' as $$
declare
  v_length integer := octet_length(p_file);
  v_at integer := 2;
  v_marker integer;
  v_part integer;
  v_size integer[];
begin
  if v_length is null or v_length < 200 or substring(p_file from 1 for 2) <> '\xffd8'
    or substring(p_file from v_length - 1 for 2) <> '\xffd9' then
    return null;
  end if;
  while v_at + 4 <= v_length loop
    if get_byte(p_file, v_at) <> 255 then
      return null;
    end if;
    v_marker := get_byte(p_file, v_at + 1);
    v_part := get_byte(p_file, v_at + 2) * 256 + get_byte(p_file, v_at + 3);
    if v_part < 2 or v_at + 2 + v_part > v_length then
      return null;
    end if;
    if v_marker = 218 then -- the picture itself starts here
      return v_size;
    elsif v_marker in (192, 193, 194) and v_part >= 8 and v_size is null then
      v_size := array[
        get_byte(p_file, v_at + 7) * 256 + get_byte(p_file, v_at + 8),
        get_byte(p_file, v_at + 5) * 256 + get_byte(p_file, v_at + 6)];
    elsif v_marker not in (196, 219, 221, 224) then -- tables and the plain JFIF header only
      return null;
    end if;
    v_at := v_at + 2 + v_part;
  end loop;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- What each page of the website may hold. features/content/fields.ts repeats this list, and a test
-- compares the two.

create table private.page_fields (
  page text not null,
  field text not null,
  kind text not null check (kind in ('line', 'text', 'photo', 'photos', 'points', 'pairs')),
  required boolean not null default true,
  primary key (page, field)
);
alter table private.page_fields enable row level security;

insert into private.page_fields (page, field, kind, required)
select f.page, item.field, f.kind, f.required
from (values
  ('site', 'line', false, '{announcement}'),
  ('site', 'text', true, '{footer}'),
  ('home', 'line', true, '{seoTitle,seoDescription,heroTitle,storyTitle,dish1Name,dish1Text,dish2Name,dish2Text,dish3Name,dish3Text,restaurantsTitle,privateTitle}'),
  ('home', 'text', true, '{heroText,storyText,privateText}'),
  ('home', 'photo', true, '{heroPhoto,storyPhoto,dish1Photo,dish2Photo,dish3Photo,privatePhoto}'),
  ('experience', 'line', true, '{seoTitle,seoDescription,title,fireTitle,roomTitle,tastingTitle}'),
  ('experience', 'text', true, '{intro,fireText,roomText,tastingText}'),
  ('experience', 'photo', true, '{headerPhoto,producePhoto,firePhoto,roomPhoto,tastingPhoto}'),
  ('gallery', 'line', true, '{seoTitle,seoDescription,title}'),
  ('gallery', 'text', true, '{intro}'),
  ('gallery', 'photos', true, '{photos}'),
  ('private-dining', 'line', true, '{seoTitle,seoDescription,title,formatsTitle,processTitle}'),
  ('private-dining', 'text', true, '{intro,processText}'),
  ('private-dining', 'photo', true, '{headerPhoto}'),
  ('private-dining', 'pairs', true, '{formats}'),
  ('contact', 'line', true, '{seoTitle,seoDescription,title}'),
  ('contact', 'text', true, '{intro}'),
  ('contact', 'pairs', true, '{questions}'),
  ('policies', 'line', true, '{seoTitle,seoDescription,title}'),
  ('policies', 'text', true, '{intro}'),
  ('policies', 'points', true, '{booking,cancellation,fiction,accessibility}')
) as f (page, kind, required, fields)
cross join unnest(f.fields::text[]) as item (field);

create function private.photo_ok(p_org_id uuid, p_id text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app.media_assets
    where org_id = p_org_id and id = p_id and status = 'approved');
$$;

-- Both functions below rebuild the document from the fields they know, so nothing else is stored.
-- They return the clean copy and the problems, keyed by field.
create function private.clean_page(
  p_org_id uuid, p_page text, p_content jsonb, out content jsonb, out errors jsonb
)
language plpgsql stable set search_path = '' as $$
declare
  f record;
  v jsonb;
  v_text text;
  v_ok boolean;
begin
  content := '{}';
  errors := '{}';
  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    perform private.fail(400, 'invalid', 'This page could not be read.');
  end if;
  for f in select * from private.page_fields where page = p_page order by field loop
    v := p_content -> f.field;
    if f.kind in ('line', 'text', 'photo') then
      v_text := case when jsonb_typeof(v) = 'string' then trim(v #>> '{}') else '' end;
      content := content || jsonb_build_object(f.field, v_text);
      if v_text = '' and not f.required then
        continue;
      end if;
      if f.kind = 'photo' then
        if not private.photo_ok(p_org_id, v_text) then
          errors := errors || jsonb_build_object(f.field, 'Choose an approved photograph.');
        end if;
      elsif not private.is_text(v_text, 1, case f.kind when 'line' then 160 else 800 end) then
        errors := errors || jsonb_build_object(f.field, format('Write 1 to %s characters.',
          case f.kind when 'line' then 160 else 800 end));
      end if;
      continue;
    end if;
    v_ok := jsonb_typeof(v) = 'array';
    if v_ok then
      v_ok := jsonb_array_length(v) between 1 and (case f.kind when 'photos' then 40 else 12 end);
    end if;
    if v_ok and f.kind = 'photos' then
      v_ok := not exists (select 1 from jsonb_array_elements(v) x
          where jsonb_typeof(x) <> 'string' or not private.photo_ok(p_org_id, x #>> '{}'))
        and (select count(*) = count(distinct x) from jsonb_array_elements(v) x);
    elsif v_ok and f.kind = 'points' then
      v_ok := not exists (select 1 from jsonb_array_elements(v) x
        where jsonb_typeof(x) <> 'string' or not private.is_text(trim(x #>> '{}'), 1, 400));
    elsif v_ok then
      v_ok := not exists (select 1 from jsonb_array_elements(v) x
        where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'title') is distinct from 'string'
          or jsonb_typeof(x -> 'text') is distinct from 'string'
          or not private.is_text(trim(x ->> 'title'), 1, 160)
          or not private.is_text(trim(x ->> 'text'), 1, 800));
      if v_ok then
        select jsonb_agg(jsonb_build_object('title', trim(x ->> 'title'), 'text', trim(x ->> 'text')))
        into v from jsonb_array_elements(v) x;
      end if;
    end if;
    content := content || jsonb_build_object(f.field, coalesce(v, '[]'));
    if not v_ok then
      errors := errors || jsonb_build_object(f.field, case f.kind
        when 'photos' then 'Choose 1 to 40 approved photographs, each once.'
        else 'Fill in every entry, and keep 1 to 12 of them.' end);
    end if;
  end loop;
end;
$$;

-- The 14 allergens UK and EU law names, with cereals listed one by one.
create function private.allergens() returns text[]
language sql immutable set search_path = '' as $$
  select array['barley', 'celery', 'crustaceans', 'egg', 'fish', 'lupin', 'milk', 'molluscs',
    'mustard', 'nuts', 'oats', 'peanuts', 'rye', 'sesame', 'soya', 'sulphites', 'wheat'];
$$;

create function private.whole_number(p_value jsonb, p_min integer, p_max integer) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'number' and p_value #>> '{}' ~ '^\d{1,7}$'
    then (p_value #>> '{}')::integer between p_min and p_max else false end;
$$;

-- New dishes and choices arrive without an id and get one here. An id that belongs to another
-- restaurant is refused.
create function private.clean_menu(
  p_org_id uuid, p_location_id uuid, p_content jsonb, out content jsonb, out errors jsonb
)
language plpgsql volatile set search_path = '' as $$
declare
  c_id constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  s record; i record; g record; o record;
  v_sections jsonb := '[]';
  v_items jsonb; v_groups jsonb; v_choices jsonb;
  v_path text;
  v_id text;
  v_item_id text;
  v_seen text[] := '{}';
  v_codes text[] := '{}';
  v_section_ids text[] := '{}';
  v_bad jsonb;
begin
  errors := '{}';
  if p_content is null or jsonb_typeof(p_content -> 'sections') is distinct from 'array'
    or jsonb_array_length(p_content -> 'sections') > 20
    or exists (select 1 from jsonb_array_elements(p_content -> 'sections') x
      where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'items') is distinct from 'array'
        or jsonb_array_length(x -> 'items') > 60) then
    perform private.fail(400, 'invalid', 'This menu could not be read, or it is too long.');
  end if;
  for s in select x.value, x.ordinality - 1 as n
    from jsonb_array_elements(p_content -> 'sections') with ordinality x loop
    v_path := 'sections.' || s.n;
    v_id := s.value ->> 'id';
    if coalesce(v_id, '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_id) > 40
      or v_id = any (v_section_ids) then
      errors := errors || jsonb_build_object(v_path || '.title', 'Use a different section name.');
    end if;
    v_section_ids := v_section_ids || v_id;
    if not private.is_text(trim(s.value ->> 'title'), 1, 60) then
      errors := errors || jsonb_build_object(v_path || '.title', 'Enter a name of up to 60 characters.');
    end if;
    if s.value ->> 'photo' is not null and not private.photo_ok(p_org_id, s.value ->> 'photo') then
      errors := errors || jsonb_build_object(v_path || '.photo', 'Choose an approved photograph.');
    end if;
    v_items := '[]';
    for i in select x.value, x.ordinality - 1 as n
      from jsonb_array_elements(s.value -> 'items') with ordinality x loop
      v_path := format('sections.%s.items.%s', s.n, i.n);
      if jsonb_typeof(i.value) <> 'object' then
        perform private.fail(400, 'invalid', 'This menu could not be read.');
      end if;
      v_id := i.value ->> 'id';
      if v_id is null then
        insert into app.menu_items (org_id, location_id) values (p_org_id, p_location_id)
        returning id::text into v_id;
      elsif v_id !~ c_id or v_id = any (v_seen) or not exists (select 1 from app.menu_items m
        where m.id = v_id::uuid and m.location_id = p_location_id) then
        perform private.fail(400, 'invalid', 'This menu lists a dish that does not belong to it.');
      end if;
      v_seen := v_seen || v_id;
      v_item_id := v_id;
      v_bad := jsonb_strip_nulls(jsonb_build_object(
        'code', case when coalesce(i.value ->> 'code', '') !~ '^[A-Z]{1,3}[0-9]{2,3}$'
            then 'Use letters and numbers, such as S05.'
          when i.value ->> 'code' = any (v_codes) then 'Another dish uses this code.' end,
        'name', case when not coalesce(private.is_text(trim(i.value ->> 'name'), 1, 80), false)
          then 'Enter a name of up to 80 characters.' end,
        'description', case when not coalesce(private.is_text(trim(i.value ->> 'description'), 0, 200), false)
          then 'Use up to 200 characters.' end,
        'price', case when coalesce(jsonb_typeof(i.value -> 'price'), 'null') <> 'null'
          and not private.whole_number(i.value -> 'price', 1, 1000000)
          then 'Enter a price between 0.01 and 10,000.' end,
        'diet', case when coalesce(i.value ->> 'diet', 'vegan') not in ('vegan', 'vegetarian', 'pescatarian')
          then 'Choose from the list.' end,
        'allergens', case
          when jsonb_typeof(i.value -> 'allergens') is distinct from 'array'
            or not i.value -> 'allergens' <@ to_jsonb(private.allergens())
            or jsonb_typeof(i.value -> 'allergensVerified') is distinct from 'boolean'
            then 'Choose allergens from the list.'
          when i.value ->> 'diet' = 'vegan' and i.value -> 'allergens' ?| array['milk', 'egg', 'fish', 'molluscs', 'crustaceans']
            or i.value ->> 'diet' = 'vegetarian' and i.value -> 'allergens' ?| array['fish', 'molluscs', 'crustaceans']
            then 'These allergens do not fit the diet you chose.' end,
        'photo', case when i.value ->> 'photo' is not null
          and not private.photo_ok(p_org_id, i.value ->> 'photo') then 'Choose an approved photograph.' end));
      v_codes := v_codes || (i.value ->> 'code');

      v_groups := '[]';
      if jsonb_typeof(coalesce(i.value -> 'choices', '[]')) <> 'array'
        or jsonb_array_length(coalesce(i.value -> 'choices', '[]')) > 6 then
        perform private.fail(400, 'invalid', 'A dish has too many choices.');
      end if;
      for g in select x.value from jsonb_array_elements(coalesce(i.value -> 'choices', '[]')) x loop
        if jsonb_typeof(g.value -> 'options') is distinct from 'array'
          or jsonb_array_length(g.value -> 'options') not between 1 and 12
          or not coalesce(private.is_text(trim(g.value ->> 'name'), 1, 60), false)
          or not private.whole_number(g.value -> 'min', 0, 12)
          or not private.whole_number(g.value -> 'max', 1, jsonb_array_length(g.value -> 'options'))
          or (g.value ->> 'min')::integer > (g.value ->> 'max')::integer then
          v_bad := v_bad || '{"choices": "Name each choice, add its options, and check how many a guest may pick."}';
          continue;
        end if;
        v_choices := '[]';
        for o in select x.value from jsonb_array_elements(g.value -> 'options') x loop
          v_id := coalesce(o.value ->> 'id', gen_random_uuid()::text);
          if v_id !~ c_id or v_id = any (v_seen)
            or not coalesce(private.is_text(trim(o.value ->> 'name'), 1, 60), false)
            or not private.whole_number(o.value -> 'price', 0, 100000) then
            v_bad := v_bad || '{"choices": "Give every option a name and a price. Use 0 if it is free."}';
            continue;
          end if;
          v_seen := v_seen || v_id;
          v_choices := v_choices || jsonb_build_object('id', v_id, 'name', trim(o.value ->> 'name'),
            'price', o.value -> 'price');
        end loop;
        v_groups := v_groups || jsonb_build_object('name', trim(g.value ->> 'name'),
          'min', g.value -> 'min', 'max', g.value -> 'max', 'options', v_choices);
      end loop;
      select errors || coalesce(jsonb_object_agg(v_path || '.' || b.key, b.value), '{}')
      into errors from jsonb_each(v_bad) b;
      v_items := v_items || jsonb_build_object('id', v_item_id,
        'code', i.value -> 'code', 'name', trim(i.value ->> 'name'),
        'description', trim(i.value ->> 'description'), 'price', i.value -> 'price',
        'diet', i.value -> 'diet', 'allergens', i.value -> 'allergens',
        'allergensVerified', i.value -> 'allergensVerified', 'photo', i.value -> 'photo',
        'choices', v_groups);
    end loop;
    v_sections := v_sections || jsonb_build_object('id', s.value ->> 'id',
      'title', trim(s.value ->> 'title'), 'photo', s.value -> 'photo', 'items', v_items);
  end loop;
  content := jsonb_build_object('sections', v_sections);
end;
$$;
