-- "Confirm with Google" in /profile (owner 2026-12-21: pressing it signed the owner out on iPhone).
-- The page now LINKS Google to the signed-in account instead of signing out and in again, so the
-- session stays. One row = "this session asked Google to confirm it": `state` is the OAuth state
-- of that Google round (set when the link URL is made), `proven_at` is set only when THAT round
-- comes back successfully. Used once, within 10 minutes (security review 2026-12-21: a Google
-- sign-in elsewhere must never count). `nonce_hash` = sha256 of a short-lived httpOnly cookie set
-- by /google-step-up/start, so the proof belongs to the BROWSER that pressed the button, not just
-- to the session (a second holder of the same cookie can't take or swap it).
create table if not exists google_step_ups (
  id text primary key,
  session_id text not null,
  user_id text not null references "user" ("id") on delete cascade,
  purpose text not null check (purpose in ('2fa', 'password')),
  nonce_hash text not null,
  state text unique,
  created_at timestamptz not null default now(),
  proven_at timestamptz
);
create index if not exists google_step_ups_session_idx on google_step_ups (session_id, nonce_hash);
create index if not exists google_step_ups_created_idx on google_step_ups (created_at);
