-- Invented stock, recipes and suppliers for local development and demos. The amounts are examples.
insert into app.ingredients (org_id, location_id, name, unit, threshold)
select l.org_id, l.id, i.name, i.unit, i.threshold from app.locations l
cross join (values
  ('Almonds', 'g', 400), ('Apples', 'g', 2000), ('Aubergine', 'g', 3000), ('Beef ribeye', 'g', 4000),
  ('Beetroot', 'g', 2000), ('Butter', 'g', 1000), ('Carrots', 'g', 2000), ('Cauliflower', 'g', 1500),
  ('Chicken', 'g', 4000), ('Chickpeas', 'g', 1000), ('Chocolate', 'g', 800), ('Citrus cordial', 'ml', 1000),
  ('Coffee beans', 'g', 500), ('Cream', 'ml', 1000), ('Flour', 'g', 3000), ('Garlic', 'g', 300),
  ('Goat cheese', 'g', 600), ('Hard cheese', 'g', 600), ('Hazelnuts', 'g', 400), ('Leeks', 'g', 2000),
  ('Lemons', 'g', 500), ('Mushrooms', 'g', 1500), ('Orchard fruit', 'g', 1500), ('Pears', 'g', 1500),
  ('Potatoes', 'g', 5000), ('Risotto rice', 'g', 1500), ('Scallops', 'each', 40), ('Sea bass', 'g', 3000),
  ('Seasonal greens', 'g', 1500), ('Tahini', 'g', 400), ('Walnuts', 'g', 500), ('Yoghurt', 'g', 800)
) as i (name, unit, threshold);
-- Walnuts and scallops start below their warning level, so the warning can be seen.
select private.move_stock(id, 'count', case name when 'Walnuts' then 350 when 'Scallops' then 36
  else threshold * 6 end, 'Opening stock') from app.ingredients order by location_id, name;

with made as (
  insert into app.recipes (org_id, location_id, menu_item_id, number)
  select org_id, location_id, id, 1 from app.menu_items where on_menu
  returning id, org_id, location_id, menu_item_id
), lines (code, name, quantity) as (values
  ('S01', 'Beetroot', 150), ('S01', 'Goat cheese', 40), ('S01', 'Walnuts', 20),
  ('S02', 'Flour', 120), ('S02', 'Butter', 40),
  ('S03', 'Scallops', 3), ('S03', 'Cauliflower', 90), ('S03', 'Butter', 20),
  ('S04', 'Leeks', 180), ('S04', 'Hazelnuts', 15), ('S04', 'Lemons', 10),
  ('F01', 'Sea bass', 200), ('F01', 'Seasonal greens', 80), ('F01', 'Lemons', 20),
  ('F02', 'Beef ribeye', 250), ('F02', 'Potatoes', 150), ('F02', 'Mushrooms', 50),
  ('F03', 'Chicken', 280), ('F03', 'Garlic', 15),
  ('F04', 'Aubergine', 300), ('F04', 'Tahini', 25), ('F04', 'Chickpeas', 80),
  ('F05', 'Risotto rice', 90), ('F05', 'Mushrooms', 120), ('F05', 'Hard cheese', 30),
  ('V01', 'Potatoes', 220), ('V02', 'Seasonal greens', 150), ('V02', 'Almonds', 15), ('V02', 'Lemons', 10),
  ('V03', 'Carrots', 200), ('V03', 'Yoghurt', 40),
  ('D01', 'Chocolate', 60), ('D01', 'Cream', 80), ('D01', 'Hazelnuts', 15),
  ('D02', 'Pears', 160), ('D02', 'Almonds', 25), ('D02', 'Flour', 20), ('D03', 'Orchard fruit', 150),
  ('T01', 'Beetroot', 80), ('T01', 'Scallops', 2), ('T01', 'Sea bass', 100), ('T01', 'Beef ribeye', 120),
  ('T01', 'Chocolate', 40), ('B01', 'Citrus cordial', 40), ('B02', 'Apples', 350), ('B03', 'Coffee beans', 18)
), filled as (
  insert into app.recipe_lines (recipe_id, ingredient_id, org_id, location_id, quantity)
  select r.id, i.id, r.org_id, r.location_id, x.quantity from made r
  join app.menu_items m on m.id = r.menu_item_id join lines x on x.code = m.code
  join app.ingredients i on i.location_id = r.location_id and i.name = x.name
  returning recipe_id
)
update app.menu_items m set recipe_id = r.id from made r where m.id = r.menu_item_id;

insert into app.suppliers (org_id, location_id, name, email, note)
select l.org_id, l.id, s.name, s.email, s.note from app.locations l
cross join (values
  ('Sample Harbour Fish', 'orders@harbour.example.invalid', 'Invented supplier. Delivers before ten.'),
  ('Sample Northfield Farm', 'orders@northfield.example.invalid', 'Invented supplier. Vegetables and nuts.')
) as s (name, email, note);
