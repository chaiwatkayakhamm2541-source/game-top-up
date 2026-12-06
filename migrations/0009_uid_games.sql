-- UID top-up games: the boxes a customer fills in (per game) and pack groups.
-- games.fields: JSON list of {label, placeholder, options}. options = [] means a text box,
-- otherwise a dropdown. Empty list = the old single "player ID" (+ server) boxes.
alter table games add column if not exists fields jsonb not null default '[]'::jsonb;
alter table packages add column if not exists category text not null default '';
-- What the customer typed, with the label it had then: [{"label": "UID", "value": "123"}].
alter table orders add column if not exists account_info jsonb;

update games set fields = '[{"label":"UID / Player ID","placeholder":"1234567890123456","options":[]}]'::jsonb
  where id in ('animo', 'blood-strike', 'pubg-mobile', 'rov', 'free-fire') and fields = '[]'::jsonb;
update games set fields = '[{"label":"Username","placeholder":"Username บัญชีเกม","options":[]}]'::jsonb
  where id = 'roblox' and fields = '[]'::jsonb;
update games set fields = '[{"label":"UID","placeholder":"1234567890123456","options":[]},{"label":"เลขเซิร์ฟเวอร์ (Server)","placeholder":"เช่น 2061","options":[]}]'::jsonb
  where id = 'mobile-legends' and fields = '[]'::jsonb;
-- Server list is not known yet: with no options it is a text box. Add the options in /admin.
update games set fields = '[{"label":"UID","placeholder":"1234567890123456","options":[]},{"label":"เซิร์ฟเวอร์ (Server)","placeholder":"","options":[]}]'::jsonb
  where id = 'sword-of-justice' and fields = '[]'::jsonb;
update games set fields = '[{"label":"AID","placeholder":"1234567890123456","options":[]},{"label":"เซิร์ฟเวอร์ (Server)","placeholder":"","options":[]},{"label":"UID","placeholder":"เช่น 2xfh3s4c","options":[]}]'::jsonb
  where id = 'heartopia' and fields = '[]'::jsonb;

