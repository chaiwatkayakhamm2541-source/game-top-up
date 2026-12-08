-- Profiles, two-factor sign-in and admin test orders (owner 2026-12-08).

-- Every account gets its own member number (UID) and an optional picture.
-- Rows are made for existing accounts here and for new ones on first visit.
create sequence if not exists user_uid_seq start with 100001;
create table if not exists user_profiles (
  user_id text primary key references "user" ("id") on delete cascade,
  uid bigint not null unique default nextval('user_uid_seq'),
  -- Small square picture as a data URL (resized in the browser, at most ~200 KB).
  avatar text,
  updated_at timestamptz not null default now()
);
insert into user_profiles (user_id)
  select u."id" from "user" u order by u."createdAt"
  on conflict (user_id) do nothing;

-- Better Auth two-factor plugin (TOTP app codes + backup codes).
-- Columns are camelCase and quoted, like the rest of the Better Auth schema.
alter table "user" add column if not exists "twoFactorEnabled" boolean default false;
create table if not exists "twoFactor" (
  "id" text not null primary key,
  "secret" text not null,
  "backupCodes" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "verified" boolean default true,
  "failedVerificationCount" integer default 0,
  "lockedUntil" timestamptz
);
create index if not exists "twoFactor_secret_idx" on "twoFactor" ("secret");
create index if not exists "twoFactor_userId_idx" on "twoFactor" ("userId");

-- Admin test orders: made by an admin who skipped paying. They never go to the
-- supplier and never count in sales, sold counts or the CSV.
alter table orders add column if not exists is_test boolean not null default false;
