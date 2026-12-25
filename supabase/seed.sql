-- Fictional content for local development and tests. It creates no user and no password.
insert into app.organizations (name, slug, kind) values ('Maison Ember', 'maison-ember', 'portfolio');

insert into app.locations (org_id, slug, name, city, currency, time_zone, locale, published, created_at)
select o.id, l.slug, l.name, l.city, l.currency, l.time_zone, l.locale, true,
  timestamptz '2026-12-25 00:00:00+00' + l.position * interval '1 minute'
from app.organizations o
cross join (values
  (1, 'london', 'Ember House', 'London', 'GBP', 'Europe/London', 'en-GB'),
  (2, 'paris', 'Atelier Ember', 'Paris', 'EUR', 'Europe/Paris', 'fr-FR'),
  (3, 'amsterdam', 'Canal Ember', 'Amsterdam', 'EUR', 'Europe/Amsterdam', 'nl-NL')
) as l (position, slug, name, city, currency, time_zone, locale)
where o.slug = 'maison-ember';
