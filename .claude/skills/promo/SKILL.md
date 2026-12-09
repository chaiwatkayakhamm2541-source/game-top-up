---
name: promo
description: ทำโปรโมชันและโพสต์ขาย (Write a promotion post, caption or site notice). Use when the owner says /promo, "ทำโปร", "ทำโพสต์", "แคปชัน", or wants to announce a game, price or event.
---

# /promo: ทำโพสต์และโปรโมชัน

Hand the writing to the `content-writer` agent; this skill gathers the facts.

## 1. Facts (ask only what is missing, never invent)

- What: โปรอะไร / เกมไหน / แพ็กไหน / ราคาเท่าไร / ถึงวันไหน
- Where: Facebook, TikTok, ประกาศบนสุดของเว็บ, แถบสีแดงใต้ hero, Discord
- Prices: from the owner or the live catalog (`https://game-top-up-eosin.vercel.app`
  game page). If a promo price differs from the shop's current price, remind
  the owner to change it in /admin first, or customers will see a different price.

## 2. Write

Ask `content-writer` for the text with the facts above. Give 2 versions if the
owner did not choose a style. Shop link: https://game-top-up-eosin.vercel.app

## 3. Hand over (Thai)

- Text ready to copy, per platform.
- Where to paste: Facebook/TikTok by the owner; site notice and promo strip in
  /admin → ตั้งค่าร้าน (`promoTh` / `promoEn`, points split by •).
- If the owner liked or disliked a version, add a line to `.claude/MEMORY.md`.

Do not post anywhere yourself unless a connector for it is connected and the
owner asked you to post.
