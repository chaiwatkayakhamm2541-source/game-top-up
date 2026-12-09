-- Picture on each pack card (owner 2026-12-08): more tokens / coupons as the price rises,
-- a bag for the high packs, a treasure chest for the biggest. Path under /public; empty = no picture.
-- Edited in /admin → เกมและราคา. Files are versioned (-v1): add -v2 rather than overwrite (week-long cache).
alter table packages add column if not exists image text not null default '';

update packages set image = '/packs/c9k-token-' || t.tier || '-v1.svg'
from (values ('c9k-30', 1), ('c9k-68', 2), ('c9k-98', 3), ('c9k-198', 4), ('c9k-328', 5), ('c9k-648', 6),
             ('c9k-1296', 7), ('c9k-1944', 8), ('c9k-2592', 9), ('c9k-3240', 10), ('c9k-5832', 11)) as t(id, tier)
where packages.id = t.id and packages.image = '';

update packages set image = '/packs/rov-coupon-' || t.tier || '-v1.svg'
from (values ('rov-2', 1), ('rov-3', 2), ('rov-4', 3), ('rov-5', 5), ('rov-6', 7), ('rov-7', 9), ('rov-8', 11)) as t(id, tier)
where packages.id = t.id and packages.image = '';
