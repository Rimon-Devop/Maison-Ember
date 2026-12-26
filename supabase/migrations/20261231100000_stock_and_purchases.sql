-- Phase 9: ingredients, recipes, the stock ledger, suppliers and purchases.
-- A balance changes only together with a line in the ledger. Accepting an order takes its stock.

-- ---------------------------------------------------------------------------
-- Tables

create table app.ingredients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  unit text not null check (unit in ('g', 'ml', 'each')),
  threshold numeric(12, 3) not null default 0 check (threshold >= 0),
  -- The sum of the ledger. private.move_stock is the only writer.
  balance numeric(12, 3) not null default 0 check (balance >= 0),
  archived_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
create unique index ingredients_name on app.ingredients (location_id, lower(name)) where archived_at is null;
create trigger ingredients_touch before update on app.ingredients
  for each row execute function private.touch_updated_at();

-- What one portion takes. Every change is a new version, so an old order keeps the one it used.
-- A version without lines says that the dish does not use tracked stock.
create table app.recipes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  menu_item_id uuid not null,
  number integer not null check (number > 0),
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, menu_item_id) references app.menu_items (org_id, location_id, id)
    on delete restrict,
  unique (menu_item_id, number),
  unique (org_id, location_id, id)
);
create table app.recipe_lines (
  recipe_id uuid not null,
  ingredient_id uuid not null,
  org_id uuid not null,
  location_id uuid not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  primary key (recipe_id, ingredient_id),
  foreign key (org_id, location_id, recipe_id) references app.recipes (org_id, location_id, id) on delete restrict,
  foreign key (org_id, location_id, ingredient_id) references app.ingredients (org_id, location_id, id)
    on delete restrict
);
create index recipe_lines_ingredient on app.recipe_lines (ingredient_id);
create trigger recipes_protect before update or delete on app.recipes
  for each row execute function private.protect_history();
create trigger recipe_lines_protect before update or delete on app.recipe_lines
  for each row execute function private.protect_history();

alter table app.menu_items
  -- The current recipe. Empty means that nobody has decided yet.
  add column recipe_id uuid,
  -- Not even one portion can be made. Kept up to date by private.mark_short.
  add column out_of_stock boolean not null default false,
  add foreign key (org_id, location_id, recipe_id) references app.recipes (org_id, location_id, id)
    on delete restrict;
grant select (out_of_stock) on app.menu_items to anon, authenticated;
alter table app.order_items
  add column recipe_id uuid,
  add foreign key (org_id, location_id, recipe_id) references app.recipes (org_id, location_id, id)
    on delete restrict;

create table app.suppliers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  name text not null check (char_length(name) between 1 and 80),
  email text,
  phone text,
  note text check (char_length(note) <= 500),
  active boolean not null default true,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (org_id, location_id) references app.locations (org_id, id) on delete restrict,
  unique (org_id, location_id, id)
);
create index suppliers_location on app.suppliers (location_id);
create trigger suppliers_touch before update on app.suppliers
  for each row execute function private.touch_updated_at();

create table app.purchases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  supplier_id uuid not null,
  reference text not null default private.new_reference(),
  status text not null default 'draft' check (status in ('draft', 'ordered', 'received', 'cancelled')),
  expected_on date,
  note text check (char_length(note) <= 500),
  currency text not null check (currency in ('GBP', 'EUR')),
  version integer not null default 1,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (org_id, location_id, supplier_id) references app.suppliers (org_id, location_id, id)
    on delete restrict,
  unique (location_id, reference),
  unique (org_id, location_id, id)
);
create index purchases_supplier on app.purchases (supplier_id);
create index purchases_recent on app.purchases (location_id, created_at);
create trigger purchases_touch before update on app.purchases
  for each row execute function private.touch_updated_at();
create table app.purchase_lines (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  purchase_id uuid not null,
  position smallint not null,
  ingredient_id uuid not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  -- What the whole line costs, if it is known.
  price_minor integer check (price_minor between 0 and 100000000),
  received numeric(12, 3) not null default 0,
  check (received between 0 and quantity),
  foreign key (org_id, location_id, purchase_id) references app.purchases (org_id, location_id, id)
    on delete restrict,
  foreign key (org_id, location_id, ingredient_id) references app.ingredients (org_id, location_id, id)
    on delete restrict,
  unique (purchase_id, ingredient_id)
);
create index purchase_lines_ingredient on app.purchase_lines (ingredient_id);
-- One delivery. What came is in the ledger, which points here.
create table app.receipts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  location_id uuid not null,
  purchase_id uuid not null,
  note text check (char_length(note) <= 300),
  received_by uuid,
  key_hash bytea not null unique,
  request_hash bytea not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, location_id, purchase_id) references app.purchases (org_id, location_id, id)
    on delete restrict,
  unique (org_id, location_id, id)
);
create index receipts_purchase on app.receipts (purchase_id);

create table app.stock_movements (
  id bigint generated always as identity primary key,
  org_id uuid not null,
  location_id uuid not null,
  ingredient_id uuid not null,
  kind text not null check (kind in ('receipt', 'sale', 'return', 'waste', 'count')),
  quantity numeric(12, 3) not null,
  balance_after numeric(12, 3) not null check (balance_after >= 0),
  order_id uuid,
  receipt_id uuid,
  reason text check (char_length(reason) between 1 and 200),
  actor_user_id uuid,
  key_hash bytea unique,
  created_at timestamptz not null default now(),
  check (case kind when 'receipt' then quantity > 0 when 'return' then quantity > 0
    when 'sale' then quantity < 0 when 'waste' then quantity < 0 else true end),
  check ((kind = 'receipt') = (receipt_id is not null)),
  check (kind not in ('sale', 'return') or order_id is not null),
  check (kind not in ('waste', 'count') or reason is not null),
  foreign key (org_id, location_id, ingredient_id) references app.ingredients (org_id, location_id, id)
    on delete restrict,
  foreign key (org_id, location_id, order_id) references app.orders (org_id, location_id, id) on delete restrict,
  foreign key (org_id, location_id, receipt_id) references app.receipts (org_id, location_id, id) on delete restrict
);
-- An order takes each ingredient once, gives it back at most once and wastes it at most once.
create unique index stock_movements_order on app.stock_movements (order_id, ingredient_id, kind)
  where order_id is not null;
