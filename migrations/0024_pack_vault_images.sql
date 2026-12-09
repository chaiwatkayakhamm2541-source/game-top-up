-- Pack pictures for the big packs (owner 2026-12-09): the owner picked styles 7 -> 2 -> 6 from a
-- 10-style Canva sample (cryo pouch, orbital hex-vault, booster relic box), smallest to biggest,
-- with more tokens / coupons round the box as the price rises. Only moves packs still on the
-- original picture, so a picture an admin picked in /admin stays.
update packages set image = t.img
from (values
  ('c9k-1296', '/packs/c9k-token-7-v1.svg',  '/packs/c9k-vault-1-v1.webp'),
  ('c9k-1944', '/packs/c9k-token-8-v1.svg',  '/packs/c9k-vault-2-v1.webp'),
  ('c9k-2592', '/packs/c9k-token-9-v1.svg',  '/packs/c9k-vault-3-v1.webp'),
  ('c9k-3240', '/packs/c9k-token-10-v1.svg', '/packs/c9k-vault-4-v1.webp'),
  ('c9k-5832', '/packs/c9k-token-11-v1.svg', '/packs/c9k-vault-5-v1.webp'),
  ('rov-6',    '/packs/rov-coupon-7-v1.svg',  '/packs/rov-vault-1-v1.webp'),
  ('rov-7',    '/packs/rov-coupon-9-v1.svg',  '/packs/rov-vault-2-v1.webp'),
  ('rov-8',    '/packs/rov-coupon-11-v1.svg', '/packs/rov-vault-3-v1.webp')
) as t(id, old, img)
where packages.id = t.id and packages.image = t.old;
