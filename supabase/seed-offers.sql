-- A sample offer and a sample deposit. The names, rates and codes are invented, and nothing is ever charged.
insert into app.promotions (org_id, location_id, code, name, rate, channels, dishes, starts_at, ends_at, max_uses, listed)
select l.org_id, l.id, 'EMBER10', '10% off first courses and desserts', 1000, array['online', 'staff'],
  array(select m.id from app.menu_items m join app.documents d on d.location_id = m.location_id and d.kind = 'menu'
      join app.document_versions v on v.document_id = d.id and v.number = d.published_number
      cross join lateral jsonb_array_elements(v.content -> 'sections') s
      where m.location_id = l.id and s ->> 'id' in ('to-begin', 'sweet')
        and s -> 'items' @> jsonb_build_array(jsonb_build_object('id', m.id))),
  now() - interval '1 day', now() + interval '2 years', 1000, true
from app.locations l join app.organizations o on o.id = l.org_id where o.slug = 'maison-ember';

-- Larger groups leave a deposit in London and Amsterdam. Paris takes none.
update app.locations set deposit_minor = 1000, deposit_from = 6 where slug in ('london', 'amsterdam');