create unique index stock_movements_receipt on app.stock_movements (receipt_id, ingredient_id)
  where receipt_id is not null;
create index stock_movements_ingredient on app.stock_movements (ingredient_id, id);
create index stock_movements_location on app.stock_movements (location_id, id);
create trigger stock_movements_protect before update or delete on app.stock_movements
  for each row execute function private.protect_history();
create trigger stock_movements_no_truncate before truncate on app.stock_movements
  for each statement execute function private.protect_history();

alter table app.ingredients enable row level security;
alter table app.recipes enable row level security;
alter table app.recipe_lines enable row level security;
alter table app.suppliers enable row level security;
alter table app.purchases enable row level security;
alter table app.purchase_lines enable row level security;
alter table app.receipts enable row level security;
alter table app.stock_movements enable row level security;

-- ---------------------------------------------------------------------------
-- Quantities and balances

-- Turns 1.5 kg into 1500 g. Empty for a wrong unit, more than three decimals, or an odd size.
create function private.base_quantity(p_quantity numeric, p_unit text, p_base text) returns numeric
language sql immutable set search_path = '' as $$
  select x from (select p_quantity * case
      when p_unit = p_base then 1
      when (p_unit, p_base) in (('kg', 'g'), ('l', 'ml')) then 1000 end as x) q
  where x between 0 and 10000000 and x = round(x, 3) and (p_base <> 'each' or x = trunc(x));
$$;
create function private.quantity_text(p_quantity numeric, p_base text) returns text
language sql immutable set search_path = '' as $$
  select case when p_base = 'each' then trim_scale(p_quantity)::text
    when p_quantity >= 1000 then trim_scale(round(p_quantity / 1000, 3)) || case p_base when 'g' then ' kg' else ' l' end
    else trim_scale(p_quantity) || ' ' || p_base end;
$$;

-- How many portions the stock allows. Empty for a dish that does not use tracked stock.
create function private.portions_left(p_menu_item_id uuid) returns integer
language sql stable set search_path = '' as $$
  select min(least(floor(i.balance / r.quantity), 100000))::integer
  from app.menu_items m join app.recipe_lines r on r.recipe_id = m.recipe_id
  join app.ingredients i on i.id = r.ingredient_id
  where m.id = p_menu_item_id;
$$;
create function private.mark_short(p_ingredient_id uuid) returns void
language sql volatile set search_path = '' as $$
  update app.menu_items m set out_of_stock = not m.out_of_stock
  from app.recipe_lines r
  where r.ingredient_id = p_ingredient_id and m.recipe_id = r.recipe_id
    and m.out_of_stock <> (private.portions_left(m.id) = 0);
$$;

