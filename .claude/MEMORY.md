# Owner memory (ความจำของร้าน)

Things the owner corrected or asked for, so no agent has to be told twice.
`AGENTS.md` says **how the shop is built**; this file says **what the owner
likes and dislikes**. Read both before any work.

## How to use this file

- When the owner corrects your work or states a preference, add one line under
  the right heading **in the same change**: `- YYYY-MM-DD: what to do (why, if said)`.
- One fact per line, short, in the owner's words where possible (Thai is fine).
- If a new line contradicts an old one, replace the old one: the newest wins.
- Never put secrets, keys, account numbers or customer data here (the repo is
  readable by others).
- Facts about code (files, tables, flows) go in `AGENTS.md`, not here.

## Communication

- 2026-12-09: ตอบเป็นภาษาไทยเท่านั้น
- 2026-12-09: รายงานความคืบหน้าเป็น % และบอกขั้นตอนที่กำลังทำ
- 2026-12-09: อธิบายแบบคนไม่ใช่โปรแกรมเมอร์ บอกสิ่งที่เจ้าของต้องกดเองให้ชัดเป็นข้อๆ

## Business goals

- 2026-12-09: อยากให้ร้านทำงานเองให้มากที่สุด เจ้าของดูแลน้อยที่สุด
- 2026-12-09: การส่งของอัตโนมัติรอ API key จาก SuperSix (โค้ดเตรียมไว้แล้ว)
- 2026-12-09: ช่องทางรับเงิน: เลขบัญชีธนาคาร, PromptPay, TrueMoney
- 2026-12-09: เพิ่มเกมใหม่เรื่อยๆ
- 2026-12-13: ย้ายเว็บไป Cloudflare Workers แผนฟรี (Vercel Hobby พักเว็บเพราะใช้ฟังก์ชันเกิน) ใช้ Neon เดิม
- 2026-12-21: ทำทุกข้อได้เลยไม่ต้องถามซ้ำ ดันให้ดีขึ้น 10 เท่า ถ้าทำไม่ได้ให้รื้อทำใหม่ หาช่องทางใหม่ (ขาย/คนเข้า/รับเงิน) เสมอ
- 2026-12-21: หลังจบงานทุกครั้ง ตรวจ UX+UI ทั้งเว็บ ย่อให้สั้น ใช้ของเดิมซ้ำ ทำให้เร็วขึ้น (เอกสารก็ย่อ)

## Design and wording

