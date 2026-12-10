-- Owner 2026-12-11: new "ขั้นตอนสร้างลิงก์ชำระเงิน" picture (dark gold, Nine Kingdoms logo + RTS mascot).
-- New file name (week cache). Only replaces the old picture, never one an admin set by hand.
update games set guide_image = '/guides/conquest-nine-kingdoms-razer-link-v2.webp'
 where id = 'conquest-nine-kingdoms'
   and guide_image in ('', '/guides/conquest-nine-kingdoms-razer-link.webp');
