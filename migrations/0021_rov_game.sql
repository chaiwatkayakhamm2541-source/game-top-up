-- ROV back on the shop (owner 2026-12-08: "เพิ่มเกมส์ ROV เข้ามา พร้อมแพ็ค แต่ไม่ต้องเอาแพ็ค 12 คูปอง").
-- Production had deleted the old ROV row; fresh databases still get it (hidden) from 0008/0009.
-- UID game like SuperSix: one box, UID is 12-18 digits. Cover = new file name (week-long cache).
-- Sell prices are a starting point the owner can change in /admin -> เกมและราคา.
-- Costs are business data and are NOT stored here (repo is public): set packages.cost in the DB.
insert into games (id, name, badge, color, image, sort, active, category, fields)
values ('rov', 'ROV', 'RV', '#a16207', '/games/rov-v2.webp', 1, true, 'MOBA',
  '[{"label":"UID / Player ID","placeholder":"ตัวเลข 12-18 หลัก","options":[]}]'::jsonb)
on conflict (id) do update set
  image = excluded.image, active = true, category = excluded.category, fields = excluded.fields;

insert into packages (id, game_id, category, label, price, sort, active) values
  ('rov-2', 'rov', 'คูปอง', '24 คูปอง (20+4 โบนัส) 30 Shell', 21, 2, true),
  ('rov-3', 'rov', 'คูปอง', '60 คูปอง (50+10 โบนัส) 75 Shell', 51, 3, true),
  ('rov-4', 'rov', 'คูปอง', '110 คูปอง (83+27 โบนัส) 135 Shell', 90, 4, true),
  ('rov-5', 'rov', 'คูปอง', '185 คูปอง (125+60 โบนัส) 225 Shell', 149, 5, true),
  ('rov-6', 'rov', 'คูปอง', '370 คูปอง (333+37 โบนัส) 450 Shell', 297, 6, true),
  ('rov-7', 'rov', 'คูปอง', '620 คูปอง (590+30 โบนัส) 750 Shell', 493, 7, true),
  ('rov-8', 'rov', 'คูปอง', '1,240 คูปอง (1178+62 โบนัส) 1,500 Shell', 985, 8, true)
on conflict (id) do update set
  label = excluded.label, price = excluded.price, category = excluded.category, active = true;

-- No 12-coupon pack (owner's choice). Hidden, not deleted, in case an old order points at it.
update packages set active = false where id = 'rov-1';
