-- One shared list of used slips for orders AND R coin top-ups (security review 2026-12-09).
-- A slip image (hash:...) or a bank transfer (ref:...) is claimed in one statement
-- before it is saved, so two pages sending the same slip at the same moment can't
-- both win, even across the two tables.
create table if not exists slip_claims (
  key text primary key,
  kind text not null,
  ref_id text not null,
  created_at timestamptz not null default now()
);

insert into slip_claims (key, kind, ref_id)
  select 'hash:' || slip_hash, 'order', id from orders where slip_hash is not null
  on conflict (key) do nothing;
insert into slip_claims (key, kind, ref_id)
  select 'ref:' || slip_trans_ref, 'order', id from orders where slip_trans_ref is not null
  on conflict (key) do nothing;
insert into slip_claims (key, kind, ref_id)
  select 'hash:' || slip_hash, 'topup', id from wallet_topups where slip_hash is not null
  on conflict (key) do nothing;
insert into slip_claims (key, kind, ref_id)
  select 'ref:' || slip_trans_ref, 'topup', id from wallet_topups where slip_trans_ref is not null
  on conflict (key) do nothing;