create function private.move_stock(
  p_ingredient_id uuid, p_kind text, p_quantity numeric, p_reason text default null,
  p_order_id uuid default null, p_receipt_id uuid default null, p_key_hash bytea default null
) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.ingredients;
begin
  select * into v_row from app.ingredients where id = p_ingredient_id for update;
  if v_row.balance + p_quantity < 0 then
    perform private.fail(409, 'out_of_stock', format('Not enough %s: %s needed, %s left.', v_row.name,
      private.quantity_text(-p_quantity, v_row.unit), private.quantity_text(v_row.balance, v_row.unit)));
  end if;
  update app.ingredients set balance = balance + p_quantity where id = p_ingredient_id returning * into v_row;
  insert into app.stock_movements (org_id, location_id, ingredient_id, kind, quantity, balance_after, reason,
    order_id, receipt_id, actor_user_id, key_hash)
  values (v_row.org_id, v_row.location_id, v_row.id, p_kind, p_quantity, v_row.balance, p_reason,
    p_order_id, p_receipt_id, auth.uid(), p_key_hash);
  perform private.mark_short(p_ingredient_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Orders and stock

-- Takes what the order needs, in one fixed order so that two orders never wait for each other.
create function private.take_stock(p_order_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_need record;
begin
  update app.order_items i set recipe_id = m.recipe_id
  from app.menu_items m where i.order_id = p_order_id and m.id = i.menu_item_id;
  for v_need in select r.ingredient_id, sum(r.quantity * i.quantity) as quantity
    from app.order_items i join app.recipe_lines r on r.recipe_id = i.recipe_id
    where i.order_id = p_order_id group by 1 order by 1 loop
    perform private.move_stock(v_need.ingredient_id, 'sale', -v_need.quantity, null, p_order_id);
  end loop;
end;
$$;
-- Before cooking the ingredients go back. After that they are gone, and count as waste, not as sold.
create function private.return_stock(p_order_id uuid, p_wasted boolean) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_taken record;
begin
  for v_taken in select ingredient_id, -quantity as quantity from app.stock_movements
    where order_id = p_order_id and kind = 'sale' order by 1 loop
    perform private.move_stock(v_taken.ingredient_id, 'return', v_taken.quantity, null, p_order_id);
    if p_wasted then
      perform private.move_stock(v_taken.ingredient_id, 'waste', -v_taken.quantity,
        'Cancelled after cooking began', p_order_id);
    end if;
  end loop;
end;
$$;

alter function private.after_order_status(app.orders, app.order_status) rename to after_order_kitchen;
create function private.after_order_status(p_row app.orders, p_from app.order_status) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if p_row.status = 'accepted' then
    perform private.take_stock(p_row.id);
  elsif p_row.status = 'cancelled' and p_from in ('accepted', 'preparing') then
    perform private.return_stock(p_row.id, p_from = 'preparing');
  end if;
  perform private.after_order_kitchen(p_row, p_from);
end;
$$;

-- As before, and it also looks at the stock.
create or replace function private.price_order(p_location app.locations, p_lines jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  c_id constant text := '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  v_menu jsonb;
  v_number integer;
  v_line record;
  v_item jsonb;
  v_group jsonb;
  v_picked jsonb;
  v_known integer;
  v_unit bigint;
  v_problem text;
  v_lines jsonb := '[]';
  v_problems jsonb := '[]';
  v_totals bigint[] := '{}';
  v_taxes bigint[];
  v_sum bigint;
  v_tax bigint;
  v_note text;
  v_answer jsonb;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 30
    or pg_column_size(p_lines) > 30000 then
    perform private.fail(400, 'invalid', 'An order has between 1 and 30 lines.');
  end if;
  select v.content, v.number into v_menu, v_number from app.documents d
  join app.document_versions v on v.document_id = d.id and v.number = d.published_number
  where d.location_id = p_location.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en';

  for v_line in select x.value, x.ordinality - 1 as n from jsonb_array_elements(p_lines) with ordinality x loop
    v_note := nullif(trim(v_line.value ->> 'note'), '');
    if jsonb_typeof(v_line.value) <> 'object' or coalesce(v_line.value ->> 'itemId', '') !~ c_id
      or not private.whole_number(v_line.value -> 'quantity', 1, 20)
      or jsonb_typeof(v_line.value -> 'options') is distinct from 'array'
      or jsonb_array_length(v_line.value -> 'options') > 72
      or exists (select 1 from jsonb_array_elements(v_line.value -> 'options') o where jsonb_typeof(o) <> 'string')
      or (v_note is not null and not private.is_text(v_note, 1, 120)) then
      perform private.fail(400, 'invalid', 'This order could not be read. Remove the line and add it again.');
    end if;
    select i into v_item from jsonb_path_query(v_menu, '$.sections[*].items[*]') i
    where i ->> 'id' = v_line.value ->> 'itemId';
    v_problem := null;
    v_picked := '[]';
    if v_item is null then
      v_problem := 'gone';
    elsif not exists (select 1 from app.menu_items m where m.id = (v_item ->> 'id')::uuid
      and m.location_id = p_location.id and m.on_menu and not m.sold_out and not m.out_of_stock) then
      v_problem := 'sold_out';
    else
      v_unit := (v_item ->> 'price')::bigint;
      for v_group in select g from jsonb_array_elements(v_item -> 'choices') g loop
        select coalesce(jsonb_agg(jsonb_build_object('id', o ->> 'id', 'choice', v_group ->> 'name',
            'name', o ->> 'name', 'price', o -> 'price')), '[]'),
          coalesce(sum((o ->> 'price')::bigint), 0), count(*)
        into v_answer, v_sum, v_known
        from jsonb_array_elements(v_group -> 'options') o where v_line.value -> 'options' ? (o ->> 'id');
        if v_known not between (v_group ->> 'min')::integer and (v_group ->> 'max')::integer then
          v_problem := 'choices';
        end if;
        v_picked := v_picked || v_answer;
        v_unit := v_unit + v_sum;
      end loop;
      -- An unknown option or the same one twice.
      if jsonb_array_length(v_picked) <> jsonb_array_length(v_line.value -> 'options') then
        v_problem := 'choices';
      elsif v_problem is null
        and private.portions_left((v_item ->> 'id')::uuid) < (v_line.value ->> 'quantity')::integer then
        v_problem := 'not_enough';
      end if;
    end if;
    if v_problem is not null then
      v_problems := v_problems || jsonb_build_object('line', v_line.n, 'reason', v_problem, 'name', v_item ->> 'name');
    else
      v_totals := v_totals || v_unit * (v_line.value ->> 'quantity')::integer;
      v_lines := v_lines || jsonb_build_object('itemId', v_item ->> 'id', 'code', v_item ->> 'code',
        'name', v_item ->> 'name', 'options', v_picked, 'quantity', v_line.value -> 'quantity',
        'unit', v_unit, 'total', v_unit * (v_line.value ->> 'quantity')::integer, 'note', v_note);
    end if;
  end loop;

  if v_problems <> '[]' then
    return jsonb_build_object('currency', p_location.currency, 'problems', v_problems, 'lines', '[]'::jsonb,
      'quote', null);
  end if;
  v_sum := (select sum(x) from unnest(v_totals) x);
  if v_sum > 1000000 then
    perform private.fail(400, 'invalid', 'This order is too large to place online.');
  end if;
  v_tax := private.tax_within(v_sum, p_location.tax_rate);
  v_taxes := private.share(v_tax, v_totals);
  select jsonb_agg(l.value || jsonb_build_object('discount', 0, 'tax', v_taxes[l.ordinality]) order by l.ordinality)
  into v_lines from jsonb_array_elements(v_lines) with ordinality l;
  v_answer := jsonb_build_object('currency', p_location.currency, 'problems', '[]'::jsonb, 'lines', v_lines,
    'menuVersion', v_number, 'taxRate', p_location.tax_rate, 'subtotal', v_sum, 'discount', 0,
    'tax', v_tax, 'total', v_sum);
  -- A fingerprint of everything the guest saw. Placing the order prices it again and compares.
  return v_answer || jsonb_build_object('quote', encode(sha256(convert_to(
    p_location.id || (v_answer - 'menuVersion')::text, 'UTF8')), 'hex'));
end;
$$;

create or replace view api.public_documents with (security_invoker = true) as
  select d.kind::text as kind, d.key, d.locale, l.slug as location_slug, l.currency,
    v.number, v.published_at, v.content,
    case when d.kind = 'menu' then array(select m.id from app.menu_items m
      where m.location_id = d.location_id and m.on_menu and (m.sold_out or m.out_of_stock) order by m.id)
      end as sold_out
  from app.documents d
  join app.document_versions v on v.document_id = d.id and v.number = d.published_number
  left join app.locations l on l.id = d.location_id
  where private.is_public_org(d.org_id)
    and (d.location_id is null or private.is_public_location(d.location_id));

create or replace function api.order_menu(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_location app.locations := private.require_orderable(p_location_id);
begin
  return jsonb_build_object('id', v_location.id, 'slug', v_location.slug, 'city', v_location.city,
    'restaurant', v_location.name, 'currency', v_location.currency, 'timeZone', v_location.time_zone,
    'takesOrders', v_location.takes_orders, 'leadMinutes', v_location.pickup_lead_minutes,
    'demo', not private.is_public_org(v_location.org_id),
    'sections', coalesce((select v.content -> 'sections' from app.documents d
      join app.document_versions v on v.document_id = d.id and v.number = d.published_number
      where d.location_id = v_location.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en'), '[]'),
    'soldOut', (select coalesce(jsonb_agg(m.code), '[]') from app.menu_items m
      where m.location_id = v_location.id and (m.sold_out or m.out_of_stock)));
end;
$$;

create or replace function api.get_till_menu(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'orders.write');
  return (select jsonb_build_object('id', l.id, 'slug', l.slug, 'city', l.city, 'restaurant', l.name,
      'currency', l.currency, 'timeZone', l.time_zone, 'takesOrders', l.takes_orders,
      'leadMinutes', l.pickup_lead_minutes, 'demo', not private.is_public_org(l.org_id),
      'sections', coalesce((select v.content -> 'sections' from app.documents d
        join app.document_versions v on v.document_id = d.id and v.number = d.published_number
        where d.location_id = l.id and d.kind = 'menu' and d.key = 'menu' and d.locale = 'en'), '[]'),
      'soldOut', (select coalesce(jsonb_agg(m.code), '[]') from app.menu_items m
        where m.location_id = l.id and (m.sold_out or m.out_of_stock)))
    from app.locations l where l.id = p_location_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff functions. Every change takes the restaurant's lock first, as orders do.

create function private.require_ingredient(p_ingredient_id uuid, p_capability text) returns app.ingredients
language plpgsql stable set search_path = '' as $$
declare
  v_row app.ingredients;
begin
  perform private.require_user();
  select * into v_row from app.ingredients where id = p_ingredient_id
    and location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This ingredient was not found.');
  end if;
  perform private.require_branch(v_row.location_id, p_capability);
  return v_row;
end;
$$;

-- Checks a list of {ingredientId, quantity, unit}. Errors carry the number of the line.
create function private.quantity_errors(p_location_id uuid, p_lines jsonb, p_max integer) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > p_max
    or pg_column_size(p_lines) > 20000
    or exists (select 1 from jsonb_array_elements(p_lines) x where jsonb_typeof(x) <> 'object') then
    perform private.fail(400, 'invalid', format('A list holds up to %s ingredients.', p_max));
  end if;
  return (select coalesce(jsonb_object_agg(e.field, e.message), '{}') from (
    select case when i.id is null or e.twice then 'ingredient' else 'quantity' end || e.n as field,
      case when i.id is null then 'Choose an ingredient.' when e.twice then 'This ingredient is listed twice.'
        else 'Enter an amount above zero in ' || case i.unit when 'each' then 'whole pieces.' when 'g' then 'g or kg.'
          else 'ml or l.' end end as message
    from (select x.value, x.ordinality - 1 as n,
        count(*) over (partition by x.value ->> 'ingredientId') > 1 as twice,
        case when jsonb_typeof(x.value -> 'quantity') = 'number' then (x.value ->> 'quantity')::numeric end as quantity
      from jsonb_array_elements(p_lines) with ordinality x) e
    left join app.ingredients i on i.id::text = e.value ->> 'ingredientId' and i.location_id = p_location_id
      and i.archived_at is null
    where i.id is null or e.twice or coalesce(private.base_quantity(e.quantity, e.value ->> 'unit', i.unit), 0) = 0) e);
end;
$$;
create function private.quantity_lines(p_lines jsonb) returns table (place smallint, ingredient_id uuid, quantity numeric)
language sql stable set search_path = '' as $$
  select (x.ordinality - 1)::smallint, i.id,
    private.base_quantity((x.value ->> 'quantity')::numeric, x.value ->> 'unit', i.unit)
  from jsonb_array_elements(p_lines) with ordinality x
  join app.ingredients i on i.id = (x.value ->> 'ingredientId')::uuid;
$$;

create function api.get_stock(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'stock_reports.read');
  return jsonb_build_object(
    'ingredients', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'unit', i.unit,
        'threshold', i.threshold, 'balance', i.balance, 'version', i.version,
        'low', i.balance <= i.threshold, 'archived', i.archived_at is not null,
        'fixedUnit', exists (select 1 from app.stock_movements where ingredient_id = i.id)
          or exists (select 1 from app.recipe_lines where ingredient_id = i.id)
          or exists (select 1 from app.purchase_lines where ingredient_id = i.id),
        'sold', coalesce(u.sold, 0), 'wasted', coalesce(u.wasted, 0),
        'coming', (select coalesce(sum(l.quantity - l.received), 0) from app.purchase_lines l
          join app.purchases p on p.id = l.purchase_id and p.status = 'ordered' where l.ingredient_id = i.id))
        order by lower(i.name)), '[]')
      from app.ingredients i
      left join (select ingredient_id, -sum(quantity) filter (where kind in ('sale', 'return')) as sold,
          -sum(quantity) filter (where kind = 'waste') as wasted
        from app.stock_movements where location_id = p_location_id and created_at > now() - interval '30 days'
        group by 1) u on u.ingredient_id = i.id
      where i.location_id = p_location_id),
    'dishes', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'name', m.name,
        'number', coalesce(r.number, 0), 'portions', private.portions_left(m.id),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('ingredientId', l.ingredient_id,
            'quantity', l.quantity) order by i.name), '[]')
          from app.recipe_lines l join app.ingredients i on i.id = l.ingredient_id where l.recipe_id = r.id))
        order by m.code), '[]')
      from app.menu_items m left join app.recipes r on r.id = m.recipe_id
      where m.location_id = p_location_id and m.on_menu));
