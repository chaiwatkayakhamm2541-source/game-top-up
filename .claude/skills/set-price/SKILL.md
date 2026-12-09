---
name: set-price
description: คำนวณและตั้งราคาขายแพ็กเกจจากต้นทุน (Work out selling prices from cost and margin). Use when the owner says /set-price, "ตั้งราคา", "ปรับราคา", or asks if a price makes a profit.
---

# /set-price: ตั้งราคาจากต้นทุน

Read `.claude/MEMORY.md` first (the owner's pricing rules live there). Thai, with a %.

## 1. Inputs

- Which game / packs (or "ทั้งหมด").
- Cost per pack: from the owner, or the DB. Cost = `packages.cost` when set,
  else USD value × `usdRate` + `feePerPack` (see AGENTS.md "Unit cost").
  If the Neon tools are connected you may **read** (select only) `games`,
  `packages` and `shop_settings`; otherwise ask the owner to paste them from
  /admin → เกมและราคา.
- Target margin: ask if not in MEMORY.md (ROV started at cost + ~5%).

## 2. Work it out

For each pack show a table:

| แพ็ก | ต้นทุน | ราคาเดิม | ราคาใหม่ | กำไร/แพ็ก | กำไร % | ราคาเว็บทางการ |

Rules:
- Round to a whole baht, ending the owner prefers (ask once, save in MEMORY.md).
- Never below cost. Flag any pack with profit under ฿1 or under 2%.
- Selling price above the official web price → flag it (customers compare).
- Bigger packs should not cost more per unit than smaller ones; flag if they do.
- PlernPay adds random satang to the QR; ignore it in the price.

## 3. Apply

Prices are business data edited by the owner, not code. Give the owner the
table and say: /admin → เกมและราคา → แก้ช่อง "ราคาขาย" → บันทึก.
Only write to the database yourself if the owner explicitly asks **and**
confirms the final table; then update `packages.price` only, one statement,
and show the result. Never write costs into git. Save the margin rule the owner
picked in `.claude/MEMORY.md`.
