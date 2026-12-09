---
name: shop-check
description: ตรวจสุขภาพร้าน (Health check of the live shop - site up, errors, stuck orders, supplier credit, deploys). Use when the owner says /shop-check, "ตรวจร้าน", "ร้านโอเคไหม", or something seems wrong.
---

# /shop-check: ตรวจร้าน

Read-only. Change nothing; report in Thai with a traffic light per item.
Use whatever is connected; for anything you cannot reach, say so and tell the
owner where to look.

## Checks

1. **เว็บเปิดได้:** fetch `https://game-top-up-eosin.vercel.app` and one game
   page; note status code and time. (Blocked by the network here? say so.)
2. **การขึ้นเว็บล่าสุด:** Vercel tools, project `game-top-up` (team `rts25`):
   latest production deployment state; any `ERROR` in the last 3.
3. **Error ของระบบ:** Vercel runtime errors / logs for the last 24 h. Group by
   message; pay attention to payment, PlernPay, SlipOK, SuperSix, auth, cron.
4. **ออเดอร์ค้าง** (Neon tools if connected, **select only**):
   - `orders` with `status = 'slip_ok'` older than 15 minutes (paid, not topped up),
   - `orders` `pending` with a row in `order_slips` (slip not checked),
   - `wallet_topups` `pending` with `paid_at` or `slip_at`,
   - `supplier_orders` in an `unknown` or failed state.
   Exclude `is_test`. Show counts and order numbers only, never customer data.
5. **เครดิต SuperSix / เรท:** latest `supplier_rate_changes` row and whether a
   change waits for an admin; supplier balance if the supplier is connected.
6. **Cron:** last GitHub Actions run of "Supplier rate sync" (`gh api`), and
   whether the daily report ran (Discord is not readable here: ask the owner).

## Report (Thai)

- 🟢 / 🟡 / 🔴 per check, one line each.
- What the owner should do now, in order, with where to click.
- What you could not check and why.

If something is broken in code, propose a fix as a separate task (new branch
and PR, `qa-reviewer`, and `security-reviewer` for money paths).
