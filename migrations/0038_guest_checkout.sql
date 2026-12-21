-- Guest checkout (plan item 3, 2026-12-21): Better Auth anonymous plugin.
-- A guest is a "user" row with "isAnonymous" = true. Additive only.
alter table "user" add column if not exists "isAnonymous" boolean default false;
