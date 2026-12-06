create table if not exists orders (
  id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  game_id text not null,
  package_id text not null,
  package_label text not null,
  player_id text not null,
  server_id text,
  price integer not null check (price > 0),
  -- pending: waiting for payment slip
  -- slip_ok: slip amount read and matches price (admin still checks the bank)
  -- done: admin delivered the top-up
  -- rejected: admin rejected (wrong amount, fake slip, ...)
  status text not null default 'pending'
    check (status in ('pending', 'slip_ok', 'done', 'rejected')),
  slip_hash text unique,
  slip_amount numeric(12, 2),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_created_idx on orders (user_id, created_at desc);
create index if not exists orders_status_created_idx on orders (status, created_at desc);
