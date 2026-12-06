-- Keep the customer's slip image so an admin can check it by hand when the
-- automatic checks can't (owner's rule, 2026-12-07). Base64, at most ~1.6 MB.
-- Own table so "select * from orders" stays small.
create table if not exists order_slips (
  order_id text primary key references orders (id) on delete cascade,
  image text not null,
  created_at timestamptz not null default now()
);
