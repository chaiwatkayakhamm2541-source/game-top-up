-- Game category shown as a heading on the home page (FPS, MOBA, ...).
-- Owner-editable in /admin → เกมและราคา; empty = "อื่นๆ". Starting groups chosen 2026-12-07.
alter table games add column if not exists category text not null default '';

update games set category = 'FPS' where id in ('pubg-mobile', 'free-fire', 'blood-strike') and category = '';
update games set category = 'MOBA' where id in ('rov', 'mobile-legends') and category = '';
update games set category = 'STRATEGY' where id = 'conquest-nine-kingdoms' and category = '';
update games set category = 'RPG' where id = 'sword-of-justice' and category = '';
update games set category = 'CASUAL' where id in ('roblox', 'heartopia', 'animo') and category = '';
