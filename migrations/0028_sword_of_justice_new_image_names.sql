-- Sword of Justice pictures under new file names (owner 2026-12-09: "ภาพไม่มี").
-- 0027 pointed the DB at the new files during the build, a minute before the deployment that
-- holds them went live; phones that opened the game page in that minute got a 404 that the
-- week-long cache rule kept. New names make every browser fetch them again. Only rows still
-- on the 0027 picture move, so a picture an admin picked in /admin stays.
update games set image = '/games/sword-of-justice-v3.webp'
  where id = 'sword-of-justice' and image = '/games/sword-of-justice-v2.webp';
update packages set image = replace(image, '-v1.', '-v2.')
  where game_id = 'sword-of-justice' and image like '/packs/soj-%-v1.%';