end;
$$;

create function api.save_ingredient(
  p_location_id uuid, p_ingredient_id uuid, p_version integer, p_name text, p_unit text, p_threshold numeric,
  p_archived boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'stock.write');
  v_row app.ingredients;
  v_name text := trim(p_name);
  v_archived boolean := coalesce(p_archived, false);
begin
  perform private.lock_bookings(p_location_id);
  if p_ingredient_id is not null then
    select * into v_row from app.ingredients where id = p_ingredient_id and location_id = p_location_id for update;
    if v_row.id is null then
      perform private.fail(404, 'not_found', 'This ingredient was not found.');
    elsif v_row.version is distinct from p_version then
      perform private.fail(409, 'changed_elsewhere', 'Someone else changed this ingredient. Check it again.');
    elsif v_row.unit <> p_unit and (exists (select 1 from app.stock_movements where ingredient_id = v_row.id)
      or exists (select 1 from app.recipe_lines where ingredient_id = v_row.id)
      or exists (select 1 from app.purchase_lines where ingredient_id = v_row.id)) then
      perform private.fail(409, 'not_allowed', 'The unit is in use already, so it cannot change.');
    elsif v_archived and exists (select 1 from app.recipe_lines r join app.menu_items m on m.recipe_id = r.recipe_id
      where r.ingredient_id = v_row.id and m.on_menu) then
      perform private.fail(409, 'not_allowed', 'A dish on the menu uses this ingredient. Change its recipe first.');
    end if;
  elsif (select count(*) from app.ingredients where location_id = p_location_id) >= 300 then
    perform private.fail(409, 'limit_reached', 'A restaurant holds up to 300 ingredients.');
  end if;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'name', case when not coalesce(private.is_text(v_name, 1, 80), false) then 'Enter a name of up to 80 characters.'
      when not v_archived and exists (select 1 from app.ingredients where location_id = p_location_id
        and lower(name) = lower(v_name) and archived_at is null and id is distinct from p_ingredient_id)
        then 'This name is used already.' end,
    'unit', case when p_unit is null or p_unit not in ('g', 'ml', 'each') then 'Choose a unit.' end,
    'threshold', case when p_unit in ('g', 'ml', 'each') and private.base_quantity(p_threshold, p_unit, p_unit) is null
      then 'Enter an amount, such as 500.' end)));
  perform private.count_demo_write(v_org);
  if v_row.id is null then
    insert into app.ingredients (org_id, location_id, name, unit, threshold)
    values (v_org, p_location_id, v_name, p_unit, p_threshold) returning * into v_row;
  else
    update app.ingredients set name = v_name, unit = p_unit, threshold = p_threshold, version = version + 1,
      archived_at = case when v_archived then coalesce(archived_at, now()) end
    where id = v_row.id returning * into v_row;
  end if;
  return v_row.id;
