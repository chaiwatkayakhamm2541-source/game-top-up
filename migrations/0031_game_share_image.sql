-- Link-share picture per game (owner 2026-12-10: "ลิงค์เวลาวางหรือแชร์ทำให้ขึ้นเป็นภาพ").
-- When a game page link is pasted in Discord / Facebook / LINE, og:image = this 1200x630
-- picture (public/og/), else the shop's own card (public/brand/og-v2.jpg).
-- Edited in /admin → เกมและราคา ("รูปตอนแชร์ลิงก์"). New file names only (week-long cache).
alter table games add column if not exists share_image text not null default '';

update games set share_image = '/og/game-' || id || '-v1.jpg'
 where share_image = ''
   and id in ('conquest-nine-kingdoms', 'rov', 'sword-of-justice', 'genshin-impact');
