---
name: add-game
description: เพิ่มเกมใหม่เข้าร้าน (Add a new game with its packs to the top-up shop). Use when the owner says /add-game, "เพิ่มเกม", or names a game to start selling.
---

# /add-game: เพิ่มเกมใหม่

Read `AGENTS.md` and `.claude/MEMORY.md` first. Report progress in Thai with a %.

## 1. Ask (only what is missing)

- ชื่อเกม และหมวด (FPS, MOBA, STRATEGY, RPG, CASUAL)
- ลูกค้าต้องกรอกอะไร: UID อย่างเดียว / UID + เซิร์ฟเวอร์ / Username / ลิงก์ Razer
- แพ็กเกจ: ชื่อแพ็ก และราคาขาย (หรือต้นทุนจาก SuperSix + กำไรที่ต้องการ, ใช้ /set-price)
- รูปปกเกม: ไฟล์จากเจ้าของ (ห้ามดึงรูปจากเว็บร้านอื่น)

## 2. Check the publisher allows reselling (required, AGENTS.md rule)

Search the publisher's terms of service for reselling top-ups / in-game currency.
Tell the owner in Thai what you found with the link. If it forbids reselling or
is unclear, stop and let the owner decide. Record the decision in
`.claude/MEMORY.md`.

## 3. Build (in a new branch, never on main)

- Cover: save under `public/games/<id>-v1.webp` (portrait, like the others). A
  **new file name** every time a cover changes (week-long browser cache).
- New migration `migrations/00NN_<id>_game.sql` (next free number; never edit
  an applied one), modelled on `migrations/0021_rov_game.sql`:
  - `insert into games (id, name, badge, color, image, sort, active, category, fields)` with
    `on conflict (id) do update`. `fields` = JSON list of
    `{label, placeholder, options}`; Razer link games set `topup_url` instead.
  - `insert into packages (id, game_id, category, label, price, sort, active)`.
  - Start **`active = false`** unless the owner said to show it now.
  - **Never put costs in the migration** (repo is public). Costs are set in
    /admin → เกมและราคา.
- No other code change should be needed. If one is, explain why first.

## 4. Check and hand over

- Run `npm run typecheck && npm test && npm run lint && npm run build`, then
  `npm run dev` and open `/game/<id>` to see packs and the input boxes.
- Use the `qa-reviewer` agent.
- Open a draft pull request, then tell the owner in Thai:
  1. merge the PR,
  2. /admin → เกมและราคา: ใส่ต้นทุน, ใส่ product code ของ SuperSix (ถ้ามี), ติ๊ก "แสดง",
  3. ลองสั่งด้วย "ส่งออเดอร์ทดสอบ".
- Offer `/promo` for a launch post.
