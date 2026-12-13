-- Server-only values the shop creates for itself (moved to Cloudflare 2026-12-13).
-- First use: the Web Push (VAPID) key pair for admin chat alerts, made
-- automatically when VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set, so the
-- owner has no key to generate and paste. Never sent to any page.
create table if not exists app_secrets (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);
