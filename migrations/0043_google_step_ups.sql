-- "Confirm with Google" in /profile (owner 2026-12-21: pressing it signed the owner out on iPhone).
-- The page now LINKS Google to the signed-in account instead of signing out and in again, so the
-- session stays. A row here says "this session asked for a Google confirmation at created_at";
-- the Google OAuth for the same account must complete after that, within 10 minutes. One use.
create table if not exists google_step_ups (
  id text primary key,
  session_token text not null,
  user_id text not null references "user" ("id") on delete cascade,
  purpose text not null check (purpose in ('2fa', 'password')),
  created_at timestamptz not null default now()
);
create index if not exists google_step_ups_user_idx on google_step_ups (user_id, created_at desc);
