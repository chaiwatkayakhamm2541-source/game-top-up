-- Supplier cost rate sync (SuperSix reseller "reseller_rate", baht per Razer Gold).
-- One row each time the supplier's rate changes. Small changes are applied to
-- shop_settings.usdRate automatically; big jumps are held for an admin to confirm.
create table if not exists supplier_rate_changes (
  id bigserial primary key,
  old_rate numeric(12, 4),
  new_rate numeric(12, 4) not null check (new_rate > 0),
  applied boolean not null,
  seen_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by text
);

create index if not exists supplier_rate_changes_open_idx
  on supplier_rate_changes (seen_at desc) where acknowledged_at is null;