end;
$$;

-- Waste takes an amount away. A count says what is really there, and the ledger records the difference.
create function api.adjust_stock(
  p_ingredient_id uuid, p_kind text, p_quantity numeric, p_unit text, p_reason text, p_key uuid
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.ingredients := private.require_ingredient(p_ingredient_id, 'stock.write');
  v_quantity numeric := private.base_quantity(p_quantity, p_unit, v_row.unit);
  v_reason text := trim(p_reason);
  v_key bytea := private.keyed_hash('stock:' || p_key);
  v_seen app.stock_movements;
begin
  if p_key is null or p_kind is null or p_kind not in ('waste', 'count') then
    perform private.fail(400, 'invalid', 'Choose waste or a count.');
  end if;
  perform private.lock_bookings(v_row.location_id);
  select * into v_seen from app.stock_movements where key_hash = v_key;
  if found then
    if (v_seen.ingredient_id, v_seen.kind, v_seen.reason) is distinct from (p_ingredient_id, p_kind, v_reason)
      or v_quantity is distinct from (case p_kind when 'waste' then -v_seen.quantity else v_seen.balance_after end) then
      perform private.fail(409, 'not_allowed', 'This change was already recorded. Reload the page.');
    end if;
    return;
  end if;
  select * into v_row from app.ingredients where id = p_ingredient_id for update;
  perform private.fail_fields(jsonb_strip_nulls(jsonb_build_object(
    'quantity', case when v_quantity is null or (p_kind = 'waste' and v_quantity = 0)
      then 'Enter an amount in ' || case v_row.unit when 'each' then 'whole pieces.' when 'g' then 'g or kg.' else 'ml or l.' end
      when p_kind = 'waste' and v_quantity > v_row.balance then format('Only %s is left.',
        private.quantity_text(v_row.balance, v_row.unit)) end,
    'reason', case when not coalesce(private.is_text(v_reason, 1, 200), false)
      then 'Give a reason of up to 200 characters.' end)));
  perform private.count_demo_write(v_row.org_id);
  perform private.move_stock(p_ingredient_id, p_kind,
    case p_kind when 'waste' then -v_quantity else v_quantity - v_row.balance end, v_reason, p_key_hash => v_key);
  perform private.audit(v_row.org_id, v_row.location_id, 'stock.' || case p_kind when 'waste' then 'wasted' else 'counted' end,
    'ingredient', v_row.id, jsonb_build_object('name', v_row.name));
end;
$$;

create function api.list_movements(p_location_id uuid, p_ingredient_id uuid, p_before bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'stock_reports.read');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'ingredient', i.name, 'unit', i.unit,
      'kind', m.kind, 'quantity', m.quantity, 'balance', m.balance_after, 'reason', m.reason, 'at', m.created_at,
      'actor', private.actor_name(m.org_id, case when m.actor_user_id is null then 'system' else 'staff' end,
        m.actor_user_id),
      'order', (select reference from app.orders where id = m.order_id),
      'purchase', (select p.reference from app.receipts r join app.purchases p on p.id = r.purchase_id
        where r.id = m.receipt_id)) order by m.id desc), '[]')
    from (select * from app.stock_movements where location_id = p_location_id
      and (p_ingredient_id is null or ingredient_id = p_ingredient_id) and (p_before is null or id < p_before)
      order by id desc limit 50) m join app.ingredients i on i.id = m.ingredient_id);
end;
$$;

-- p_lines is a list of {ingredientId, quantity, unit}. An empty list means: does not use tracked stock.
create function api.save_recipe(p_location_id uuid, p_item_id uuid, p_number integer, p_lines jsonb) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'stock.write');
  v_item app.menu_items;
  v_number integer;
  v_errors jsonb;
  v_id uuid;
begin
  perform private.lock_bookings(p_location_id);
  select * into v_item from app.menu_items where id = p_item_id and location_id = p_location_id and on_menu
  for update;
  if v_item.id is null then
    perform private.fail(404, 'not_found', 'This dish is not on the published menu.');
  end if;
  v_number := coalesce((select number from app.recipes where id = v_item.recipe_id), 0);
  if v_number is distinct from p_number then
    perform private.fail(409, 'changed_elsewhere', 'Someone else changed this recipe. Check it again.');
  end if;
  v_errors := private.quantity_errors(p_location_id, p_lines, 40);
  perform private.fail_fields(v_errors);
  perform private.count_demo_write(v_org);
  insert into app.recipes (org_id, location_id, menu_item_id, number, created_by)
  values (v_org, p_location_id, p_item_id, v_number + 1, auth.uid()) returning id into v_id;
  insert into app.recipe_lines (recipe_id, ingredient_id, org_id, location_id, quantity)
  select v_id, l.ingredient_id, v_org, p_location_id, l.quantity from private.quantity_lines(p_lines) l;
  update app.menu_items set recipe_id = v_id where id = p_item_id;
  update app.menu_items set out_of_stock = coalesce(private.portions_left(id) = 0, false) where id = p_item_id;
  perform private.audit(v_org, p_location_id, 'stock.recipe_saved', 'menu_item', p_item_id,
    jsonb_build_object('name', v_item.name, 'number', v_number + 1));
