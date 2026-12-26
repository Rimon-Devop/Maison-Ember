-- Fictional content for local development and tests. It creates no user and no password.
insert into app.organizations (name, slug, kind) values ('Maison Ember', 'maison-ember', 'portfolio');

insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, intro, access_note,
  published, first_published_at, created_at)
select o.id, l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, l.intro, l.access_note,
  true, timestamptz '2026-12-25 00:00:00+00',
  timestamptz '2026-12-25 00:00:00+00' + l.position * interval '1 minute'
from app.organizations o
cross join (values
  (1, 'london', 'Ember House', 'London', 'GBP', 'Europe/London', 'en-GB',
    'Forty-four seats in dark oak and charcoal plaster, with the open hearth in view. A private room next door seats ten.',
    'Step-free from the entrance to the dining room. The private room has one step.'),
  (2, 'paris', 'Atelier Ember', 'Paris', 'EUR', 'Europe/Paris', 'fr-FR',
    'A high-ceilinged room of old plaster, pale stone and oak tables. The quietest of the three kitchens.',
    'Two steps at the entrance. Staff can place a ramp if you ask when booking.'),
  (3, 'amsterdam', 'Canal Ember', 'Amsterdam', 'EUR', 'Europe/Amsterdam', 'nl-NL',
    'A small room of bare brick and oak beams, with tall windows for the last of the daylight.',
    'Step-free dining room. The toilets are up a flight of stairs.')
) as l (position, slug, name, city, currency, time_zone, locale, intro, access_note)
where o.slug = 'maison-ember';

-- Dinner from 17:30 to 22:30, Wednesday to Sunday.
insert into app.service_periods (org_id, location_id, day_of_week, start_minute, end_minute)
select l.org_id, l.id, d, 1050, 1350 from app.locations l cross join unnest(array[0, 3, 4, 5, 6]) d;

-- 6 tables for two, 5 for four, 2 for six and a private room for ten, at each restaurant.
insert into app.dining_areas (org_id, location_id, name, position)
select l.org_id, l.id, a.name, a.position from app.locations l
cross join (values ('Dining room', 0), ('Private room', 1)) as a (name, position);

insert into app.dining_tables (org_id, location_id, area_id, code, min_guests, max_guests, shape, x, y, auto_book)
select a.org_id, a.location_id, a.id, t.code, t.low, t.high, t.shape, t.x, t.y, t.auto_book
from app.dining_areas a
join (values
  ('Dining room', 'T1', 1, 2, 'round', 1, 1, true), ('Dining room', 'T2', 1, 2, 'round', 5, 1, true),
  ('Dining room', 'T3', 1, 2, 'round', 9, 1, true), ('Dining room', 'T4', 1, 2, 'round', 13, 1, true),
  ('Dining room', 'T5', 1, 2, 'round', 17, 1, true), ('Dining room', 'T6', 1, 2, 'round', 21, 1, true),
  ('Dining room', 'F1', 2, 4, 'rectangle', 1, 5, true), ('Dining room', 'F2', 2, 4, 'rectangle', 6, 5, true),
  ('Dining room', 'F3', 2, 4, 'rectangle', 11, 5, true), ('Dining room', 'F4', 2, 4, 'rectangle', 16, 5, true),
  ('Dining room', 'F5', 2, 4, 'rectangle', 20, 5, true),
  ('Dining room', 'S1', 4, 6, 'rectangle', 3, 10, true), ('Dining room', 'S2', 4, 6, 'rectangle', 14, 10, true),
  ('Private room', 'PR', 6, 10, 'rectangle', 9, 5, false)
) as t (area, code, low, high, shape, x, y, auto_book) on t.area = a.name;

-- T5 with T6 and F4 with F5 stand side by side and can be joined.
with made as (
  insert into app.table_groups (org_id, location_id, min_guests, max_guests)
  select l.org_id, l.id, g.low, g.high from app.locations l
  cross join (values (3, 4), (5, 8)) as g (low, high)
  returning id, location_id, max_guests
)
insert into app.table_group_members (location_id, group_id, table_id)
select g.location_id, g.id, t.id from made g
join app.dining_tables t on t.location_id = g.location_id
  and t.code = any (case g.max_guests when 4 then array['T5', 'T6'] else array['F4', 'F5'] end);

-- Pickup and table orders. The rates are examples, not advice about real tax.
update app.locations set takes_orders = true, table_orders = true,
  tax_rate = case slug when 'london' then 2000 when 'paris' then 1000 else 900 end;
