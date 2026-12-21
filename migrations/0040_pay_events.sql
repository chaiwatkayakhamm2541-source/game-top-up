-- PlernPay health (owner 2026-12-21: "ไล่เช็คทุกแพ็คและการชำระเงิน ... ทำให้เป็นระบบอัตโนมัติ").
-- One row per QR request (ok or refused) and per failed status check, so /admin and the hourly
-- shop check can say "PlernPay refused with code 1012 at 13:15" instead of failing silently.
create table if not exists pay_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null,          -- 'create' | 'state'
  ok boolean not null,
  code integer,
  error text,
  amount numeric(12, 2)
);
create index if not exists pay_events_at_idx on pay_events (at desc);
