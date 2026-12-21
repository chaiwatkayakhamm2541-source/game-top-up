-- One Razer Gold pay link pays for one top-up (owner 2026-12-21: "กันพลาดทุกอย่าง").
-- Each link's order token is claimed by exactly one order (primary key), so two orders can't
-- hold the same link even when they are made at the same moment, and the public link check
-- compares whole tokens (equality) instead of searching inside stored links.
create table if not exists razer_link_claims (
  token text primary key,
  order_id text not null references orders (id) on delete cascade,
  claimed_at timestamptz not null default now()
);
create index if not exists razer_link_claims_order_idx on razer_link_claims (order_id);

-- Links already on orders (oldest order keeps the claim).
insert into razer_link_claims (token, order_id, claimed_at)
select rtrim(m[1], '/'), o.id, o.created_at
from orders o
cross join lateral regexp_matches(o.razer_link, 'pay\.gold\.razer\.com/order/([A-Za-z0-9_%=+/-]+)', 'g') as m
where o.razer_link is not null and o.status <> 'rejected'
order by o.created_at
on conflict (token) do nothing;
