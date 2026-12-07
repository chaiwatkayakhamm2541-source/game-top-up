-- R coin wallet (owner 2026-12-07): customers top up R coin (1 R = 1 baht)
-- by PromptPay QR. Coins are credited only when an admin confirms the money
-- reached the bank (same rule as orders). Spending coins is not built yet.

-- One top-up request: RC-YYMM-NNNNN, its own monthly counter.
create table if not exists wallet_topups (
  id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  -- PlernPay: what the QR asks for (amount + random satang), its ref and expiry.
  pay_amount numeric(12, 2),
  pay_ref text,
  pay_qr text,
  pay_expires_at timestamptz,
  pay_checked_at timestamptz,
  -- Set when PlernPay saw the money; the admin still confirms the bank.
  paid_at timestamptz,
  slip_image text,
  slip_hash text,
  slip_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'credited', 'rejected')),
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists wallet_topups_user_idx on wallet_topups (user_id, created_at desc);
create index if not exists wallet_topups_status_idx on wallet_topups (status, created_at desc);

create table if not exists wallet_counters (
  period text primary key,
  last_no integer not null
);

-- Every coin movement. Balance = sum(delta). `ref` is unique so a top-up can
-- only ever be credited once ("topup:RC-...").
create table if not exists wallet_ledger (
  id bigserial primary key,
  user_id text not null references "user" ("id") on delete cascade,
  delta numeric(12, 2) not null,
  reason text not null,
  ref text not null unique,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists wallet_ledger_user_idx on wallet_ledger (user_id);