end;
$$;

-- ---------------------------------------------------------------------------
-- Suppliers and purchases. Nothing is sent to anyone.

create function private.purchase_json(p_row app.purchases) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p_row.id, 'reference', p_row.reference, 'status', p_row.status,
    'version', p_row.version, 'supplierId', p_row.supplier_id,
    'supplier', (select name from app.suppliers where id = p_row.supplier_id),
    'expectedOn', p_row.expected_on, 'note', p_row.note, 'currency', p_row.currency, 'createdAt', p_row.created_at,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'ingredientId', l.ingredient_id, 'name', i.name,
        'unit', i.unit, 'quantity', l.quantity, 'price', l.price_minor, 'received', l.received) order by l.position), '[]')
      from app.purchase_lines l join app.ingredients i on i.id = l.ingredient_id where l.purchase_id = p_row.id),
    'receipts', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at, 'note', r.note,
        'actor', private.actor_name(r.org_id, case when r.received_by is null then 'system' else 'staff' end, r.received_by),
        'lines', (select jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'quantity', m.quantity) order by i.name)
          from app.stock_movements m join app.ingredients i on i.id = m.ingredient_id where m.receipt_id = r.id))
        order by r.created_at desc), '[]')
      from app.receipts r where r.purchase_id = p_row.id));
$$;

create function api.get_purchases(p_location_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_branch(p_location_id, 'stock.write');
  return jsonb_build_object(
    'suppliers', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'email', email,
        'phone', phone, 'note', note, 'active', active, 'version', version) order by lower(name)), '[]')
      from app.suppliers where location_id = p_location_id),
    'purchases', (select coalesce(jsonb_agg(private.purchase_json(p) order by p.created_at desc, p.id), '[]')
      from (select * from app.purchases where location_id = p_location_id
        order by (status in ('draft', 'ordered')) desc, created_at desc limit 100) p));
end;
$$;

create function api.save_supplier(
  p_location_id uuid, p_supplier_id uuid, p_version integer, p_name text, p_email text, p_phone text, p_note text,
  p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'stock.write');
  v_name text := trim(p_name);
  v_email text := nullif(trim(p_email), '');
  v_phone text := nullif(trim(p_phone), '');
  v_note text := nullif(trim(p_note), '');
  v_row app.suppliers;
begin
  perform private.lock_bookings(p_location_id);
  if p_supplier_id is not null then
    select * into v_row from app.suppliers where id = p_supplier_id and location_id = p_location_id for update;
    if v_row.id is null then
      perform private.fail(404, 'not_found', 'This supplier was not found.');
    elsif v_row.version is distinct from p_version then
      perform private.fail(409, 'changed_elsewhere', 'Someone else changed this supplier. Check it again.');
    end if;
  elsif (select count(*) from app.suppliers where location_id = p_location_id) >= 100 then
    perform private.fail(409, 'limit_reached', 'A restaurant holds up to 100 suppliers.');
  end if;
  perform private.fail_fields(private.contact_errors(v_name, v_email, v_phone, false) || jsonb_strip_nulls(
    jsonb_build_object('note', case when v_note is not null and not private.is_long_text(v_note, 1, 500)
      then 'Keep the note under 500 characters.' end)));
  perform private.count_demo_write(v_org);
  if v_row.id is null then
    insert into app.suppliers (org_id, location_id, name, email, phone, note)
    values (v_org, p_location_id, v_name, v_email, v_phone, v_note) returning * into v_row;
  else
    update app.suppliers set name = v_name, email = v_email, phone = v_phone, note = v_note,
      active = coalesce(p_active, true), version = version + 1 where id = v_row.id;
  end if;
  return v_row.id;
end;
$$;

create function private.lock_purchase(p_purchase_id uuid, p_version integer) returns app.purchases
language plpgsql volatile set search_path = '' as $$
declare
  v_row app.purchases;
begin
  perform private.require_user();
  select * into v_row from app.purchases where id = p_purchase_id
    and location_id in (select location_id from private.my_branches());
  if v_row.id is null then
    perform private.fail(404, 'not_found', 'This purchase was not found.');
  end if;
  perform private.require_branch(v_row.location_id, 'stock.write');
  perform private.lock_bookings(v_row.location_id);
  select * into v_row from app.purchases where id = p_purchase_id for update;
  if p_version is not null and v_row.version <> p_version then
    perform private.fail(409, 'changed_elsewhere', 'Someone else changed this purchase. Check it again.');
  end if;
  return v_row;
end;
$$;

-- p_lines is a list of {ingredientId, quantity, unit, price}. Only a draft can be edited.
create function api.save_purchase(
  p_location_id uuid, p_purchase_id uuid, p_version integer, p_supplier_id uuid, p_expected_on date, p_note text,
  p_lines jsonb
) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid := private.require_branch(p_location_id, 'stock.write');
  v_note text := nullif(trim(p_note), '');
  v_row app.purchases;
  v_errors jsonb;
