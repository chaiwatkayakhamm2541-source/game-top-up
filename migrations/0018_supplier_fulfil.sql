-- Automatic fulfilment through the supplier (SuperSix) (owner 2026-12-08).
-- Off by default (shop_settings autoFulfil); the API client is filled in once
-- SuperSix sends its order API docs.

-- The supplier's product code for each pack, set in /admin → เกมและราคา.
alter table packages add column if not exists supplier_code text;

-- Where the order is in automatic fulfilment, for /admin lists:
-- null = not tried, sending, processing, done, failed (admin must act).
alter table orders add column if not exists fulfil_state text;
alter table orders add column if not exists fulfil_checked_at timestamptz;

-- Every attempt to buy one pack from the supplier. One row per pack per try.
create table if not exists supplier_orders (
  id bigserial primary key,
  order_id text not null references orders (id) on delete cascade,
  -- Cart line (0 for one-pack orders) and which pack of that line (0..qty-1).
  line_no integer not null,
  unit_no integer not null,
  attempt integer not null default 1,
  supplier text not null,
  product_code text not null,
  -- The reference we send to the supplier: "<order>-<line>-<unit>-<attempt>".
  request_ref text not null unique,
  -- sending: claimed, call in flight. processing: supplier accepted, not done.
  -- success. failed: supplier said no, nothing bought (safe to retry).
  -- unknown: the call broke half way; may or may not have been bought, so it
  -- is NEVER sent again automatically (an admin checks the supplier first).
  status text not null check (status in ('sending', 'processing', 'success', 'failed', 'unknown')),
  supplier_ref text,
  cost numeric(12, 2),
  message text,
  response jsonb,
  started_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists supplier_orders_order_idx on supplier_orders (order_id);
create index if not exists supplier_orders_open_idx on supplier_orders (status) where status in ('sending', 'processing', 'unknown');

-- Never two live attempts for the same pack: a second insert is refused by
-- the database, so a pack can't be bought twice even if two requests race.
create unique index if not exists supplier_orders_one_live
  on supplier_orders (order_id, line_no, unit_no) where status <> 'failed';
