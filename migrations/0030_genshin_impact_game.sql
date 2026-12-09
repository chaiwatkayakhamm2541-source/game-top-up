-- Genshin Impact (owner 2026-12-09: "เพิ่มเกมส์ Genshin Impact").
-- SuperSix tops this game up by signing in (ID/PASS): login ID, password, character name, server.
-- Owner chose "ID/PASS แบบเข้ารหัส": the password box is marked secret, so the password is
-- sealed (AES-256-GCM) into order_secrets, shown to admins only on demand, and deleted when the
-- order is done / rejected or after 3 days (order-secrets.server.ts). Text columns only hold a mask.
-- Sell prices = SuperSix cost + 5%, rounded up (same rule as ROV / Sword of Justice); costs are
-- business data and are NOT stored here (repo is public): set packages.cost in the DB.
-- Pictures have new names (-v1, never requested before) so no phone keeps a cached 404.

create table if not exists order_secrets (
  order_id text primary key references orders(id) on delete cascade,
  sealed text not null,
  created_at timestamptz not null default now(),
  revealed_count integer not null default 0,
  revealed_at timestamptz,
  revealed_by text
);
create index if not exists order_secrets_created_idx on order_secrets (created_at);

-- Top-up type for the home filter (added by 0029 in the form-hints change; safe in either order).
alter table games add column if not exists topup_type text not null default 'uid';

insert into games (id, name, badge, color, image, sort, active, category, fields)
values ('genshin-impact', 'Genshin Impact', 'GI', '#3b82f6', '/games/genshin-impact-v1.webp', 3, true, 'RPG',
  '[{"label":"User / ID ล็อกอิน","placeholder":"อีเมลหรือไอดีที่ใช้ล็อกอิน HoYoverse","options":[]},
    {"label":"รหัสผ่าน","placeholder":"รหัสผ่านบัญชี HoYoverse","options":[],"secret":true},
    {"label":"ชื่อตัวละคร","placeholder":"ชื่อในเกม","options":[]},
    {"label":"เซิร์ฟเวอร์ (Server)","placeholder":"","options":["Asia","America","Europe","TW, HK, MO"]}]'::jsonb)
on conflict (id) do update set
  image = excluded.image, active = true, category = excluded.category, fields = excluded.fields;

update games set topup_type = 'idpass' where id = 'genshin-impact';

insert into packages (id, game_id, category, label, price, sort, active, image) values
  ('genshin-impact-1', 'genshin-impact', 'Genesis Crystals', '60 Genesis Crystals', 34, 1, true, '/packs/gi-crystal-1-v1.webp'),
  ('genshin-impact-2', 'genshin-impact', 'Genesis Crystals', '300 Genesis Crystals', 165, 2, true, '/packs/gi-crystal-2-v1.webp'),
  ('genshin-impact-3', 'genshin-impact', 'Genesis Crystals', '980 Genesis Crystals', 493, 3, true, '/packs/gi-crystal-3-v1.webp'),
  ('genshin-impact-4', 'genshin-impact', 'Genesis Crystals', '1,980 Genesis Crystals', 984, 4, true, '/packs/gi-vault-1-v1.webp'),
  ('genshin-impact-5', 'genshin-impact', 'Genesis Crystals', '3,280 Genesis Crystals', 1640, 5, true, '/packs/gi-vault-2-v1.webp'),
  ('genshin-impact-6', 'genshin-impact', 'Genesis Crystals', '6,480 Genesis Crystals', 3278, 6, true, '/packs/gi-vault-3-v1.webp')
on conflict (id) do update set
  label = excluded.label, price = excluded.price, category = excluded.category, sort = excluded.sort,
  image = excluded.image, active = true;
