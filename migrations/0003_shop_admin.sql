-- Shop settings, catalog and admins editable from /admin.

create table if not exists shop_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists games (
  id text primary key,
  name text not null,
  badge text not null default '',
  color text not null default '#6d5dfc',
  player_id_label_th text not null default 'ไอดีผู้เล่น',
  player_id_label_en text not null default 'Player ID',
  needs_server boolean not null default false,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists packages (
  id text primary key,
  game_id text not null references games (id) on delete cascade,
  label text not null,
  price integer not null check (price > 0),
  full_price integer check (full_price is null or full_price > 0),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists packages_game_sort_idx on packages (game_id, sort);

create table if not exists admin_emails (
  email text primary key,
  added_at timestamptz not null default now()
);

alter table orders add column if not exists game_name text;
-- Set when an admin ticks "money arrived in the bank" before marking done.
alter table orders add column if not exists bank_checked_by text;
alter table orders add column if not exists bank_checked_at timestamptz;

-- Sample catalog so a fresh shop isn't empty. Edit or hide it in /admin.
insert into games (id, name, badge, color, player_id_label_th, player_id_label_en, needs_server, sort) values
  ('game-a', 'เกมตัวอย่าง A', 'A', '#22c55e', 'ไอดีผู้เล่น (Player ID)', 'Player ID', false, 1),
  ('game-b', 'เกมตัวอย่าง B', 'B', '#f97316', 'ไอดีผู้เล่น', 'Player ID', false, 2),
  ('game-c', 'เกมตัวอย่าง C', 'C', '#3b82f6', 'ไอดีผู้เล่น (UID)', 'UID', true, 3)
on conflict (id) do nothing;

insert into packages (id, game_id, label, price, full_price, sort) values
  ('a-60', 'game-a', '60 คูปอง', 29, 35, 1),
  ('a-150', 'game-a', '150 คูปอง', 69, 79, 2),
  ('a-320', 'game-a', '320 คูปอง', 139, 159, 3),
  ('a-700', 'game-a', '700 คูปอง', 289, 329, 4),
  ('b-100', 'game-b', '100 เพชร', 35, null, 1),
  ('b-310', 'game-b', '310 เพชร', 99, null, 2),
  ('b-520', 'game-b', '520 เพชร', 169, null, 3),
  ('b-1060', 'game-b', '1,060 เพชร', 329, null, 4),
  ('c-60', 'game-c', '60 คริสตัล', 30, null, 1),
  ('c-300', 'game-c', '300+30 คริสตัล', 149, null, 2),
  ('c-980', 'game-c', '980+110 คริสตัล', 449, null, 3),
  ('c-pass', 'game-c', 'บัตรรายเดือน 30 วัน', 149, null, 4)
on conflict (id) do nothing;
