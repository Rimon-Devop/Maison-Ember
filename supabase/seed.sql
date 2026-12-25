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
