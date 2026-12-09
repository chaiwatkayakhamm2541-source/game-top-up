-- R coin top-up slips get the same SlipOK check as order slips (security review 2026-12-09):
-- the bank's transaction reference is kept, so one transfer can pay for only one
-- order OR one top-up, never both.
alter table wallet_topups add column if not exists slip_trans_ref text;
alter table wallet_topups add column if not exists slip_check jsonb;
create unique index if not exists wallet_topups_slip_trans_ref_key
  on wallet_topups (slip_trans_ref) where slip_trans_ref is not null;
