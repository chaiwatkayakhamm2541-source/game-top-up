-- Sword of Justice pictures, round 2 (owner 2026-12-09).
-- * "ภาพไม่มี": 0027 pointed the DB at the new files during the build, a minute before the deployment
--   holding them went live; phones that opened the game page in that minute got a 404 that the
--   week-long cache rule kept. Every picture now has a name no browser has asked for yet.
-- * Owner's picks: portrait cover from the owner; jade packs use the jade from the SuperSix pack art
--   (cut out, piled up, and inside the pouch / hex-vault / relic box like C9 and ROV); the four passes
--   use the SuperSix pass pictures as they are, cut out and sharpened.
-- Only rows still on the 0027 picture move, so a picture an admin picked in /admin stays.
update games set image = '/games/sword-of-justice-v4.webp'
  where id = 'sword-of-justice' and image = '/games/sword-of-justice-v2.webp';

update packages set image = t.img
from (values
  ('sword-of-justice-1',  '/packs/soj-jade-1-v1.svg',          '/packs/soj-jade-1-v3.webp'),
  ('sword-of-justice-2',  '/packs/soj-jade-2-v1.svg',          '/packs/soj-jade-2-v3.webp'),
  ('sword-of-justice-3',  '/packs/soj-jade-3-v1.svg',          '/packs/soj-jade-3-v3.webp'),
  ('sword-of-justice-4',  '/packs/soj-vault-1-v1.webp',        '/packs/soj-vault-1-v3.webp'),
  ('sword-of-justice-5',  '/packs/soj-vault-2-v1.webp',        '/packs/soj-vault-2-v3.webp'),
  ('sword-of-justice-6',  '/packs/soj-vault-3-v1.webp',        '/packs/soj-vault-3-v3.webp'),
  ('sword-of-justice-7',  '/packs/soj-pass-monthly-v1.svg',    '/packs/soj-pass-monthly-v3.png'),
  ('sword-of-justice-8',  '/packs/soj-pass-basic-v1.svg',      '/packs/soj-pass-basic-v3.png'),
  ('sword-of-justice-9',  '/packs/soj-pass-advanced-v1.svg',   '/packs/soj-pass-advanced-v3.png'),
  ('sword-of-justice-10', '/packs/soj-pass-treasure-v1.svg',   '/packs/soj-pass-treasure-v3.png')
) as t(id, old, img)
where packages.id = t.id and packages.image = t.old;