begin
  if p_purchase_id is null then
    perform private.lock_bookings(p_location_id);
  else
    v_row := private.lock_purchase(p_purchase_id, coalesce(p_version, 0));
    if v_row.location_id <> p_location_id then
      perform private.fail(404, 'not_found', 'This purchase was not found.');
    elsif v_row.status <> 'draft' then
      perform private.fail(409, 'not_allowed', 'Only a draft can be edited.');
    end if;
  end if;
  v_errors := private.quantity_errors(p_location_id, p_lines, 60);
  if v_errors = '{}' then
    v_errors := (select coalesce(jsonb_object_agg('price' || (x.ordinality - 1), 'Enter a price, or leave it empty.'), '{}')
      from jsonb_array_elements(p_lines) with ordinality x
      where coalesce(jsonb_typeof(x.value -> 'price'), 'null') <> 'null'
        and not private.whole_number(x.value -> 'price', 0, 100000000));
  end if;
  perform private.fail_fields(v_errors || jsonb_strip_nulls(jsonb_build_object(
    'supplier', case when not exists (select 1 from app.suppliers where id = p_supplier_id
      and location_id = p_location_id and active) then 'Choose a supplier.' end,
    'lines', case when jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) = 0
      then 'Add at least one ingredient.' end,
    'expectedOn', case when p_expected_on not between current_date - 1 and current_date + 366
      then 'Choose a day within the next year.' end,
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 500)
      then 'Keep the note under 500 characters.' end)));
  perform private.count_demo_write(v_org);
  if v_row.id is null then
    insert into app.purchases (org_id, location_id, supplier_id, expected_on, note, currency, created_by)
    select v_org, p_location_id, p_supplier_id, p_expected_on, v_note, currency, auth.uid()
    from app.locations where id = p_location_id returning * into v_row;
  else
    update app.purchases set supplier_id = p_supplier_id, expected_on = p_expected_on, note = v_note,
      version = version + 1 where id = v_row.id;
    delete from app.purchase_lines where purchase_id = v_row.id;
  end if;
  insert into app.purchase_lines (org_id, location_id, purchase_id, position, ingredient_id, quantity, price_minor)
  select v_org, p_location_id, v_row.id, l.place, l.ingredient_id, l.quantity,
    (p_lines -> l.place::integer ->> 'price')::integer
  from private.quantity_lines(p_lines) l;
  return v_row.id;
end;
$$;