- 2026-12-21: ชื่อร้านเหลือแค่ "SPACE TOPUP" ตัดคำว่า RTS ออกทุกช่องทาง รวมโลโก้ (ทั้งตัวอักษรทองและตัวหนังสือบนเสื้อมาสคอต) ภาพแชร์ลิงก์ ไอคอน แอปแชท และเลขสมาชิก (SPACE-100001)
- 2026-12-21: หน้าตาคงเดิม แต่ต้องพรีเมียม งานโปรดักชันใหญ่ ลื่น ไม่แลค ลูกโลกสมจริงแบบ Google Earth
- (owner's design picks are recorded with dates in AGENTS.md; add new likes/dislikes here)
- 2026-12-09: รูปแพ็ก (ถุง/หีบสมบัติ) ต้องดูเป็นงานโปรดักชัน ไม่เอาแบบวาดด้วยโค้ด/หน้าตา AI ทั่วไป ธีมสเปซแบบ SpaceX ล้ำๆ ทันสมัย มีมิติ ถุง/หีบใหญ่ โทเคน/คูปองเล็ก
- 2026-12-09: งานดีไซน์ให้ทำตัวอย่างหลายแบบ (เคยขอ 10 แบบไม่ซ้ำกัน) ให้เลือกก่อนใส่เว็บ
- 2026-12-09: เมนูด้านบนต้องไม่เบียด: โลโก้+ปุ่มชิดซ้าย, ปุ่ม Facebook อยู่ขวาสุด, ทุกหน้าใช้ขอบซ้าย-ขวาเดียวกันให้ดูเป็นมาตรฐาน
- 2026-12-09: รูปแพ็กเด้งนูน 2.5D ตอนชี้/แตะ และมีเงาจางๆ ตามขอบการ์ด
- 2026-12-10: หน้าแรกใช้ "แบบ 4" = จัดวางแบบสตูดิโอ (หัวข้อ "เติมเกมไว ราคาถูก สั่งเหมือนส่งยานขึ้นวงโคจร") ผสมพื้นหลังเดิมโลก + ดาวตก (ไม่เอาของ GetLayers เพราะต้องจ่ายค่าลิขสิทธิ์)
- 2026-12-10: ตรวจวรรณยุกต์ไทยทุกครั้งที่ทำตัวหนังสือไล่สี/ตัวใหญ่ (เคยทำ "สั่ง" ไม้เอกหาย, "ขึ้น" ไม้โทหาย) และห้ามตัดคำกลางคำบนมือถือ ต้องถ่ายภาพจอ 320-430px เช็กก่อนส่ง
- 2026-12-10: แนบภาพตัวอย่างให้ดูทุกครั้งที่ส่งงาน (ยกเว้นงานที่เป็นข้อความล้วน)

- 2026-12-11: หน้าเติม R coin (/wallet) และหน้าจ่ายเงิน (/topup/…) ทุกส่วนอยู่ตรงกลางจอ
- 2026-12-13: เปิด/ปิดแต่ละเกมได้ ("ปิดปรับปรุง" = โชว์เกมและแพ็กไว้ แต่ซื้อไม่ได้) และในหลังร้านกดแก้ไขแล้วฟอร์มเด้งขึ้นกลางจอ มีปุ่มบันทึกลอยติดจอ ไม่ต้องเลื่อนหา

## Money and safety rules

- Admin ticks "เงินเข้าแล้ว" before `done` stays the rule until the owner says otherwise.
- Every change goes through a pull request; never push straight to `main`.
- 2026-12-09: ดึงเรต SuperSix ผ่าน GitHub Actions ทุก 1 ชั่วโมง (repo เป็น private โควตานาทีจำกัด, เจ้าของเลือก A)
- 2026-12-09: ปิดช่องโหว่อีเมลแอดมิน: ต้องยืนยันอีเมลก่อนใช้งาน และนับเป็นแอดมินเฉพาะอีเมลที่ยืนยันแล้ว (เจ้าของเลือก 1A)

## Things the owner said no to

- No CAPTCHA / "are you human" checks (2026-12-07).
- 2026-12-09: Sword of Justice กลับมาขาย แพ็กใช้รูปหยกสีเขียวแทนโทเคน/คูปอง (3 แพ็กใหญ่ = ถุง/กล่องแบบ 7, 2, 6 ใส่หยก) พาสมีรูปของตัวเอง ราคาเริ่ม = ต้นทุน SuperSix +5% ปัดขึ้น เหมือน ROV
- 2026-12-09: Genshin Impact ขายแบบ ID/PASS (SuperSix ขอรหัสเกม) เจ้าของรู้ความเสี่ยงแล้วเลือก "ID/PASS แบบเข้ารหัส": เข้ารหัสก่อนเก็บ แอดมินกดดูเท่านั้น ลบเองเมื่อเสร็จ ราคา = ต้นทุน SuperSix +5% ปัดขึ้น รูปแพ็ก = คริสตัลจากรูป SuperSix
- 2026-12-10: home hero has no "mission log" card (owner: show the globe clearly); the globe follows the scroll down and turns with it (off for reduced motion).
- 2026-12-10: the home globe must stay on screen while scrolling the whole page (fixed behind content), not only inside the hero. Check every scroll level (hero, game picker, วิธีเติม, footer) on desktop + phone.
- 2026-12-10: owner wants the home globe to look like the real Earth (NASA pictures, city lights); keep text readable over it.
- 2026-12-10: home Earth shows real day/night by the current Thai time, and must NEVER make the site lag or stutter: cut or shrink anything that looks the same without it (owner: "ห้ามทำให้คนที่เข้ามาใช้บริการแลคหรือกระตุกเด็ดขาด").
- 2026-12-10: the Earth's night side must be nearly black like real night photos (only city lights + a faint outline), not grey land.
- 2026-12-11: owner wants a real R coin wallet: top-ups credited automatically after the PlernPay/SlipOK check (exact amount that arrived), admin only when the check fails; customers can pay packs with R coin (deducted at once, no slip, no bank tick). R coin = closed-loop store credit backed 1:1 by baht in the shop account: never give coins without money in, except promos kept separate; no transfers between customers, no cash-out.
- 2026-12-11: เกมลิงก์ Razer (Conquest of Nine Kingdoms): วิธีสร้างลิงก์ + รูปคู่มือใหม่ (`-v2`) อยู่ในขั้นที่ 3 ใต้ช่องใส่ลิงก์ ขั้นที่ 4 = "เสร็จสิ้น" ติดตามออเดอร์สดจนเติมสำเร็จ (ไม่เด้งไปหน้าออเดอร์แล้ว) ชื่อแพ็กในคู่มือตามแพ็กที่เลือก ไม่ใส่ตายตัว
- 2026-12-21: "ทำไมถึงกลับไปหน้าล๊อคอินใหม่" — any "confirm with Google" button must never sign the customer out; test Google flows on an iPhone-size screen (normal + "ดูแบบเดสก์ท็อป") before saying done, and use the review team (QA + security) on auth work.
- 2026-12-21: Razer link games: paste the link BEFORE paying (step 2), one link = one order.
