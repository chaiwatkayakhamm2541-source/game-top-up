-- Admin step-up (owner 2026-12-21: "ความปลอดภัยของบัญชีแอดมินต้องมี").
-- A signed-in admin session can use admin tools only after typing a 2FA code
-- (Google sign-in skips Better Auth's 2FA prompt, so this is checked per session).
create table if not exists admin_unlocks (
  session_id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  until timestamptz not null,
  -- the twoFactor row the code was checked against: turning 2FA off/on again ends old unlocks
  two_factor_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_unlocks_user_idx on admin_unlocks (user_id);

-- Who did what in /admin (money, prices, admins, settings). Kept 180 days.
create table if not exists admin_audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  admin_email text not null,
  action text not null,
  detail text,
  ip text
);
create index if not exists admin_audit_at_idx on admin_audit (at desc);

-- Last 30-second step a code was used for, per admin: one code unlocks once (no replay).
create table if not exists admin_totp_used (
  user_id text primary key references "user" ("id") on delete cascade,
  last_step bigint not null
);