create function api.set_purchase_status(p_purchase_id uuid, p_version integer, p_status text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.purchases := private.lock_purchase(p_purchase_id, coalesce(p_version, 0));
  v_status text := p_status;
begin
  if (v_row.status, p_status) not in (('draft', 'ordered'), ('draft', 'cancelled'), ('ordered', 'cancelled'))
    or p_status is null then
    perform private.fail(409, 'not_allowed', 'This purchase cannot change that way.');
  end if;
  -- Part of it has come, so it ends as received and the rest is no longer expected.
  if p_status = 'cancelled' and exists (select 1 from app.receipts where purchase_id = v_row.id) then
    v_status := 'received';
  end if;
  perform private.count_demo_write(v_row.org_id);
  update app.purchases set status = v_status, version = version + 1 where id = v_row.id;
  perform private.audit(v_row.org_id, v_row.location_id, 'stock.purchase_' || p_status, 'purchase', v_row.id,
    jsonb_build_object('reference', v_row.reference));
end;
$$;

-- p_lines is a list of {lineId, quantity} in the ingredient's own unit. It can come in several deliveries.
create function api.receive_purchase(p_purchase_id uuid, p_lines jsonb, p_note text, p_key uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row app.purchases := private.lock_purchase(p_purchase_id, null);
  v_note text := nullif(trim(p_note), '');
  v_request bytea := private.keyed_hash(jsonb_build_array(p_purchase_id, p_lines, v_note)::text);
  v_seen app.receipts;
  v_errors jsonb := '{}';
  v_line record;
  v_id uuid;
begin
  if p_key is null then
    perform private.fail(400, 'invalid', 'Reload the page and try again.');
  end if;
  select * into v_seen from app.receipts where key_hash = private.keyed_hash('receipt:' || p_key);
  if found then
    if v_seen.request_hash <> v_request then
      perform private.fail(409, 'not_allowed', 'This delivery was already recorded. Reload the page.');
    end if;
    return;
  end if;
  if v_row.status <> 'ordered' then
    perform private.fail(409, 'not_allowed', 'Only a purchase that was ordered can be received.');
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 60
    or exists (select 1 from jsonb_array_elements(p_lines) x where jsonb_typeof(x) <> 'object'
      or coalesce(jsonb_typeof(x -> 'quantity'), '') <> 'number'
      or not exists (select 1 from app.purchase_lines l where l.purchase_id = v_row.id and l.id::text = x ->> 'lineId'))
    or (select count(*) <> count(distinct x ->> 'lineId') from jsonb_array_elements(p_lines) x) then
    perform private.fail(400, 'invalid', 'Enter what was delivered.');
  end if;
  for v_line in select l.*, i.unit, (x.value ->> 'quantity')::numeric as came
    from jsonb_array_elements(p_lines) x join app.purchase_lines l on l.id::text = x.value ->> 'lineId'
    join app.ingredients i on i.id = l.ingredient_id loop
    if coalesce(private.base_quantity(v_line.came, v_line.unit, v_line.unit), 0) = 0 then
      v_errors := v_errors || jsonb_build_object(v_line.id::text, 'Enter an amount above zero.');
    elsif v_line.came > v_line.quantity - v_line.received then
      v_errors := v_errors || jsonb_build_object(v_line.id::text, format('Only %s is still expected.',
        private.quantity_text(v_line.quantity - v_line.received, v_line.unit)));
    end if;
  end loop;
  perform private.fail_fields(v_errors || jsonb_strip_nulls(jsonb_build_object(
    'note', case when v_note is not null and not private.is_long_text(v_note, 1, 300)
      then 'Keep the note under 300 characters.' end)));
  perform private.count_demo_write(v_row.org_id);
  insert into app.receipts (org_id, location_id, purchase_id, note, received_by, key_hash, request_hash)
  values (v_row.org_id, v_row.location_id, v_row.id, v_note, auth.uid(), private.keyed_hash('receipt:' || p_key), v_request)
  returning id into v_id;
  for v_line in select l.id, l.ingredient_id, (x.value ->> 'quantity')::numeric as came
    from jsonb_array_elements(p_lines) x join app.purchase_lines l on l.id::text = x.value ->> 'lineId'
    order by l.ingredient_id loop
    update app.purchase_lines set received = received + v_line.came where id = v_line.id;
    perform private.move_stock(v_line.ingredient_id, 'receipt', v_line.came, null, p_receipt_id => v_id);
  end loop;
  update app.purchases set version = version + 1, status = case when exists (select 1 from app.purchase_lines
    where purchase_id = v_row.id and received < quantity) then 'ordered' else 'received' end
  where id = v_row.id;
  perform private.audit(v_row.org_id, v_row.location_id, 'stock.received', 'purchase', v_row.id,
    jsonb_build_object('reference', v_row.reference));
end;
$$;

grant execute on function
  api.get_stock(uuid), api.save_ingredient(uuid, uuid, integer, text, text, numeric, boolean),
  api.adjust_stock(uuid, text, numeric, text, text, uuid), api.list_movements(uuid, uuid, bigint),
  api.save_recipe(uuid, uuid, integer, jsonb), api.get_purchases(uuid),
  api.save_supplier(uuid, uuid, integer, text, text, text, text, boolean),
  api.save_purchase(uuid, uuid, integer, uuid, date, text, jsonb),
  api.set_purchase_status(uuid, integer, text), api.receive_purchase(uuid, jsonb, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Demos

-- Copies the sample stock. Balances start from the first count, whatever happened to the original since.
create function private.fill_demo_stock(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_source uuid;
  v_row record;
  v_recipe uuid;
  v_purchase app.purchases;
begin
  select id into v_source from app.organizations where kind = 'portfolio' order by created_at limit 1;
  for v_row in select mine.id as location_id, i.name, i.unit, i.threshold,
      (select m.quantity from app.stock_movements m where m.ingredient_id = i.id and m.kind = 'count' order by m.id limit 1) as start
    from app.ingredients i join app.locations l on l.id = i.location_id
    join app.locations mine on mine.org_id = p_org_id and mine.slug = l.slug
    where i.org_id = v_source and i.archived_at is null order by i.name loop
    insert into app.ingredients (org_id, location_id, name, unit, threshold)
    values (p_org_id, v_row.location_id, v_row.name, v_row.unit, v_row.threshold) returning id into v_recipe;
    if v_row.start > 0 then
      perform private.move_stock(v_recipe, 'count', v_row.start, 'Opening stock');
    end if;
  end loop;
  for v_row in select mine.id, mine.location_id, theirs.recipe_id as source from app.menu_items theirs
    join app.locations l on l.id = theirs.location_id
    join app.locations place on place.org_id = p_org_id and place.slug = l.slug
    join app.menu_items mine on mine.location_id = place.id and mine.code = theirs.code and mine.on_menu
    where theirs.org_id = v_source and theirs.on_menu and theirs.recipe_id is not null loop
    insert into app.recipes (org_id, location_id, menu_item_id, number)
    values (p_org_id, v_row.location_id, v_row.id, 1) returning id into v_recipe;
    insert into app.recipe_lines (recipe_id, ingredient_id, org_id, location_id, quantity)
    select v_recipe, mine.id, p_org_id, v_row.location_id, r.quantity
    from app.recipe_lines r join app.ingredients i on i.id = r.ingredient_id
    join app.ingredients mine on mine.location_id = v_row.location_id and mine.name = i.name
    where r.recipe_id = v_row.source;
    update app.menu_items set recipe_id = v_recipe where id = v_row.id;
    update app.menu_items set out_of_stock = coalesce(private.portions_left(id) = 0, false) where id = v_row.id;
  end loop;
  insert into app.suppliers (org_id, location_id, name, email, phone, note)
  select p_org_id, mine.id, s.name, s.email, s.phone, s.note from app.suppliers s
  join app.locations l on l.id = s.location_id
  join app.locations mine on mine.org_id = p_org_id and mine.slug = l.slug
  where s.org_id = v_source and s.active;
  -- One purchase on its way for each restaurant.
  for v_row in select l.id, l.currency, (select s.id from app.suppliers s where s.location_id = l.id
      order by s.name limit 1) as supplier_id from app.locations l where l.org_id = p_org_id loop
    continue when v_row.supplier_id is null;
    insert into app.purchases (org_id, location_id, supplier_id, status, expected_on, currency)
    values (p_org_id, v_row.id, v_row.supplier_id, 'ordered', current_date + 1, v_row.currency)
    returning * into v_purchase;
    insert into app.purchase_lines (org_id, location_id, purchase_id, position, ingredient_id, quantity, price_minor)
    select p_org_id, v_row.id, v_purchase.id, row_number() over (order by i.name) - 1, i.id,
      greatest(i.threshold * 4, 1), (1200 + 100 * row_number() over (order by i.name))::integer
    from (select * from app.ingredients where location_id = v_row.id and balance <= threshold * 2 order by name limit 3) i;
  end loop;
end;
$$;

create or replace function private.fill_demo(p_org_id uuid, p_user_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare
  v_order app.orders;
begin
  perform private.fill_demo_guest_orders(p_org_id, p_user_id);
  perform private.fill_demo_stock(p_org_id);
  -- The order from the table is already cooking, so the kitchen and the till are not empty.
  for v_order in select * from app.orders where org_id = p_org_id and channel = 'table' order by id loop
    v_order := private.set_order_status(v_order, 'accepted', 'system', null);
    perform private.set_order_status(v_order, 'preparing', 'system', null);
  end loop;
end;
$$;

create or replace function private.empty_demo(p_org_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if not exists (select 1 from app.organizations where id = p_org_id and kind = 'demo') then
    raise invalid_parameter_value using message = 'not a demo organisation';
  end if;
  delete from app.tender_items where org_id = p_org_id;
  update app.menu_items set recipe_id = null, out_of_stock = false where org_id = p_org_id;
  perform set_config('app.purging_demo', p_org_id::text, true);
  delete from app.stock_movements where org_id = p_org_id;
  delete from app.tenders where org_id = p_org_id and kind = 'refund';
  delete from app.tenders where org_id = p_org_id;
  delete from app.order_events where org_id = p_org_id;
  delete from app.kitchen_ticket_items where org_id = p_org_id;
  delete from app.kitchen_tickets where org_id = p_org_id;
  delete from app.order_items where org_id = p_org_id;
  delete from app.recipe_lines where org_id = p_org_id;
  delete from app.recipes where org_id = p_org_id;
  perform set_config('app.purging_demo', '', true);
  delete from app.receipts where org_id = p_org_id;
  delete from app.purchase_lines where org_id = p_org_id;
  delete from app.purchases where org_id = p_org_id;
  delete from app.suppliers where org_id = p_org_id;
  delete from app.ingredients where org_id = p_org_id;
  delete from app.orders where org_id = p_org_id;
  delete from app.bills where org_id = p_org_id;
  perform private.empty_demo_floor(p_org_id);
end;
$$;
