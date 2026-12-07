-- Bot / abuse protection (owner 2026-12-07, no CAPTCHA).
--
-- "rateLimit": Better Auth's own table (storage: "database"), so the limits on
-- sign-in / sign-up / forgot password hold across every Vercel instance
-- instead of resetting per instance. Columns are camelCase like 0001_auth.sql.
create table if not exists "rateLimit" (
  "id" text not null primary key,
  "key" text not null unique,
  "count" integer not null,
  "lastRequest" bigint not null
);

-- rate_limits: the shop's own counters (new orders, slips, new QR, links),
-- one row per user + action, fixed window. See src/lib/rate-limit.ts.
create table if not exists rate_limits (
  key text primary key,
  count integer not null,
  window_start timestamptz not null default now()
);
create index if not exists rate_limits_window_idx on rate_limits (window_start);
