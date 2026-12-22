-- Owner 2026-12-21: the shop brand is now just "SPACE TOPUP" (the word "RTS" is gone everywhere).
-- Only rows that still hold the old default name are changed, so a name the owner typed in /admin
-- after this date is never overwritten.
update shop_settings set value = 'SPACE TOPUP', updated_at = now()
where key in ('nameTh', 'nameEn') and value = 'RTS SPACE TOPUP';

update chat_quick_replies set body = replace(body, 'RTS SPACE TOPUP', 'SPACE TOPUP')
where body like '%RTS SPACE TOPUP%';

-- Payment-link guide picture v4: same picture with the new logo (no "RTS").
update games set guide_image = '/guides/conquest-nine-kingdoms-razer-link-v4.webp'
where id = 'conquest-nine-kingdoms' and guide_image = '/guides/conquest-nine-kingdoms-razer-link-v3.webp';

-- A per-game share card an admin switched on points at the old file (it still had the RTS logo).
-- Only the four cards that exist as -v2 files are moved, so no other path can end up pointing at a missing file.
update games set share_image = replace(share_image, '-v1.jpg', '-v2.jpg')
where share_image in ('/og/game-conquest-nine-kingdoms-v1.jpg', '/og/game-rov-v1.jpg',
                      '/og/game-sword-of-justice-v1.jpg', '/og/game-genshin-impact-v1.jpg');