-- Packs, HIDDEN until the owner sets real prices in /admin -> เกมและราคา and ticks "แสดง".
-- The price here is only a placeholder (supplier cost + 10%, rounded up).
-- Costs are business data and are not stored here (set them in /admin).
insert into packages (id, game_id, category, label, price, sort, active) values
  ('animo-1', 'animo', 'คริสตัลลูมิน', '60 คริสตัลลูมิน', 35, 1, false),
  ('animo-2', 'animo', 'คริสตัลลูมิน', '300 คริสตัลลูมิน', 172, 2, false),
  ('animo-3', 'animo', 'คริสตัลลูมิน', '980 คริสตัลลูมิน', 500, 3, false),
  ('animo-4', 'animo', 'คริสตัลลูมิน', '2,178 คริสตัลลูมิน', 997, 4, false),
  ('animo-5', 'animo', 'คริสตัลลูมิน', '3,280 คริสตัลลูมิน', 1619, 5, false),
  ('animo-6', 'animo', 'คริสตัลลูมิน', '6,480 คริสตัลลูมิน', 3302, 6, false),
  ('animo-7', 'animo', 'คู่มือ', 'คู่มือเพื่อนร่วมทางขั้นสูง', 384, 7, false),
  ('animo-8', 'animo', 'คู่มือ', 'คู่มือเพื่อนร่วมทางของนักสะสม', 722, 8, false),
  ('animo-9', 'animo', 'บัตรรายเดือน', 'บัตรผ่านรายเดือน', 178, 9, false),
  ('blood-strike-1', 'blood-strike', 'Gold', 'Blood Strike 100+5 Gold', 31, 1, false),
  ('blood-strike-2', 'blood-strike', 'Gold', 'Blood Strike 300+20 Gold', 90, 2, false),
  ('blood-strike-3', 'blood-strike', 'Gold', 'Blood Strike 500+40 Gold', 143, 3, false),
  ('blood-strike-4', 'blood-strike', 'Gold', 'Blood Strike 1000+100 Gold', 281, 4, false),
  ('blood-strike-5', 'blood-strike', 'Gold', 'Blood Strike 2000+260 Gold', 559, 5, false),
  ('blood-strike-6', 'blood-strike', 'Gold', 'Blood Strike 5000+800 Gold', 1397, 6, false),
  ('blood-strike-7', 'blood-strike', 'Pass', 'Blood Strike Strike Pass Elite', 129, 7, false),
  ('blood-strike-8', 'blood-strike', 'Pass', 'Blood Strike Strike Pass Premium', 288, 8, false),
  ('roblox-1', 'roblox', 'Robux', '10 Robux', 5, 1, false),
  ('roblox-2', 'roblox', 'Robux', '20 Robux', 10, 2, false),
  ('roblox-3', 'roblox', 'Robux', '50 Robux', 28, 3, false),
  ('roblox-4', 'roblox', 'Robux', '80 Robux', 39, 4, false),
  ('roblox-5', 'roblox', 'Robux', '100 Robux', 44, 5, false),
  ('roblox-6', 'roblox', 'Robux', '120 Robux', 40, 6, false),
  ('roblox-7', 'roblox', 'Robux', '150 Robux', 49, 7, false),
  ('roblox-8', 'roblox', 'Robux', '160 Robux', 52, 8, false),
  ('roblox-9', 'roblox', 'Robux', '200 Robux', 65, 9, false),
  ('roblox-10', 'roblox', 'Robux', '240 Robux', 77, 10, false),
  ('roblox-11', 'roblox', 'Robux', '250 Robux', 81, 11, false),
  ('roblox-12', 'roblox', 'Robux', '280 Robux', 91, 12, false),
  ('roblox-13', 'roblox', 'Robux', '320 Robux', 103, 13, false),
  ('roblox-14', 'roblox', 'Robux', '350 Robux', 113, 14, false),
  ('roblox-15', 'roblox', 'Robux', '400 Robux', 128, 15, false),
  ('mobile-legends-1', 'mobile-legends', 'Diamonds', '172 Diamonds', 103, 1, false),
  ('mobile-legends-2', 'mobile-legends', 'Diamonds', '257 Diamonds', 150, 2, false),
  ('mobile-legends-3', 'mobile-legends', 'Diamonds', '706 Diamonds', 387, 3, false),
  ('mobile-legends-4', 'mobile-legends', 'Diamonds', '2195 Diamonds', 1136, 4, false),
  ('mobile-legends-5', 'mobile-legends', 'Diamonds', '3688 Diamonds', 1880, 5, false),
  ('mobile-legends-6', 'mobile-legends', 'Diamonds', '5532 Diamonds', 2831, 6, false),
  ('mobile-legends-7', 'mobile-legends', 'Diamonds', '9288 Diamonds', 4683, 7, false),
  ('mobile-legends-8', 'mobile-legends', 'Pass', 'Twilight Pass', 319, 8, false),
  ('mobile-legends-9', 'mobile-legends', 'Pass', 'One time Weekly', 71, 9, false),
  ('mobile-legends-10', 'mobile-legends', 'Pass', 'Elite Weekly Package', 31, 10, false),
  ('mobile-legends-11', 'mobile-legends', 'Pass', 'Epic Monthly Package', 151, 11, false),
  ('sword-of-justice-1', 'sword-of-justice', 'Jades', '60 Ornate Jades', 42, 1, false),
  ('sword-of-justice-2', 'sword-of-justice', 'Jades', '300 +30 Ornate Jades', 178, 2, false),
  ('sword-of-justice-3', 'sword-of-justice', 'Jades', '980 +120 Ornate Jades', 548, 3, false),
  ('sword-of-justice-4', 'sword-of-justice', 'Jades', '1980 +288 Ornate Jades', 1091, 4, false),
  ('sword-of-justice-5', 'sword-of-justice', 'Jades', '3280 +528 Ornate Jades', 1762, 5, false),
  ('sword-of-justice-6', 'sword-of-justice', 'Jades', '6480 +1296 Ornate Jades', 3412, 6, false),
  ('sword-of-justice-7', 'sword-of-justice', 'Pass', 'Monthly Pass', 178, 7, false),
  ('sword-of-justice-8', 'sword-of-justice', 'Pass', 'Basic Battle Pass', 343, 8, false),
  ('sword-of-justice-9', 'sword-of-justice', 'Pass', 'Advanced Battle Pass', 821, 9, false),
  ('sword-of-justice-10', 'sword-of-justice', 'Pass', 'Exquisite Treasures', 11, 10, false),
  ('pubg-mobile-1', 'pubg-mobile', 'UC', 'Pubg mobile 60 UC', 38, 1, false),
  ('pubg-mobile-2', 'pubg-mobile', 'UC', 'Pubg mobile 325 UC', 178, 2, false),
  ('pubg-mobile-3', 'pubg-mobile', 'UC', 'Pubg mobile 660 UC', 354, 3, false),
  ('pubg-mobile-4', 'pubg-mobile', 'UC', 'Pubg mobile 1800 UC', 871, 4, false),
  ('pubg-mobile-5', 'pubg-mobile', 'UC', 'Pubg mobile 3850 UC', 1696, 5, false),
  ('rov-1', 'rov', 'คูปอง', '12 คูปอง (1+11 โบนัส) 15 Shell', 12, 1, false),
  ('rov-2', 'rov', 'คูปอง', '24 คูปอง (20+4 โบนัส) 30 Shell', 22, 2, false),
  ('rov-3', 'rov', 'คูปอง', '60 คูปอง (50+10 โบนัส) 75 Shell', 53, 3, false),
  ('rov-4', 'rov', 'คูปอง', '110 คูปอง (83+27 โบนัส) 135 Shell', 94, 4, false),
  ('rov-5', 'rov', 'คูปอง', '185 คูปอง (125+60 โบนัส) 225 Shell', 156, 5, false),
  ('rov-6', 'rov', 'คูปอง', '370 คูปอง (333+37 โบนัส) 450 Shell', 311, 6, false),
  ('rov-7', 'rov', 'คูปอง', '620 คูปอง (590+30 โบนัส) 750 Shell', 517, 7, false),
  ('rov-8', 'rov', 'คูปอง', '1,240 คูปอง (1178+62 โบนัส) 1,500 Shell', 1032, 8, false),
  ('free-fire-1', 'free-fire', 'เพชร', '33 เพชร', 12, 1, false),
  ('free-fire-2', 'free-fire', 'เพชร', '68 เพชร', 22, 2, false),
  ('free-fire-3', 'free-fire', 'เพชร', '172 เพชร', 53, 3, false),
  ('free-fire-4', 'free-fire', 'เพชร', '310 เพชร', 94, 4, false),
  ('free-fire-5', 'free-fire', 'เพชร', '517 เพชร', 156, 5, false),
  ('free-fire-6', 'free-fire', 'เพชร', '690 เพชร', 208, 6, false),
  ('free-fire-7', 'free-fire', 'เพชร', '1052 เพชร', 311, 7, false),
  ('free-fire-8', 'free-fire', 'เพชร', '1801 เพชร', 517, 8, false),
  ('free-fire-9', 'free-fire', 'เพชร', '3698 เพชร', 1032, 9, false),
  ('free-fire-10', 'free-fire', 'บูยาห์พาส', 'บูยาห์พาส', 94, 10, false),
  ('free-fire-11', 'free-fire', 'สมาชิกเพชร', 'สมาชิกเพชร (สัปดาห์ รับ 450 เพชร)', 70, 11, false),
  ('free-fire-12', 'free-fire', 'สมาชิกเพชร', 'สมาชิกเพชร (เดือน รับ 2,600 เพชร)', 311, 12, false),
  ('free-fire-13', 'free-fire', 'สมาชิกเพชร', 'สมาชิกเพชร (สัปดาห์มินิ)', 36, 13, false),
  ('heartopia-1', 'heartopia', 'เพชรหัวใจ', '20 เพชรหัวใจ', 20, 1, false),
  ('heartopia-2', 'heartopia', 'เพชรหัวใจ', '60 เพชรหัวใจ', 38, 2, false),
  ('heartopia-3', 'heartopia', 'เพชรหัวใจ', '300+20 เพชรหัวใจ', 186, 3, false),
  ('heartopia-4', 'heartopia', 'เพชรหัวใจ', '680+50 เพชรหัวใจ', 370, 4, false),
  ('heartopia-5', 'heartopia', 'เพชรหัวใจ', '1280+90 เพชรหัวใจ', 695, 5, false),
  ('heartopia-6', 'heartopia', 'เพชรหัวใจ', '1980+150 เพชรหัวใจ', 1073, 6, false),
  ('heartopia-7', 'heartopia', 'เพชรหัวใจ', '3280+270 เพชรหัวใจ', 1776, 7, false),
  ('heartopia-8', 'heartopia', 'เพชรหัวใจ', '6480+570 เพชรหัวใจ', 3462, 8, false),
  ('heartopia-9', 'heartopia', 'สมาชิก', 'สมาชิกสมาคมลูกโอ๊กระดับต้น', 24, 9, false),
  ('heartopia-10', 'heartopia', 'สมาชิก', 'สมาชิกทางการลูกโอ๊กทองคำ', 111, 10, false),
  ('heartopia-11', 'heartopia', 'Pack', 'Festival Pack', 186, 11, false),
  ('heartopia-12', 'heartopia', 'Pack', 'Festival Pack Upgrade', 207, 12, false),
  ('heartopia-13', 'heartopia', 'Pack', 'Supreme Festival Pack', 365, 13, false)
on conflict (id) do nothing;
