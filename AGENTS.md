# Game top-up shop — agent guide

Read this before changing code. `CLAUDE.md` imports this file, so Claude Code
and other agents (Codex, Cursor) follow the same rules.

## Project rules (from the owner)

- Reply to the owner in Thai.
- This repo started as a copy of WEB-RTS. **Never reuse WEB-RTS keys, database
  or payment account.** Every environment gets its own `.env` and its own
  database.
- **No secrets in git.** `.env` is ignored; only `.env.example` (no real values)
  is committed. If a key is ever committed, rotate it, don't just delete it.
- **Payments go to this shop's own PromptPay account** (`PROMPTPAY_ID`). Never
  commit a QR image or account number.
- **Before adding a game**, check that the publisher's terms allow reselling
  its in-game currency or top-ups.
- Admins come from `ADMIN_EMAILS` in `.env` plus the `admin_emails` table
  (managed in /admin), never hard-coded emails.
- Anything the owner may want to change (shop text, PromptPay, games, prices,
  admins) belongs in the database with an /admin editor, not in code.
- Report progress with a percentage and the current step.

## Memory and agent team

- **`.claude/MEMORY.md`** holds the owner's preferences and corrections. Read it
  with this file before any work. When the owner corrects you or states a
  preference, add a dated line there in the same change (rules at its top).
- Agents in `.claude/agents/` (Claude Code picks them up automatically):
  - `qa-reviewer`: runs the checks and tries the flow before work is called done.
  - `security-reviewer`: before merging anything touching payments, slips,
    wallet, SuperSix, orders, admin, auth, cron or env.
  - `content-writer`: Thai captions, promotions, notice bar text.
- Skills in `.claude/skills/` (owner types the slash command):
  `/add-game` new game + packs, `/set-price` prices from cost, `/promo` posts
  and notices, `/shop-check` read-only health check of the live shop.
- Workflow for a change: build → `qa-reviewer` → `security-reviewer` when money
  or access is touched → pull request for the owner.

## Stack

- TanStack Start (React 19, file routes in `src/routes/`), Vite, Tailwind v4.
- Postgres via `getSql()` from `@/lib/db`. With `DATABASE_URL` set it uses that
  database; without it, an in-memory PGlite (data resets on restart).
- `npm run dev` and `npm run build` apply `migrations/*.sql` to `DATABASE_URL`.
- Schema lives only in `migrations/*.sql` (applied in name order, tracked in
  `_migrations`). Add a new numbered file; never edit an applied one.
