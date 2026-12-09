-- Sword of Justice on the shop (owner 2026-12-09: "นำเกมนี้เข้ามา และทำแพ็คเหมือนเกมก่อนหน้า
-- แต่เปลี่ยนจากโทเคนหรือคูปองเป็นหยก"). Production deleted the old row; fresh databases still
-- have it (hidden) from 0008/0009, so everything here is an upsert.
-- UID game like SuperSix: UID + server. The server list is not known yet, so it is a text box;
-- the owner can turn it into a dropdown in /admin -> เกมและราคา. Cover = new file name (week-long cache).
-- Sell prices = SuperSix cost + about 5%, rounded up (same rule as ROV); the owner can change them
-- in /admin. Costs are business data and are NOT stored here (repo is public): set packages.cost in the DB.
-- Pack pictures: green jade (หยก) drawn for the shop; the three biggest jade packs use the pouch,
-- hex-vault and relic box (styles 7 -> 2 -> 6, as for C9 / ROV) filled with jade. Passes have their own.
insert into games (id, name, badge, color, image, sort, active, category, fields)
values ('sword-of-justice', 'Sword of Justice', 'SJ', '#0f766e', '/games/sword-of-justice-v2.webp', 2, true, 'RPG',
  '[{"label":"UID","placeholder":"1234567890123456","options":[]},{"label":"เซิร์ฟเวอร์ (Server)","placeholder":"ชื่อหรือเลขเซิร์ฟเวอร์","options":[]}]'::jsonb)
on conflict (id) do update set
  image = excluded.image, active = true, category = excluded.category, fields = excluded.fields;

insert into packages (id, game_id, category, label, price, sort, active, image) values
  ('sword-of-justice-1',  'sword-of-justice', 'หยก', '60 หยก (Ornate Jades)', 40, 1, true, '/packs/soj-jade-1-v1.svg'),
  ('sword-of-justice-2',  'sword-of-justice', 'หยก', '330 หยก (300+30 โบนัส)', 170, 2, true, '/packs/soj-jade-2-v1.svg'),
  ('sword-of-justice-3',  'sword-of-justice', 'หยก', '1,100 หยก (980+120 โบนัส)', 523, 3, true, '/packs/soj-jade-3-v1.svg'),
  ('sword-of-justice-4',  'sword-of-justice', 'หยก', '2,268 หยก (1980+288 โบนัส)', 1041, 4, true, '/packs/soj-vault-1-v1.webp'),
  ('sword-of-justice-5',  'sword-of-justice', 'หยก', '3,808 หยก (3280+528 โบนัส)', 1682, 5, true, '/packs/soj-vault-2-v1.webp'),
  ('sword-of-justice-6',  'sword-of-justice', 'หยก', '7,776 หยก (6480+1296 โบนัส)', 3257, 6, true, '/packs/soj-vault-3-v1.webp'),
  ('sword-of-justice-7',  'sword-of-justice', 'พาส', 'Monthly Pass (บัตรรายเดือน)', 170, 7, true, '/packs/soj-pass-monthly-v1.svg'),
  ('sword-of-justice-8',  'sword-of-justice', 'พาส', 'Basic Battle Pass', 327, 8, true, '/packs/soj-pass-basic-v1.svg'),
  ('sword-of-justice-9',  'sword-of-justice', 'พาส', 'Advanced Battle Pass', 784, 9, true, '/packs/soj-pass-advanced-v1.svg'),
  ('sword-of-justice-10', 'sword-of-justice', 'พาส', 'Exquisite Treasures', 11, 10, true, '/packs/soj-pass-treasure-v1.svg')
on conflict (id) do update set
  label = excluded.label, price = excluded.price, category = excluded.category, sort = excluded.sort,
  image = excluded.image, active = true;
