-- Cost rate (baht per USD) used for each order's cost (owner 2026-12-08:
-- "เพิ่มเรทต้นทุนแต่ละครั้งใน สรุปยอดขาย"). Snapshotted with unit_cost when the
-- order is made; null when no pack in it was priced from the USD rate
-- (fixed package cost) or no rate was set.
alter table orders add column if not exists cost_rate numeric(12, 4);

-- Older one-pack orders: work the rate back out of the cost that was saved,
-- (unit cost - fee per pack) / USD value, for packs priced from the USD rate.
update orders o
   set cost_rate = round(
         (o.unit_cost - coalesce((select case when value ~ '^-?[0-9]+(\.[0-9]+)?$' then value::numeric end
                    from shop_settings where key = 'feePerPack'), 0))
         / p.usd_value, 4)
  from packages p
 where o.cost_rate is null
   and o.items is null
   and o.unit_cost is not null
   and p.id = o.package_id
   and p.game_id = o.game_id
   and p.cost is null
   and p.usd_value > 0;
