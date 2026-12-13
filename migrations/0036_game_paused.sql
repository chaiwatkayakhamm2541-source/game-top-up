-- Per-game "ปิดปรับปรุง" switch (owner 2026-12-13): the game stays on the home
-- page and its page shows the packs, but nothing can be bought until it is
-- opened again in /admin → เกมและราคา. Different from active (hidden).
alter table games add column if not exists paused boolean not null default false;
