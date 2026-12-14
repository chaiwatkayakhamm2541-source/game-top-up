-- Admin manual R coin credit / deduction (owner 2026-12-14). The reason the
-- admin typed is kept on the ledger line, next to `created_by` (admin email).
alter table wallet_ledger add column if not exists note text;
