-- Every stock change checked the dishes of all restaurants, so opening a demo took longer with each
-- demo that was already open. Now only the dishes that use the ingredient are looked at.
create index menu_items_recipe on app.menu_items (recipe_id);
create or replace function private.mark_short(p_ingredient_id uuid) returns void
language sql volatile set search_path = '' as $$
  with dish as materialized (
    select m.id from app.recipe_lines r join app.menu_items m on m.recipe_id = r.recipe_id
    where r.ingredient_id = p_ingredient_id
  ), portion as materialized (
    select d.id, private.portions_left(d.id) = 0 as short from dish d
  )
  update app.menu_items m set out_of_stock = p.short
  from portion p where m.id = p.id and m.out_of_stock <> p.short;
$$;