- Better Auth (`src/lib/auth/`): email/password always on; Google when
  `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Server functions that
  touch user data use `authMiddleware` and scope queries by `context.userId`.
- **Deployed on Cloudflare Workers (free plan) since 2026-12-13** (Vercel Hobby paused
  the shop for function usage). `npm run build` = Nitro preset `cloudflare-module` →
  `.output/` + `.output/server/wrangler.json` (merged from `wrangler.jsonc`); `npx wrangler deploy`
  ships it. Cloudflare's Git integration (Workers Builds) runs both on every push to `main`.
  A build with `VERCEL=1` still makes the old Vercel output. Owner steps: `docs/cloudflare-deploy.md`.
- On Workers: the DB is reached over **Neon's HTTP API** (`src/lib/neon-http.server.ts`; a
  Worker can't keep the `pg` pool between visitors), so **no multi-statement transactions**
  (keep every money step one SQL statement). Better Auth uses the same HTTP dialect.
  `isWorkersRuntime()` / `isProductionDeploy()` / `visitorIpHeaders()` live in `src/lib/runtime.ts`
  (never test `VERCEL_ENV` directly). No slip OCR on Workers (slips without SlipOK wait for an admin).
  Web Push goes out with `fetch`; the VAPID key pair is made once and kept in `app_secrets`
  (migration 0035) unless `VAPID_*` env vars are set.
- Cron: `wrangler.jsonc` `triggers.crons` → `server/plugins/cloudflare-cron.ts` calls the
  `/api/cron/*` routes inside the Worker (hourly `7 * * * *`: supplier rate + SuperSix status;
  `0 1 * * *`: morning report). `CRON_SECRET` is only needed for calling them from outside.
- Free plan limits: 10 ms CPU per request (DB/network waits don't count), 100k requests/day.
  A password sign-in (scrypt) costs ~85 ms CPU; if visitors see "Error 1102", the fix is
  Workers Paid ($5/month), no code change. Pages poll only while their tab is visible.
- Test the Cloudflare build locally: `npm run build`, a Postgres + `scripts/neon-http-shim.mjs`,
  `.dev.vars` (`DATABASE_URL`, `NEON_FETCH_ENDPOINT=http://127.0.0.1:4444/sql`, `SHOP_ENV=local`),
  `npx wrangler dev`, then `E2E_LOCAL_URL=http://localhost:8787 npm run test:e2e`.

## Where the shop lives

| What | Where |
| --- | --- |
| Shop name, tagline (`*word*` = red), contact, notice, PromptPay | DB `shop_settings`, edited in /admin → ตั้งค่าร้าน (`src/components/admin/settings-tab.tsx`) |
| Games, packages, prices | DB `games` / `packages`, edited in /admin → เกมและราคา (`catalog-tab.tsx`) |
| Admins | `ADMIN_EMAILS` + DB `admin_emails`, edited in /admin → แอดมิน |
| Server logic | `src/lib/shop/store.server.ts` (settings, catalog, admins), `orders.server.ts` |
| Server functions | `src/lib/shop/store.ts`, `src/lib/shop/orders.ts` |
| Client access to settings + catalog | `useShop()` from `src/lib/shop/use-shop.tsx` (root route loader) |
| Colors | `@theme` block at the top of `src/styles.css` |
| Space + strategy-game theme (owner 2026-12-07): black space with a static star tile (`public/stars.svg`), slanted header tabs, gold wordmark (first word of the shop name white, rest gold) | last block of `src/styles.css` ("Space + strategy-game command center theme") |
| Home page = "studio" layout (owner 2026-12-10 picked sample "แบบ 4" on /preview/space): centred headline = DB tagline (`*words*` = gradient second line), red + outline buttons (the "mission log" console was removed, owner 2026-12-10, so the Earth shows clearly), photo-real Earth on the home page (owner 2026-12-10: "เหมือนโลกมากที่สุด", then "กลางวันกลางคืนตามเวลาไทย" and "ห้ามแลคหรือกระตุกเด็ดขาด"): `PageGlobe` in `src/components/space/page-earth.tsx` = three.js shader (loaded after the page is idle, ~131 KB gz) portalled to `<body>`, fixed behind the WHOLE home page (owner: "เลื่อนลงแล้วลูกโลกไม่ลงมาตาม") so it stays on screen to the footer, rises a little with a CSS transform (`PAGE_LIFT`) and turns with the scroll (`SPIN_PER_PX`). Real sun: day/night line from the current date and time (Thailand faces the viewer, so at 2 AM Thai time it is night with city lights); `?earth-at=2026-12-11T05:00:00Z` shows another time for checking. Pictures `public/earth/*-v2.webp`: NASA Blue Marble day + Black Marble lights (public domain, from the three-globe example set), `aux-2k-v2.webp` = R our own generated clouds, G height (bump), B ocean (glint); 2k for phones / weak devices (~330 KB), 4k day for desktop (~780 KB), week cache. Speed rules: no antialias, pixel ratio and canvas area capped (canvas covers only the rows the Earth reaches), 12 fps idle / 30 fps while scrolling, nothing drawn while the tab is hidden, sun recomputed once a minute, still picture for reduced motion. Hero and cover strip are see-through (`.ls-hero-page`, `.page-earth`). Preview samples keep the dotted `cobe` globe (MIT) in `globe.tsx`; `/preview/space` sample 4 keeps the in-hero `placement="bottom"`) + meteors; then a drifting row of game covers, promo strip, track bar, game picker, feature cards (bento), วิธีเติม, stats row. `/preview/space` keeps the 4 samples (crystal moon, rift + R coin ring, studio, studio + Earth; not linked, noindex) | `src/components/studio-home.tsx`, `src/components/space/globe.tsx`, `src/components/space/lab-scenes.tsx`, `src/routes/index.tsx`, `src/routes/preview.space.tsx`, `.ls-*` / `.lab-*` at the end of `src/styles.css` |
| R coin wallet (owner 2026-12-07): header "R 0.00 +" is one link to `/wallet` (balance = sum of `wallet_ledger`, 1 R = 1 baht). `/wallet`: presets 50/100/300/500/1000 or a typed amount (10–50,000 whole baht) → OK → `/topup/RC-YYMM-NNNNN` with the QR (PlernPay amount + satang when set, else PromptPay) + slip. Coins are added automatically when PlernPay confirms the QR (credit = the amount that arrived) or SlipOK verifies a slip (bank ref + amount + receiver; not when the top-up had a PlernPay QR or the amount matches a recent PlernPay payment, so one transfer can't count twice); otherwise an admin ticks "เงินเข้าบัญชีแล้ว", may type the amount that really arrived (`wallet_topups.credited_amount`), and presses "เติมเหรียญให้" in /admin → เติม R coin (owner 2026-12-11). **Manual credit / deduction (owner 2026-12-14)**: /admin → เติม R coin has a card on top: search an account (email / name / SPACE-UID), choose + or −, amount (max 50,000, 2 decimals), required reason, review step, confirm. `adjustCoins` (`coins.server.ts`) is one SQL statement, ledger `reason = 'admin'`, `ref = manual:<requestId>` (a double click counts once), `created_by` = admin email, `note` (migration 0037); a deduction never takes the balance below 0. The customer sees "แอดมินเติมให้ / แอดมินปรับยอด (หัก)" with the reason in /wallet. Recent changes listed under the card. All other credits go through `creditTopup` (one SQL statement, ledger `ref` unique, so never twice). Balance row per user in `wallet_accounts` (CHECK balance >= 0, migration 0033), kept in step with `wallet_ledger`. **Pay with R coin** (owner 2026-12-11): the pay step of UID games, Razer-link games and the cart has `PayMethodPicker` (QR / R coin). `payOrderWithCoins` locks the order, deducts only if balance >= price, writes ledger `order:<id>` and marks the order `slip_ok` with `slip_check.provider = "rcoin"` in one statement (no slip, no bank tick; done without the checkbox), then Discord + SuperSix auto-fulfil as any paid order. Rejecting a coin order refunds once (ledger `refund:<id>`), refused when already done or a SuperSix buy is live. /wallet lists the movements. Discord alert on PlernPay paid / slip / auto credit. Race check against real Postgres: `scripts/coins-race-check.ts` Top-up slips go through SlipOK too (when set); the bank transaction ref (`wallet_topups.slip_trans_ref`, migration 0025) and the image hash are checked against orders AND top-ups, so one transfer pays for one thing only (security review 2026-12-09). Both sides first claim the slip in `slip_claims` (`claimSlip` in `slip-claims.server.ts`, migration 0026: `hash:<sha256>` / `ref:<transRef>`, one statement) so two pages sending the same slip at once can't both win. /admin → เติม R coin shows the SlipOK result under "ดูสลิป". Both pages are one centred column (`.wallet-page`, owner 2026-12-11). Migration 0017 | `src/lib/shop/wallet.ts` (pure), `wallet.server.ts`, `coins.server.ts`, `src/components/coin-pay.tsx`, `wallet-fns.ts`, `use-wallet.ts`, `src/routes/wallet.tsx`, `topup.$topupId.tsx`, `src/components/admin/wallet-tab.tsx` |
| Admin dashboard (owner 2026-12-11, from the sales-analysis pictures): /admin → แดชบอร์ด (first tab): range chips วันนี้ / 7 วัน / 30 วัน / เดือนนี้, KPI cards (sales, profit + margin, orders, average order, % vs previous period), bar chart (per hour for today, else per day), best-selling games and packs, new vs returning customers, R coin topped up / spent / refunded / held. Only `done`, non-test orders; Bangkok time; cart lines counted per pack. Customer id = account for web orders, contact for LINE/Discord. Later (not built): customer segments, data checks, report by email | `src/lib/shop/dashboard.ts` (pure, tested), `adminDashboard` in `orders.server.ts` / `orders.ts`, `src/components/admin/dashboard-tab.tsx`, `.dash-*` at the end of `src/styles.css` |
| Home game picker: all games in one grid first (owner 2026-12-07), filter chips ทั้งหมด / แยกหมวด (grouped) / one category (FPS, MOBA, STRATEGY, RPG, CASUAL; unknown ones after, empty = OTHER) and strategy-game unit cards (hotkey letters removed, owner 2026-12-07) | DB `games.category` (migration 0013), edited in /admin → เกมและราคา; `GameGrid` in `src/routes/index.tsx` |
| Cart (owner 2026-12-07): trolley + count next to the R coin ("+1" pops on add), − n + on every pack (game page), `/cart` pays everything with ONE QR / one order number. Kept in the browser (localStorage `rts-cart-v1`), priced from the live catalog at checkout. Cart orders: `orders.items` (migration 0014, lines with qty, unit price, unit cost, UID boxes per game, Razer links); `account_info` lists every line so /admin + CSV show the whole cart; `game_id`/`package_id` = `cart` when mixed. Link games paste one Razer link per pack on the order page after paying (`setCartLinks`) | `src/lib/shop/cart.ts`, `src/components/cart-button.tsx`, `src/routes/cart.tsx`, `createCartOrder` / `setCartLinks` in `orders.server.ts`, `CartLinksCard` in `order.$orderId.tsx` |
| Countdowns on every waiting screen (owner 2026-12-07): "mission timer" ring (radar sweep, emptying gradient ring + comet, 60 second ticks, dropping digits, last-minute red pulse) on the order page (15-min top-up wait, red) and the PlernPay "checking" wait (gold); radar loader while the QR is made; waiting cards turn dark with a scan line | `src/components/magic/mission-timer.tsx`, `.mt-*` in `src/styles.css`, used in `order.$orderId.tsx` and `auto-pay.tsx` |
| Receipt email (owner 2026-12-07; test button "ส่งเมลทดสอบ" in /admin → ตั้งค่าร้าน sends a sample to the signed-in admin, `adminTestEmail`): when an admin marks an order `done`, the customer gets "คำสั่งซื้อ #… - สำเร็จ" (dark card, shop name only, no address; order no., date, name, every line with UID / Razer link, price, red total, button to the order page). Sent once (`orders.receipt_sent_at`, migration 0015) via the same Gmail SMTP as password reset (`SMTP_USER` / `SMTP_PASS`); a failed send never blocks `done`. The order page hides the order summary once the customer has paid / sent the slip (it goes by email) | `sendOrderReceiptEmail` in `src/lib/auth/mailer.server.ts`, `sendReceipt` in `orders.server.ts`, `showFacts` in `order.$orderId.tsx` |
| Admin order alerts (owner 2026-12-07): Discord channel webhook, posted when PlernPay confirms money (`markPaid`), a slip is kept (`attachSlip`) or the Razer link(s) arrive (`setOrderLink` / `setCartLinks`). Webhook URL in DB `shop_settings.discordWebhook` (admin only, never in the public settings), else `DISCORD_WEBHOOK_URL`; "ส่งแจ้งเตือนทดสอบ" in /admin → ตั้งค่าร้าน. A failed alert is only logged. No customer email, costs or Razer link in the message | `src/lib/shop/discord.ts` (pure), `admin-notify.server.ts`, `adminTestDiscord` in `store.ts` |
| Sign in returns to the page you left (`/login?next=`, same-site paths only via `safeNext`); `LoginLink` adds it. The game page reopens the pay step with `?pack=&step=`; UID boxes (game page and cart) are kept in sessionStorage while away | `src/lib/login-next.ts`, `src/components/login-link.tsx`, `src/lib/form-draft.ts` |
| Shop hours (owner 2026-12-08: CLOSED 23:00-02:00 Bangkok, crosses midnight; badge and admin show the closed window "ปิด 23:00 - 02:00 น." = closeTime - openTime): badge bottom right of every shop page with the mascot on top (open/closed, hours, Bangkok clock, time to next change; "−" folds it to a pill; phones: above the menu, slim above the game page's sticky bar). Outside the hours customers browse and fill the cart but cannot pay: next/pay buttons locked + red notice, and the server refuses `createOrder` (30 min grace for slip flows that pay first), `startAutoOrder`, `checkoutCart`, `renewPayment`, `getPayQr`, `createWalletTopup` with `error: "closed"`. An order already started keeps going; slips can always be sent. Settings `hoursOn` / `openTime` / `closeTime` in `shop_settings`, edited in /admin → ตั้งค่าร้าน (no migration) | `src/lib/shop/shop-hours.ts` (pure), `use-shop-hours.ts`, `src/components/shop-hours.tsx`, `paymentBlock` in `store.server.ts`, `.hours-*` at the end of `src/styles.css` |
| Maintenance mode (owner 2026-12-08: "กำลังปรับปรุง"): switch + Thai/English message in /admin → ตั้งค่าร้าน (`shop_settings` `maintenance` on/off, `maintenanceTh` / `maintenanceEn`; no migration). When on, every page in `ShopShell` shows only the maintenance screen (logo, message, contact, small "admin sign in" link) to non-admins; `/login`, `/reset-password` and `/admin` stay open, and admins see the whole shop with a yellow banner. The server refuses new orders, QRs and R coin top-ups from non-admins with `error: "maintenance"` (`paymentBlock`); `getPayQr` returns nothing | `src/components/maintenance.tsx` (`MaintenanceGate`), `paymentBlock` in `store.server.ts`, `.maint*` at the end of `src/styles.css` |
| Automatic top-up through SuperSix (owner 2026-12-08, **waiting for SuperSix's order API docs**): after payment, each pack is bought from SuperSix with the customer's Razer link / UID. Switch in /admin → ตั้งค่าร้าน (DB `autoFulfil` off by default, `autoFulfilMode` "admin" = admin ticks bank + presses "ส่ง SuperSix" / "payment" = right after PlernPay or SlipOK-verified, `supplierMinBalance` Discord alert). Product code per pack `packages.supplier_code` (เกมและราคา). Every pack attempt logged in `supplier_orders` (migration 0018); a partial unique index allows one live attempt per pack, so a pack is never bought twice; a broken call is `unknown` and never re-sent until an admin confirms it wasn't bought. Success → `done` + receipt email; failure / no code / low credit → stays `slip_ok` for admins + Discord. Status polled by the order page, "เช็กสถานะ", and `/api/cron/supplier-orders` (GitHub Actions). `SUPPLIER_MOCK=1` = pretend supplier off production. To finish: fill the TODOs in `supersix.server.ts`, set `IMPLEMENTED = true`, key in Vercel `SUPERSIX_API_KEY` only. Vercel has no fixed IP | `src/lib/shop/fulfil.ts` (pure), `fulfil.server.ts`, `fulfil-fns.ts`, `suppliers/`, `auto-fulfil-card.tsx`, `FulfilCell` in `orders-tab.tsx` |
| Header + layout tidy (owner 2026-12-09: "เมนูเบียดกันเกินไป"): one container `--shell-w` (max 1600px, gutter `--gutter`) for the header, home hero/sections, pages and footer so every edge lines up. Header = logo + tabs on the left, tools on the right in groups split by thin lines (hours │ R coin + cart │ EN + account │ **Facebook far right**); tools never shrink, so the balance and name aren't cut to "…" (the name hides under 1360px, tab icons under 1240px); 760-999px puts the tabs on a second scrolling row | `ShopHeader` in `src/components/shop-shell.tsx`, "Layout tidy" block at the end of `src/styles.css` |
| Owner round 2026-12-08: shop-hours chip **top right** in the header (dropdown card); Facebook "f" icon replaces "ติดต่อแอดมิน" (`shop_settings.facebookUrl`, ตั้งค่าร้าน); contact dock bottom right (mascot + "แชทกับแอดมิน") opens our own live chat (see the Live chat row; Zaapi was dropped); nav tabs with icons, Home active only on `/` (no double white tab); moving starfield (two CSS layers, transform only, off for reduced motion; no backdrop blur on panels) | `src/components/shop-hours.tsx`, `contact-widget.tsx`, `shop-shell.tsx`, `.starfield` in `src/styles.css` |
| Live chat (owner 2026-12-08, our own, replaces Zaapi): "แชทกับแอดมิน" opens a chat window in the page (every `ContactAdmin` button too). Customers must sign in to chat (admin sees name, UID, recent orders). The order page has "💬 สอบถามออเดอร์นี้" (`ContactAdmin message=`, `openChat(text)` in `chat-widget.ts`) which opens the chat with the order number typed in; order numbers in customer messages are links for admins (`linkParts(text, true)`). Admins answer in /admin → แชท (filters ยังไม่อ่าน / เปิดอยู่ / ปิดแล้ว, search, quick replies in DB `chat_quick_replies`, close / mark unread) or in the **admin chat app** `/admin/chat`: its own PWA (manifest `public/chat/manifest-v5.webmanifest`, scope /admin/chat, icon = SpaceX/HUD orbit node like the วิธีเติม phases (dark round node, dashed ice radar ring, white line chat bubble, no text chip since 2026-12-21; owner 2026-12-08), files `public/chat/*-v5-*`, service worker `public/chat-sw.js` = push only, no cache), download card + QR in /admin → แชท. Phone alerts via Web Push: Vercel env `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` only (never git); iPhone needs the app on the home screen (iOS 16.4+). Realtime = polling (3 s open chat, 45 s idle customer with a conversation, 5 s inbox), paused when the tab is hidden. Text cleaned (`cleanBody`), shown as plain text; pictures = JPEG/PNG/WebP data URLs shrunk in the browser (≤600 KB). Customer limits: 30 messages / 5 min, 8 pictures / 10 min. Maintenance: customers can't send. The shop's Grok PWA tags are skipped on /admin/chat (`isDocumentPath`). Migration 0022 | `src/lib/chat/` (`chat.ts` pure, `chat.server.ts`, `chat-fns.ts`, `push.server.ts`), `src/components/contact-widget.tsx`, `src/components/chat/`, `src/components/admin/chat-tab.tsx`, `src/routes/admin_.chat.tsx`, "Live chat" block at the end of `src/styles.css` |
| Pay step (owner 2026-12-08): QR centred, no slip box up front. PlernPay on → rocket countdown while it checks, slip to admin only if the check fails; PlernPay off → "โอนเงินแล้ว" reveals the slip box. Rocket countdown (`RocketCountdown`, reuses the how-to rocket path) replaced the mission timer on order / top-up pages | `src/components/auto-pay.tsx`, `magic/rocket-countdown.tsx`, `space/icons.ts`, `razer-link-order.tsx`, `uid-order.tsx` |
| Admin test orders (owner 2026-12-08): admins can skip payment on the pay step ("ข้ามการจ่าย (ทดสอบ)") or send one from /admin → ออเดอร์ "🧪 ส่งออเดอร์ทดสอบ". `orders.is_test` (migration 0019): never sent to SuperSix, left out of sales, pack sold counts and CSV, Discord says test, `done` without the bank tick | `adminSkipPayment` / `adminCreateTestOrder` / `markTest` in `orders.server.ts`, `TestOrderForm` in `orders-tab.tsx` |
| Profile (owner 2026-12-08): every account gets its own UID `SPACE-100001…` (shown as `SPACE-`; admin search still accepts the old `RTS-` form) (`user_profiles`, migration 0019), avatar (click the photo, resized to 256px data URL), name, change password / reset link, 2FA (Better Auth `twoFactor`, TOTP + backup codes; login asks for the code) | `src/routes/profile.tsx`, `src/lib/profile/`, `login.tsx`, `src/lib/auth/server.ts` |
| /orders search (owner 2026-12-08): text search + from/to dates; date boxes take typed dates like `1/11/2569` (BE or CE, short forms filled from today) or a calendar | `src/lib/date-input.ts` (pure), `src/components/date-field.tsx`, `src/routes/orders.tsx` |
| /admin is dark (owner 2026-12-08: "สบายตา"), scoped to `.page:has(.tabs)` | "Owner 2026-12-08 round" block at the end of `src/styles.css` |
| 404 page (unknown links and unknown games) inside the shop header/footer | `src/components/not-found.tsx`, `notFoundComponent` in `__root.tsx` |
| Step-1 "next" bar shows the chosen pack + price and sticks to the bottom on phones (`StepNav summary`) | `src/components/razer-link-order.tsx`, `.step-nav.is-sticky` in `src/styles.css` |
| Link-share card (owner 2026-12-10: "ลิงค์เวลาวางหรือแชร์ทำให้ขึ้นเป็นภาพ"): og/twitter tags from `shareMeta` (absolute URLs from `siteOrigin`, full URL from `BETTER_AUTH_URL` or Vercel's production domain). Shop card `public/brand/og-v3.jpg` (owner's logo + slogan, 1200x630); owner picked this card for every link, game pages too (migration 0032 cleared the per-game cards). A game can still get its own card in `games.share_image` (migration 0031, /admin → เกมและราคา "รูปตอนแชร์ลิงก์"; unused files `public/og/game-<id>-v2.jpg`: cover + logo + game name). (The Grok template middleware that used to rewrite these tags was removed 2026-12-20.) Tags sit in the root head, so crawlers get them during maintenance too. New picture = new file name (week cache); Discord/Facebook cache cards, use Facebook's Sharing Debugger to refresh | `src/lib/share-meta.ts` (pure), `src/routes/__root.tsx`, `head` in `game.$gameId.tsx`, `scripts/grok-pwa-shared.mjs` |
| Page background (older note): plain dark gray `#313338` everywhere (text on the page is light, white cards keep dark text); **login page** (owner 2026-12-08) shows the site's space theme, not game covers: the global starfield + drifting nebula glows, twinkles and a rare meteor (transform/opacity only, still for reduced motion) | `src/components/page-backdrop.tsx` (used in `login.tsx`) + `.login-space` / `.ls-*` at the end of `src/styles.css` |
| Brand (owner 2026-12-07, **renamed 2026-12-21 to just "SPACE TOPUP"**: the word RTS was taken out of the name, logo, share card, icons, chat app, UID prefix (`SPACE-100001`, old `RTS-` still searched) and DB, migration 0044). Header shows the owner's logo image (mascot + wordmark, `logo-v3-*.webp`, gold "RTS" lettering and the shirt text removed) instead of the text name; favicon/apple icon = mascot head (`icon-v2-*`); share image `og-v3.jpg`; login mascot + chat widget use the cleaned mascot cutouts (`mascot-thumbs-v3-260.webp`). Files have a version in the name (`-v3`): to change one, add the next number, don't overwrite (week-long cache). Internal keys keep the old `rts-` prefix on purpose (localStorage `rts-cart-v1`, `rts-view-v1`, cookie `rts_gsu`, HKDF label `rts-order-secrets`): renaming them would empty customers' carts or make stored game passwords unreadable. Original files + character sheet: project files `brand/` and `mascot/` (the originals still say RTS) | `public/brand/`, `brand-logo-full` in `shop-shell.tsx`, `.hero-orb` in `src/routes/index.tsx`, icons/og in `__root.tsx` |
| Colours (owner 2026-12-07: "ล้ำยุคแบบ SpaceX", built on the Holo Glass layout): black space, faint 64px grid (Magic UI Grid Pattern), white/silver hairlines, one ice-blue accent `#9fd8ff`, white "active" chips with black text, border beam round the mission panel + track bar, silver sweep on section titles. Buttons keep the old red slanted style (owner's pick). Customer-page cards are dark glass (colour tokens flipped inside `.card`). Game picker and globe deliberately unchanged; /admin keeps white cards | last two blocks of `src/styles.css` ("SPACE TOPUP rebrand" + "SpaceX-style Magic UI touches") |
| Phone menu + profile (owner 2026-12-07): under 760px the header tabs hide and a bottom bar shows หน้าหลัก / เติมเกม / **โปรไฟล์** (raised orb in the middle, beam ring) / ติดตาม / วิธีเติม. `/profile`: avatar, name, email, R coin balance (number ticker) + "เติม R coin", menu (my orders, cart, how-to, language, contact, admin for admins, sign out); signed out = logo + sign-in button. The game page's sticky "next" bar sits above the menu | `src/components/mobile-tabbar.tsx` (in `ShopShell`), `src/routes/profile.tsx`, `SignOutButton` in `src/lib/auth/gates.tsx`, `.tabbar*` / `.profile*` in the last block of `src/styles.css` |
| Magic UI button + page effects (owner 2026-12-07, MIT, plain JS/CSS): Ripple on tap (buttons, packs, menu, tabs), Shimmer sweep on every red button, lift + glow on hover, press-in on tap, Magic Card spotlight following the mouse (how-to cards, packs, R coin presets, profile rows), Number Ticker on R coin balances. Game picker left alone. Off for reduced motion | `src/components/magic/magic-effects.tsx` (mounted in `__root.tsx`; selectors `RIPPLE` / `SPOT`), `number-ticker.tsx`, `.mu-ripple*` in the last block of `src/styles.css` |
| HUD panels everywhere (owner 2026-12-08, liked the วิธีเติม style): customer cards, mission panel, track bar, step bar and login card are square-ish with ice corner brackets (gold when an order is done); step numbers are orbit nodes with a dashed radar ring; the step bar is a little route with a progress line (`--p` set by `:has(li:nth-child(n).is-current)`); the chosen pack gets white brackets | last block of `src/styles.css` ("HUD panels everywhere") |
| Package card tags + sold count (owner 2026-12-07): "ขายแล้ว N แพ็ก" under every pack; per game the top seller gets "ขายดี" (red) and the runner-up "แนะนำ" (gold) automatically. Counts `done` orders only, every channel, cart lines included. Below the minimum (default 3) the admin's own tag shows; once sales decide, admin tags saying ขายดี/แนะนำ are dropped, others ("คุ้มค่า") stay. Switches + minimums in /admin → ตั้งค่าร้าน (`shop_settings` keys `showSold`, `soldShowMin`, `autoBadges`, `badgeMinSold`) | `src/lib/shop/pack-sales.ts` (pure rules), `getPackSales` + `getCatalog` in `store.server.ts`, `game.$gameId.tsx`; admin tag text in DB `packages.tag` |
| Home page game picker (portrait covers, black fade, bold white name (no frame); games with no packs = "เร็วๆ นี้") | `src/routes/index.tsx` `GameGrid`, `.cover-*` in `src/styles.css`; covers in `games.image` |
| Red strip under the hero: static shop text (no longer a marquee, owner 2026-12-07), DB `shop_settings.promoTh` / `promoEn` (points split by •), edited in /admin → ตั้งค่าร้าน. "วิธีเติม" = SPACE mission route (owner 2026-12-07): 4 phases on one flight path (orbit nodes with line icons, HUD panels with corner brackets, Magic UI animated beam along the path, last phase gold; vertical on phones) | `PromoStrip` / `HowTo` + `HOW_ICONS` in `src/routes/index.tsx`, `.promo-static` / `.how-route` `.how-*` (last block) in `src/styles.css` |
| Magic UI effects (MIT, adapted to plain CSS, no `motion`): marquee component (no longer used on the home page), shine border (buyable game cards, chosen pack, login card), sheen (hero, wizard next/send, login buttons), blur-fade (every page on load), pop on "เติมสำเร็จ" | `src/components/magic/` (keep its `LICENSE.md`), `.mu-*` in the last block of `src/styles.css` |
| Pack card pictures (owner 2026-12-08): token / coupon art drawn for the shop (SVG, own drawing, no other shop's graphics), more cards as the price rises, a bag for high packs, treasure chest for the biggest. C9 `c9k-token-1…11`, ROV `rov-coupon-1…11` (uses 1,2,3,5,7,9,11). Per pack in DB `packages.image` (migration 0023), edited in /admin → เกมและราคา ("รูปแพ็ก"); paths checked by `packImage`. Files are versioned (`-v1`): add `-v2`, don't overwrite. Generator script is not in git; edit SVGs directly or redraw. **Big packs (owner 2026-12-09)**: rendered vaults `c9k-vault-1…5` / `rov-vault-1…3` (`.webp`, transparent) from the owner's pick of a 10-style Canva sample (styles 7 cryo pouch → 2 orbital hex-vault → 6 booster relic box), more tokens/coupons round the box as price rises (migration 0024). **Sword of Justice (owner 2026-12-09, migration 0027)**: green jade (หยก) instead of tokens: `-v3` files since migration 0028 (owner round 2): the jade cut from the SuperSix pack art, piled up in `soj-jade-1…3.webp` and filled into the three vaults `soj-vault-1…3.webp`; the passes are the SuperSix pass pictures as they are (`soj-pass-*-v3.png`, cut out + sharpened); portrait cover `sword-of-justice-v4.webp` from the owner. Pictures pop in 2.5D on hover/tap, faint inner shadow round the card | `public/packs/`, `.package-art` at the end of `src/styles.css`, `game.$gameId.tsx` |
| Genshin Impact + game passwords (owner 2026-12-09, migration 0030): SuperSix tops Genshin up by signing in (ID/PASS), owner chose "ID/PASS แบบเข้ารหัส" after being told the risk (HoYoverse warns against sharing accounts). A box in `games.fields` with `"secret": true` (admin line: 5th part `secret`) is a password box: `type=password`, never in form drafts, and the server stores only `SECRET_MASK` in `account_info` / `items` / `player_id` / `server_id` (so CSV, email, Discord never see it). The password is sealed with AES-256-GCM (order number as extra data) in `order_secrets`; key = `ORDER_SECRET_KEY` (Vercel only) else derived from `BETTER_AUTH_SECRET`; no key = order refused (`error: "secret"`). Admins press "🔒 ดูรหัสผ่าน" in /admin → ออเดอร์ (shown 60 s, each look counted in `revealed_*`). Deleted on done / rejected (admin or SuperSix auto) and by the hourly + daily crons after `SECRET_DAYS` (3). SuperSix gets the real value via `unmask` only at `placeOrder`. Packs: 6 Genesis Crystal packs, pictures `gi-crystal-1…3` + `gi-vault-1…3` (crystal cut from the SuperSix pack art, vaults = ROV vaults filled with crystals), cover `genshin-impact-v1.webp` (owner's Paimon image) | `src/lib/shop/secret-box.ts` (pure crypto), `order-secrets.server.ts`, `splitSecrets` / `SECRET_MASK` in `game-fields.ts`, `SecretReveal` in `orders-tab.tsx`, `.secret-*` at the end of `src/styles.css` |
| Top-up type + UID box rules (owner 2026-12-09): `games.topup_type` `uid` / `idpass` (migration 0029; ประเภทการเติม in /admin → เกมและราคา), home filter row "วิธีเติม": ทุกแบบ / เติมแบบ UID / เติมแบบ ID-PASS (+ เติมผ่านลิงก์ Razer when a game has `topup_url`), combined with the category chips. Boxes (`games.fields`) take an optional help line and a digits rule; admin line = `label | example | options | help line | ตัวเลข 12-18`. ROV = UID digits 12-18; Sword of Justice = UID + server dropdown "SouthEast Asia (20501)" (as SuperSix asks). One box component for the game page and cart | `src/lib/shop/game-fields.ts` (pure), `src/components/game-field-input.tsx`, `GameGrid` in `src/routes/index.tsx`, "Top-up type filter" block at the end of `src/styles.css` |
| Desktop view on phones (owner 2026-12-10: "ดูแบบเดสก์ท็อป"): /profile menu row "ดูแบบเดสก์ท็อป เปิด/ปิด" and a footer link (touch screens only) switch the viewport to 1280px wide, like a browser's "desktop site". Saved per device in localStorage `rts-view-v1`; the page reloads and an inline script at the top of `<body>` widens the viewport before the first paint. While on, a big white "📱 กลับเป็นแบบมือถือ" pill sits bottom centre. The router adds a second viewport tag after hydration, so `setViewport` changes every one (a MutationObserver keeps them on 1280) | `src/lib/desktop-view.ts` (pure), `src/components/desktop-view.tsx`, `__root.tsx`, `legal-footer.tsx`, `ProfileMenu` in `profile.tsx`, `.view-back` / `.view-switch` at the end of `src/styles.css` |
| Per-game "ปิดปรับปรุง" switch (owner 2026-12-13: "อยากให้โชว์เกมส์ แต่ปิดปรับปรุง"): `games.paused` (migration 0036), quick switch "เปิดขาย / ปิดปรับปรุง" on each game row in /admin → เกมและราคา (`adminSetGamePaused`) and a tick in the editor. A closed game stays on the home grid (amber card, "🔧 ปิดปรับปรุง"), its page shows the packs greyed with a notice + "สอบถามแอดมิน" and no order wizard; the cart keeps its packs but blocks paying. The server refuses `error: "paused"` for auto QR orders, R coin, cart checkout, `getPayQr`, `renewPayment` and paying a pending order with R coin. The slip flow (`createOrder`, money sent first) still makes the order, with an admin note, so a transfer never goes unrecorded; slips for orders already made are still taken. `autoFulfil` skips paused games (an admin sends them). Admin test orders still go through. Different from `active` (hidden). /admin → เกมและราคา is now a list; "แก้ไข" opens the game + packs in a pop-up (`<dialog>`) with one save bar pinned to the bottom that saves every changed row (owner 2026-12-13: "ไม่อยากเลื่อนลงไปข้างล่าง ให้เด้งขึ้นมา และมีปุ่มบันทึกลอยตามหน้าจอ"); ตั้งค่าร้าน's save bar floats (`.admin-save.is-floating`) | `src/lib/shop/game-status.ts`, `GameRow` / `GameDialog` in `catalog-tab.tsx`, `prepareOrder` / `createCartOrder` / `anyGamePaused`, `.paused-*` / `.edit-dialog*` / `.sale-switch` at the end of `src/styles.css` |
| Pack savings helpers | `src/lib/shop/pack-display.ts` |
| Daily report (owner 2026-12-09): every morning 08:00 Bangkok (Cloudflare Cron `0 1 * * *` UTC) the admins' Discord channel gets yesterday's and this month's orders / sales / profit, open work (paid orders waiting to top up, slips to check, R coin top-ups) and the best-selling packs. Totals only, no customer data; test orders excluded. Uses the same webhook as order alerts and `CRON_SECRET` | `dailyReportAlert` in `src/lib/shop/discord.ts` (pure), `sendDailyReport` in `admin-notify.server.ts`, `salesSummary` in `orders.server.ts`, `/api/cron/daily-report`, `vercel.json` |
| Supplier rate sync (SuperSix → `usdRate`) | `src/lib/shop/supplier-rate.ts` (pure), `supplier-rate.server.ts`, `/api/cron/supplier-rate`, `.github/workflows/supplier-rate.yml`, card in ตั้งค่าร้าน |
| PromptPay QR payload | `src/lib/shop/promptpay.ts` |
| Slip amount reader (OCR, fallback) | `src/lib/slip-ocr.server.ts`, `src/lib/slip-amount.ts` |
| Automatic payment, no slip (PlernPay) | `src/lib/shop/plernpay.ts` (pure), `plernpay.server.ts`, `startAutoOrder` / `refreshPayment` / `renewPayment` in `orders.server.ts`, `src/components/auto-pay.tsx`, `src/lib/shop/use-auto-order.ts`; columns `orders.pay_*` |
| SlipOK bank slip check | `src/lib/shop/slipok.ts` (pure), `slipok.server.ts`, `orders.slip_check`, card in ตั้งค่าร้าน (`slipok-card.tsx`) |
| Sign in / register / forgot password | `src/routes/login.tsx`, `reset-password.tsx`, `src/components/auth-panel.tsx`; reset emails via Gmail SMTP (`SMTP_USER` + `SMTP_PASS`, Vercel only) in `src/lib/auth/mailer.server.ts`. Email confirmation (security review 2026-12-09): with SMTP set, new email/password accounts must click the link in `sendVerificationEmail` before signing in (sent again on a sign-in attempt, for accounts made earlier); Google is linked only into confirmed accounts; **admin rights count only for a confirmed email** (`adminCandidateEmail` in `orders.server.ts`), so nobody can register an admin's address first. Sessions last 60 days, refreshed daily (`session` in `src/lib/auth/server.ts`). Both Postgres pools use `createResilientPool` (`src/lib/pg-pool.server.ts`): a connection idle over 5 s is checked with `select 1` and replaced if Neon closed it (a dead one made `/get-session` fail, so signed-in customers saw "เข้าสู่ระบบ"; owner 2026-12-07). `useCurrentUserState` retries a failed session check 3 times before showing signed out |

Order numbers: `ORD-{W|L|D}-YYMM-NNNNN` (W web, L LINE, D Discord; YYMM in
Bangkok time). **One running number per month shared by all channels**
(`order_counters` table, owner's choice), so numbers never repeat across
channels and the last number = orders this month. Web orders are W; admins
record LINE/Discord orders in /admin → ออเดอร์. Unit cost is snapshotted on the
order (fixed package cost, else USD value × `usdRate` + `feePerPack`).
Costs never reach customers or the public catalog.

Supplier rate: `/api/cron/supplier-rate` (Bearer `CRON_SECRET`) reads SuperSix
`reseller_rate` (baht per Razer Gold, treated as baht per USD) and writes
`usdRate`. Runs every hour from Cloudflare Cron Triggers (since 2026-12-13; the GitHub Actions workflow is manual-only now).
Changes over 15% wait for an admin; a rate an admin types stays until the
supplier changes again. Every change is logged in `supplier_rate_changes` and
shown as a banner in /admin until acknowledged.

The owner's Google Sheet "บันทึกการขาย (โครงสร้างตรงกับเว็บ)" has the same
columns as the CSV export (`EXPORT_HEADERS` in `orders.server.ts`); keep them in
sync when adding columns.

Automatic payment (owner's choice, 2026-12-07): with `PLERNPAY_CLIENT_ID` +
`PLERNPAY_CLIENT_SECRET` set (Vercel only), the order is created when the
customer reaches the pay step, with a PlernPay QR for price + random satang
(`pay_amount`) that expires in 15 minutes. The page shows a countdown and polls;
`getOrderView` asks PlernPay at most every 10 s per order (rate limit 30/min).
Confirmed → `slip_ok` (`paid_at`, `slip_check.provider = "plernpay"`) and the
flow moves on by itself (link games: step 3 send link via `setOrderLink`; UID
games: order page). No slip box at first: the site checks for 5 minutes
(`CHECK_SECONDS` in `auto-pay.tsx`, owner asked 3-5). After that (or when the
QR expires) it shows "แนบสลิปให้แอดมินตรวจ" + "ขอ QR ใหม่". A slip sent there is
kept (`order_slips`, "ดูสลิป" in /admin → ออเดอร์) and lets the customer go on;
an admin checks it by hand (SlipOK still runs if set). /admin → ตั้งค่าร้าน has a
"ทดสอบการเชื่อมต่อ PlernPay" button that shows PlernPay's error code. Without the keys, or if PlernPay refuses, the
old slip flow is used. Admins still tick the bank checkbox before `done`.

Slip check: with `SLIPOK_BRANCH_ID` + `SLIPOK_API_KEY` set (Vercel env vars
only), every slip goes to SlipOK with `amount` = order price and `log: true`.
Bank-confirmed + amount + receiver match → `slip_ok`. The receiver must be shown matching the shop's PromptPay ID (proxy digits, else account digits); when SlipOK doesn't show it, the slip is treated as "SlipOK unavailable" (OCR + admin checks the bank, never automatic top-up), so a real slip to the customer's own other account can't pass (security review 2026-12-09); wrong receiver, fake or
reused slips (SlipOK 1012, same image, same `slip_trans_ref`) stay `pending` and
the order page says why. When SlipOK is unset or down (quota, bank delay),
it falls back to the OCR amount reader. The result is shown to admins in
/admin → ออเดอร์. Admins still tick the bank checkbox (owner's rule).

Order flow: `pending` → customer uploads slip → amount matches → `slip_ok` →
admin checks the bank, ticks the bank checkbox and marks `done` (or `rejected`).
The server refuses `done` without that confirmation and records who confirmed.
The OCR only reads the image; a matching slip is not proof of payment.

ROV (owner 2026-12-08, migration 0021): shown again with 7 coupon packs `rov-2`…`rov-8` (no 12-coupon pack: `rov-1` stays hidden), one UID box (12-18 digits), cover `public/games/rov-v2.webp`. Starting sell prices = SuperSix cost + about 5% (owner can change in /admin); costs only in the DB `packages.cost`, never in git.

UID games (no `topup_url`; Animo, Blood Strike, Roblox, Mobile Legends, Sword of
Justice, PUBG Mobile, ROV, Free Fire, Heartopia): `src/components/uid-order.tsx`
runs 1 choose pack → 2 fill the game's boxes + tick "ข้อมูลถูกต้อง" → 3 PromptPay
QR + slip. The boxes per game are `games.fields` (JSON `{label, placeholder,
options}`; options = dropdown), edited in /admin → เกมและราคา as one line per box
(`label | example | option, option`). What the customer typed is saved in
`orders.account_info`; `player_id` = first box, `server_id` = the rest. Packs are
grouped by `packages.category`. Migration 0009 seeds the packs HIDDEN with
placeholder prices (supplier cost + 10%): the owner sets real prices and ticks
"แสดง" in /admin. Supplier costs are not in git.

Razer link games (`games.topup_url` set, e.g. Conquest of Nine Kingdoms): the
game page runs 1 choose pack → 2 pay the PromptPay QR (amount = pack price) and
attach the slip → 3 paste the `pay.gold.razer.com` link (`orders.razer_link`)
and send → 4 how to make that link on the official site (`games.guide_image`);
owner's chosen order. No player ID is asked. The order page counts down 15 minutes
(`TOPUP_MINUTES`) and polls until the admin marks `done`, then shows "เติมสำเร็จ".
Game cover art: `games.image` (files in `public/games/`).

Bot / abuse protection (owner 2026-12-07: **no CAPTCHA / "are you human" checks**):
- Better Auth `rateLimit` (production only) in `src/lib/auth/server.ts`, stored in
  the DB table `"rateLimit"` (migration 0016), per visitor IP from Vercel's
  headers: sign-in 15 / 5 min, sign-up 5 / 15 min, forgot password 3 / 15 min,
  reset 10 / 10 min, Google 10 / min, everything else 120 / min; `/get-session`
  is not counted. Blocked = HTTP 429, /login says "ลองหลายครั้งเกินไป".
- Per signed-in user (`src/lib/rate-limit.ts`, table `rate_limits`): new orders
  15 / 10 min (single, auto QR and cart together), slips 12, new QR 6, links 30.
  Blocked = `{ ok: false, error: "busy" }` and `BUSY_TEXT` on screen. If the
  check itself fails it lets the customer through.
- Order page polling (`getOrder`), the cron route and admin tools are not limited.
- Vercel Firewall (dashboard, project game-top-up) holds the edge rules.

## Checks before you call work done

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

Then open the app with `npm run dev` (http://localhost:8080) and try the flow,
or run the Playwright browser tests: `npm run test:e2e` (starts the dev server
with a throwaway database; desktop + phone; screenshots in `e2e-results/screens/`;
in a Claude cloud session add `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium`).
They also run on every pull request and Vercel preview (`.github/workflows/e2e.yml`).
Add a test in `e2e/` when you add a customer flow. Against a real site
(`E2E_BASE_URL`) tests are read-only: never pay, send a slip or create an order.

## Leftovers from the original template

The grok.com script, Grok PWA middleware and `public/__grok/` were removed 2026-12-20
(the shop's own manifest is `public/brand/manifest-v2.webmanifest`). Still left and unused:
`scripts/preview*` and `src/lib/app-data/` (`npm run test:template`).

## Guest checkout, SEO and health checks (owner 2026-12-20, six-habits round)

- **Guest checkout**: at the pay step `useBuyer` makes a Better Auth anonymous session
  (`"user"."isAnonymous"`, migration 0038; email `guest-…@guest.invalid`, never mailed).
  Guests can buy with QR/slip and follow orders on that device for 6 h after their latest
  order (`GUEST_TTL_HOURS`, sliding, `getSessionUser`), then the session is dead. Guests get no
  R coin, chat, profile or receipt email (`memberMiddleware`, `requireMemberId`). Guest orders
  are **never moved** into an account on sign-in (login-CSRF risk); "ล้างข้อมูลผู้ซื้อในเครื่องนี้"
  ends the guest session. If a guest later asks for help, an admin checks ownership by slip
  payer name / amount / time, not by what they claim. Extra limits: per-IP (`allowActionFromIp`,
  IPv6 grouped by /64 in `ip-key.ts`) and at most 3 live unpaid PlernPay QRs per buyer
  (`MAX_LIVE_QR`). Files: `src/lib/auth/guest*.ts`, `use-buyer.ts`, `src/components/guest-note.tsx`.
- **SEO**: `/robots.txt` and `/sitemap.xml` (games with packs only) from `src/lib/seo.ts`;
  game pages have a meta description.
- **Shop health**: hourly cron `/api/cron/shop-health` posts to Discord only when something is
  wrong (no sellable game, paid orders stuck > 30 min, slips / R coin top-ups waiting);
  `.github/workflows/live-check.yml` loads the live site every 3 h and fails on errors (1101/1102).
- **Catalog cache**: `getShopData` keeps settings + games for 15 s per Worker; every admin save
  calls `invalidateShopData()`. Home filters show only from 8 games (`FILTER_MIN`).

## UX pass + Earth realism (owner 2026-12-21: "10 หน้าให้เหลือ 1 หน้า", premium, no lag)

- Phones (<560px): packs two per row (game page 4,625 → 2,054 px). Home: no stats row, no red help
  banner (the SUPPORT bento card opens the chat; stretched `.ls-stretch` button inside the `<h2>`).
- Thai text in cards: write break points as `|` and wrap in `<Nw>` (`src/components/nw.tsx`), so
  lines never break inside a word; text without `|` (English) wraps normally.
- Earth shader (`page-earth.tsx`): warm low sun only near the day/night line, cloud shadows (one
  extra `auxMap` read, 7 reads per pixel), broad + sharp ocean glint, deeper ocean tint,
  `smoothstep` crisper clouds, blue haze towards the rim, ACES-style tone curve. The output goes
  through sRGB, which lifts small values a lot: keep twilight/night tints tiny (0.01-0.05) or they
  show as a wide brown band. Use `x*x`, not `pow(negative, 2.0)`.

## Admin look + admin 2FA lock (owner 2026-12-21: "หลังบ้านออกแบบให้เหมือนหน้าบ้าน ... ความปลอดภัยของบัญชีแอดมินต้องมี")

- **Look**: /admin uses the shop's HUD style ("Admin = shop look" block at the end of `src/styles.css`):
  slanted glass tabs, HUD cards with ice corner brackets, white active chips. Settings has a sticky
  jump row to each section (`section-jump.tsx`); its save bar floats and is opaque.
- **2FA step-up**: on the live shop every admin session must type a 6-digit authenticator code
  every 12 h (`ADMIN_UNLOCK_HOURS`) before any admin tool works; Google sign-in skips Better Auth's
  2FA prompt, so it is checked per session (`admin_unlocks`, migration 0039, tied to the session
  AND the `twoFactor` row, so turning 2FA off/on ends old unlocks). `requireAdmin` throws
  `AdminNeeds2FA` / `AdminLocked`; the order page counts an admin as admin only once unlocked.
  Accounts without 2FA see "ไปตั้ง 2FA ที่โปรไฟล์". 5 tries / 15 min + 15 / day, fails closed;
  a code works once (`admin_totp_used`); each wrong code posts to the Discord webhook.
  "🔒 ล็อกหลังร้าน" locks now; the แอดมิน tab shows devices signed in + "ออกจากระบบเครื่องอื่นทั้งหมด".
  `ADMIN_2FA=off` (Cloudflare variable) = emergency switch (red banner while off on the live
  shop); `ADMIN_2FA=on` tests it locally. Steps for the owner: `docs/cloudflare-deploy.md`.
- **Admin log** (`admin_audit`, 180 days, แอดมิน tab): settings (PromptPay old → new), games, packs
  and prices, admins, order status, manual orders, R coin decisions / changes, SuperSix sends,
  test orders, CSV export, game passwords viewed, unlocks. Written after the action; refused
  ones end with "✗ <error>". Add `auditResult(...)` when you add an admin action that moves
  money, prices or customer data.

## Payment health (owner 2026-12-21: "ไล่เช็คทุกแพ็คและการชำระเงิน ... ทำให้เป็นระบบอัตโนมัติ")

- Every PlernPay QR create (ok / refused / network) and failed status read goes to `pay_events`
  (migration 0040, kept 30 days); a refused QR also posts to Discord (at most once per 30 min).
  `plernPayHint(code)` turns the code into Thai advice (1012 = no credit, 1022 = bot not linked).
- /admin → แดชบอร์ด starts with "สถานะระบบจ่ายเงิน" (`PayHealthCard`, `payHealth()` in
  `pay-health.server.ts`): PlernPay last OK / last error, packs sold below cost and under 2 % margin.
  The hourly shop-health cron adds the same failures and loss packs (names only, no costs) to Discord.
- `/api/cron/payments` (own Cloudflare cron `37 * * * *`) checks expired, unpaid PlernPay QRs
  (orders max 6, R coin top-ups max 3 per run) so a customer who closed the page is still paid.
  Not more often: Neon free plan compute hours.
- The pay step remembers its order 20 min in sessionStorage (`use-auto-order.ts`), so a reload
  shows the same QR instead of a new one; reused only while the order is pending and unexpired.
- Cart checkout falls back to plain PromptPay + slip when PlernPay refuses (no dead end).
- Paying a pending QR order with R coin: the QR is cancelled first and coins are taken only when
  PlernPay says cancelled/expired; if it was paid, the order is marked paid instead.

## Security headers (security review 2026-12-09)

Every page sends `x-frame-options: SAMEORIGIN`, `content-security-policy: frame-ancestors 'self'`, `x-content-type-options: nosniff` and `referrer-policy: strict-origin-when-cross-origin` (`routeRules["/**"]` in `vite.config.ts`), so no other site can show /admin inside a frame.

## Speed (owner 2026-12-07: "เว็บโหลดช้า")

- (Vercel era) The function ran in Singapore (`sin1`) next to Neon. On Cloudflare the
  Worker runs at the edge closest to the visitor and talks to Neon (Singapore) over HTTPS.
- `/games/*`, `/guides/*`, `/packs/*`, `/brand/*`, `/og/*`, `/earth/*`, `/chat/*` and stars are cached by browsers
  for a week (`routeRules` in `vite.config.ts`). To change a cover, upload it
  under a **new file name** and point `games.image` at it, or visitors may keep
  the old picture for up to a week.
- Load animations are short (0.3 s) and no longer use `filter: blur()`.
- A missing file under those folders gets a plain 404 with `no-store` (`server/middleware/asset-404.ts`), never the week-long cache: otherwise a phone that asks for a new picture before the deployment holding it goes live (migrations run during the build) keeps the broken picture for a week.

## Razer link first + Google step-up (owner 2026-12-21)

- **Link games** (`razer-link-order.tsx`): 1 pack → 2 paste the Razer Gold link → 3 pay → 4 done.
  The link is checked (`razerLinkProblem` format, `checkRazerLink` = not used on another order) and the
  customer ticks "the link's pack matches" before the QR is made; kept 2 h in sessionStorage, warned
  after 15 min. Step 2 has the big "open the game's pay page" button (`games.topup_url`, C9 =
  `/pay/index`, migration 0041), an 8-step guide (open while no link) and fixes. The check does NOT
  read the amount inside the link (pay.gold.razer.com isn't reachable from here): admins compare it.
- **One link = one order**: `razer_link_claims` (migration 0042, token primary key) — every path that
  stores a link (`createOrder`, `startAutoOrder`, `startCoinOrder`, `setOrderLink`, `setCartLinks`)
  claims the token in one statement; a lost race rejects the new unpaid order (slip flow: admin note).
  Lookups are whole-token equality, never a search inside stored links.
- **Google instead of the password** (`google-2fa.server.ts`, `confirmWithGoogle` in `client.ts`):
  /profile's Google buttons NEVER sign out (owner 2026-12-21: on iPhone the old `signIn()` signed
  out first and Better Auth refused the `#` callback URL, leaving him signed out). They call
  `/google-step-up/start` (row in `google_step_ups`, migration 0043, one per session) then
  `authClient.linkSocial`; after-hooks store the link URL's OAuth `state` on that row and set
  `proven_at` only when THAT round's `/callback/google` succeeds (same email, not someone else's
  Google). The row is also tied to the browser that pressed the button (httpOnly cookie `rts_gsu`,
  sha256 in `nonce_hash`), so a second holder of the same session can't swap or take the proof. `/two-factor/enable-google` and `/password/set-google` use the proven row once, within
  10 min. A Google sign-in elsewhere never counts. 2FA state is read from the DB; a verified
  authenticator is never replaced; set-google is refused while 2FA is on. Rate limits 5 / 15 min.
  Callback URLs must not contain `#` (`withoutHash`). Test: `e2e/profile-google.spec.ts`.
