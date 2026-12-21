-- "Confirm with Google" in /profile (owner 2026-12-21: pressing it signed the owner out on iPhone).
-- The page now LINKS Google to the signed-in account instead of signing out and in again, so the
-- session stays. One row = "this session asked Google to confirm it": `state` is the OAuth state
-- of that Google round (set when the link URL is made), `proven_at` is set only when THAT round
-- comes back successfully. Used once, within 10 minutes (security review 2026-12-21: a Google
-- sign-in elsewhere must never count).
create table if not exists google_step_ups (
  id text primary key,
  session_id text not null,
  user_id text not null references "user" ("id") on delete cascade,
  purpose text not null check (purpose in ('2fa', 'password')),
  state text unique,
  created_at timestamptz not null default now(),
  proven_at timestamptz
);
create index if not exists google_step_ups_session_idx on google_step_ups (session_id, created_at desc);
create index if not exists google_step_ups_created_idx on google_step_ups (created_at);
