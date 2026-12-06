-- Sales channels, order numbers ORD-{W|L|D}-YYMM-NNNNN, costs and profit.

-- One running number per month shared by all channels (see AGENTS.md).
create table if not exists order_counters (
  period text primary key,          -- 'YYMM' in Asia/Bangkok time
  last_no integer not null default 0
);

alter table orders add column if not exists channel text not null default 'W'
  check (channel in ('W', 'L', 'D'));
alter table orders add column if not exists quantity integer not null default 1
  check (quantity > 0);
alter table orders add column if not exists unit_price numeric(12, 2);
alter table orders add column if not exists unit_cost numeric(12, 2);
alter table orders add column if not exists customer_name text;
alter table orders add column if not exists customer_contact text;  -- Discord ID / LINE ID
alter table orders add column if not exists order_room text;        -- link to the chat room
alter table orders add column if not exists fulfilled_by text;
alter table orders add column if not exists bonus_credit boolean not null default false;
alter table orders add column if not exists created_by text;        -- admin email for manual orders
-- Web orders have a user; LINE / Discord orders entered by an admin may not.
alter table orders alter column user_id drop not null;
create index if not exists orders_created_idx on orders (created_at desc);

-- Cost per package: USD face value x exchange rate + fee, or a fixed cost.
alter table packages add column if not exists usd_value numeric(12, 2);
alter table packages add column if not exists cost numeric(12, 2);

-- The shop's real catalog (from the cost sheet). Selling price, the official
-- web price (shown crossed out) and the USD face value. Purchase cost and the
-- exchange rate are business data: set them in /admin, never in git.
insert into games (id, name, badge, color, player_id_label_th, player_id_label_en, needs_server, sort) values
  ('conquest-nine-kingdoms', 'Conquest of Nine Kingdoms', 'C9', '#b45309', 'ไอดีผู้เล่น', 'Player ID', false, 0)
on conflict (id) do nothing;

insert into packages (id, game_id, label, price, full_price, usd_value, sort) values
  ('c9k-30',   'conquest-nine-kingdoms', '30 โทเคน',    170,   185,    5.45, 1),
  ('c9k-68',   'conquest-nine-kingdoms', '68 โทเคน',    340,   370,   10.91, 2),
  ('c9k-98',   'conquest-nine-kingdoms', '98 โทเคน',    510,   555,   16.48, 3),
  ('c9k-198',  'conquest-nine-kingdoms', '198 โทเคน',   1000,  1110,  32.73, 4),
  ('c9k-328',  'conquest-nine-kingdoms', '328 โทเคน',   1650,  1850,  54.55, 5),
  ('c9k-648',  'conquest-nine-kingdoms', '648 โทเคน',   3320,  3700, 109.10, 6),
  ('c9k-1296', 'conquest-nine-kingdoms', '1,296 โทเคน', 6650,  7400, 218.19, 7),
  ('c9k-1944', 'conquest-nine-kingdoms', '1,944 โทเคน', 9980, 11100, 327.29, 8),
  ('c9k-2592', 'conquest-nine-kingdoms', '2,592 โทเคน', 13300, 14800, 436.39, 9),
  ('c9k-3240', 'conquest-nine-kingdoms', '3,240 โทเคน', 16600, 18500, 545.48, 10),
  ('c9k-5832', 'conquest-nine-kingdoms', '5,832 โทเคน', 30000, 33300, 981.87, 11)
on conflict (id) do nothing;

-- Hide the sample games now that the real one exists (still editable in /admin).
update games set active = false where id in ('game-a', 'game-b', 'game-c');
