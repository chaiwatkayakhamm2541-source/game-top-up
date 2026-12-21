import { createHash } from "node:crypto";
import { isProductionDeploy } from "@/lib/runtime";
import { notifyOrder } from "./admin-notify.server";
import QRCode from "qrcode";
import { getSql, type Sql } from "@/lib/db";
import { checkFieldValues, hasSecretField, splitSecrets } from "./game-fields";
import { deleteSecrets, revealSecrets, saveSealed, sealSecrets, secretsAvailable, type SecretEntry } from "./order-secrets.server";
import { formatOrderNumber, periodOf, type Channel } from "./order-number";
import { promptPayPayload } from "./promptpay";
import { anyGamePaused, findActivePackage, getCostSettings, getPaymentSettings, isAdminEmail } from "./store.server";
import type { ReceiptLine } from "../auth/mailer.server";
import type { CreatedTopup } from "./plernpay";
import { unavailableCheck, type SlipCheck } from "./slipok";
import { razerLinkToken } from "./razer-link";
import type { OrderFulfilState } from "./fulfil";
import { buildDashboard, type DashLine, type DashOrder, type Dashboard, type DashRange } from "./dashboard";
import type { CartLine, Order, OrderStatus, OrderView } from "./types";

/** Supplier auto top-up after payment / link (fulfil.server.ts). Never throws. */
async function autoFulfil(id: string) {
  const { autoFulfil: run } = await import("./fulfil.server");
  await run(id);
}

type Row = {
  id: string;
  user_id: string | null;
  game_id: string;
  game_name: string | null;
  package_id: string;
  package_label: string;
  player_id: string;
  server_id: string | null;
  razer_link: string | null;
  account_info: { label: string; value: string }[] | null;
  items: CartLine[] | null;
  price: number;
  status: OrderStatus;
  slip_amount: string | null;
  slip_check: SlipCheck | null;
  slip_hash: string | null;
  pay_ref: string | null;
  pay_amount: string | null;
  pay_qr: string | null;
  pay_expires_at: string | Date | null;
  paid_at: string | Date | null;
  admin_note: string | null;
  bank_checked_by: string | null;
  channel: Channel;
  quantity: number;
  unit_price: string | null;
  unit_cost: string | null;
  customer_name: string | null;
  customer_contact: string | null;
  order_room: string | null;
  fulfilled_by: string | null;
  bonus_credit: boolean;
  is_test?: boolean;
  fulfil_state: OrderFulfilState | null;
  created_by: string | null;
  created_at: string | Date;
  account_email?: string | null;
  account_name?: string | null;
};

const num = (v: string | number | null) => (v == null ? null : Number(v));

function toOrder(row: Row): Order {
  const price = Number(row.price);
  const quantity = Number(row.quantity ?? 1);
  const unitCost = num(row.unit_cost);
  return {
    id: row.id,
    channel: row.channel ?? "W",
    gameId: row.game_id,
    gameName: row.game_name,
    packageId: row.package_id,
    packageLabel: row.package_label,
    playerId: row.player_id,
    serverId: row.server_id,
    razerLink: row.razer_link ?? null,
    accountInfo: Array.isArray(row.account_info) ? row.account_info : null,
    quantity,
    items: Array.isArray(row.items) ? row.items : null,
    unitPrice: num(row.unit_price) ?? price / quantity,
    price,
    unitCost,
    cost: unitCost == null ? null : Math.round(unitCost * quantity * 100) / 100,
    profit: unitCost == null ? null : Math.round((price - unitCost * quantity) * 100) / 100,
    status: row.status,
    slipAmount: num(row.slip_amount),
    slipReceived: Boolean(row.slip_hash),
    autoPay: Boolean(row.pay_ref),
    payAmount: num(row.pay_amount),
    payExpiresAt: row.pay_expires_at ? new Date(row.pay_expires_at).toISOString() : null,
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    slipCheck: row.slip_check && typeof row.slip_check === "object" ? row.slip_check : null,
    adminNote: row.admin_note,
    bankCheckedBy: row.bank_checked_by,
    customerName: row.customer_name ?? row.account_name ?? null,
    customerContact: row.customer_contact,
    orderRoom: row.order_room,
    fulfilledBy: row.fulfilled_by,
    bonusCredit: row.bonus_credit === true,
    isTest: row.is_test === true,
    fulfilState: row.fulfil_state ?? null,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    accountEmail: row.account_email ?? null,
    accountName: row.account_name ?? null,
  };
}

/** Customers never see costs, also inside cart lines. */
function hideCosts(order: Order): Order {
  return Object.assign(order, {
    unitCost: null,
    cost: null,
    profit: null,
    fulfilState: null,
    items: order.items?.map((line) => ({ ...line, unitCost: null })) ?? null,
  });
}

/**
 * The caller's email, but only once it is confirmed (Google sign-ins are, email
 * + password accounts after the confirmation link). Security review 2026-12-09:
 * admin rights go by email, so an unconfirmed address must never count, or
 * anyone could register an admin's email before the admin does.
 * Local dev without SMTP and off Vercel production has no way to confirm, so
 * there any account counts as before.
 */
async function adminCandidateEmail(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ email: string; emailVerified: boolean }>`
    select email, "emailVerified" from "user" where id = ${userId}
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.emailVerified || !mustConfirmAdminEmail()) return row.email;
  return null;
}

function mustConfirmAdminEmail() {
  const smtp = Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim());
  return smtp || isProductionDeploy();
}

/** Admins: ADMIN_EMAILS in .env plus emails added in /admin, confirmed emails only. */
export async function isAdminUser(userId: string) {
  return isAdminEmail(await adminCandidateEmail(userId));
}

/**
 * Every admin tool goes through here: a confirmed admin email AND (live shop) a session
 * unlocked with a 2FA code (`admin-guard.server.ts`, owner 2026-12-21).
 */
export async function requireAdmin(userId: string) {
  const email = await adminCandidateEmail(userId);
  if (!(await isAdminEmail(email))) throw new Error("Forbidden");
  const { adminLockState } = await import("@/lib/auth/admin-guard.server");
  const lock = await adminLockState(userId);
  if (lock !== "ok") throw new Error(lock === "need2fa" ? "AdminNeeds2FA" : "AdminLocked");
  return email as string;
}

/**
 * Next order number for this month: ORD-{channel}-YYMM-NNNNN.
 * One counter per month shared by every channel, taken atomically.
 */
async function nextOrderId(sql: Sql, channel: Channel) {
  const period = periodOf(new Date());
  const rows = await sql<{ last_no: number }>`
    insert into order_counters (period, last_no) values (${period}, 1)
    on conflict (period) do update set last_no = order_counters.last_no + 1
    returning last_no
  `;
  return formatOrderNumber(channel, period, Number(rows[0]?.last_no));
}

/** Cost of one package now: fixed cost, else USD face value x rate + fee. */
async function unitCostOf(pack: { cost: number | null; usdValue: number | null }) {
  if (pack.cost != null) return pack.cost;
  const { usdRate, feePerPack } = await getCostSettings();
  if (pack.usdValue == null || !usdRate) return null;
  return Math.round((pack.usdValue * usdRate + (feePerPack || 0)) * 100) / 100;
}

export async function payQr(price: number) {
  const payment = await getPaymentSettings();
  if (!payment.promptPayId) return null;
  try {
    return await QRCode.toDataURL(promptPayPayload(payment.promptPayId, price), { margin: 1, width: 320 });
  } catch (error) {
    console.error("[orders] bad PromptPay id", error);
    return null;
  }
}

/** QR with the package price built in, for the game page before the order is sent. */
export async function packageQr(gameId: string, packageId: string) {
  const found = await findActivePackage(gameId, packageId);
  if (!found || found.game.paused) return null;
  // ID/PASS games: no QR (so no money) unless the password can be stored safely.
  if (hasSecretField(found.game.fields) && !secretsAvailable()) return null;
  const payment = await getPaymentSettings();
  return { qr: await payQr(found.pack.price), payeeName: payment.promptPayName || null, price: found.pack.price };
}

type OrderInput = { gameId: string; packageId: string; fields: string[]; razerLink: string };

/**
 * A Razer link already on another order (owner 2026-12-21: "กันพลาดทุกอย่าง"): one link
 * pays for one top-up, so a link that was paid, sent or is waiting on someone else's order
 * is refused. The same customer's own unpaid tries (QR left to expire) don't count, so they
 * can start again with the same fresh link. userId null = nobody's unpaid tries count.
 * `exceptId` = the order being edited. Whole-token equality on `razer_link_claims`
 * (migration 0042), never a search inside stored links (security review 2026-12-21).
 */
export async function razerLinkInUse(userId: string | null, links: string[], exceptId = "") {
  const tokens = links.map(razerLinkToken).filter(Boolean);
  if (!tokens.length) return false;
  const sql = await getSql();
  const rows = await sql<{ id: string }>`
    select o.id from razer_link_claims c join orders o on o.id = c.order_id
    where c.token = any(${tokens}::text[]) and o.status <> 'rejected' and o.id <> ${exceptId}
      and not ((${userId}::text is null or o.user_id = ${userId}) and o.status = 'pending' and o.paid_at is null and o.slip_hash is null)
    limit 1`;
  return rows.length > 0;
}

/**
 * Claim every link's token for this order, in one statement. A token held by a rejected
 * order, by this customer's own unpaid try, or by this order is taken over; one held by any
 * other live order is not. Returns false (and lets go of what it took) when any token stayed
 * with another order: two orders made at the same moment can't both keep a link.
 */
async function claimRazerLinks(userId: string, orderId: string, links: string[]) {
  const tokens = [...new Set(links.map(razerLinkToken).filter(Boolean))];
  if (!tokens.length) return true;
  const sql = await getSql();
  const got = await sql<{ token: string }>`
    insert into razer_link_claims (token, order_id)
    select t, ${orderId} from unnest(${tokens}::text[]) as t
    on conflict (token) do update set order_id = excluded.order_id, claimed_at = now()
    where razer_link_claims.order_id = ${orderId}
      or not exists (
        select 1 from orders o where o.id = razer_link_claims.order_id and o.status <> 'rejected'
          and not (o.user_id = ${userId} and o.status = 'pending' and o.paid_at is null and o.slip_hash is null))
    returning token`;
  if (got.length === tokens.length) return true;
  await sql`delete from razer_link_claims where order_id = ${orderId} and token = any(${tokens}::text[])`;
  return false;
}

/** Lost the claim race right after the order was made: close it before any money moves. */
async function dropRaceOrder(id: string) {
  const sql = await getSql();
  const rows = await sql<{ pay_ref: string | null }>`
    update orders set status = 'rejected', admin_note = ${"ลิงก์ Razer ซ้ำกับออเดอร์อื่น (ระบบยกเลิกเอง ไม่มีเงินเข้า)"}, updated_at = now()
    where id = ${id} and status = 'pending' and paid_at is null and slip_hash is null
    returning pay_ref`;
  const ref = rows[0]?.pay_ref;
  if (ref) {
    const { cancelTopup } = await import("./plernpay.server");
    await cancelTopup(ref).catch(() => undefined);
  }
  await deleteSecrets(sql, id);
}

/** Check what the customer sent and work out the order's fields. */
async function prepareOrder(input: OrderInput, linkRequired: boolean, allowPaused = false) {
  const found = await findActivePackage(input.gameId, input.packageId);
  if (!found) return { ok: false as const, error: "package" as const };
  // "ปิดปรับปรุง" games: shown, but no new orders (admin test orders still allowed).
  if (found.game.paused && !allowPaused) return { ok: false as const, error: "paused" as const };
  // Link games: server and character come inside the Razer Gold link.
  // UID games: every box of the game's form must be filled (dropdowns from the list).
  let playerId = "-";
  let serverId: string | null = null;
  let accountInfo: { label: string; value: string }[] | null = null;
  let secrets: SecretEntry[] = [];
  if (found.game.linkFlow) {
    if (!input.razerLink && linkRequired) return { ok: false as const, error: "link" as const };
  } else {
    const values = checkFieldValues(found.game.fields, input.fields);
    if (!values) return { ok: false as const, error: "player" as const };
    // Passwords never go into the order's text columns, only sealed into order_secrets.
    const split = splitSecrets(found.game.fields, values);
    if (split.secrets.length && !secretsAvailable()) return { ok: false as const, error: "secret" as const };
    accountInfo = split.shown;
    secrets = split.secrets.map((x) => ({ gameId: found.game.id, ...x }));
    playerId = split.plain[0] ?? "-";
    serverId = split.plain.length > 1 ? split.plain.slice(1).join(" · ") : null;
  }
  return { ok: true as const, found, playerId, serverId, accountInfo, secrets };
}

type Prepared = Extract<Awaited<ReturnType<typeof prepareOrder>>, { ok: true }>;

async function insertWebOrder(userId: string, input: OrderInput, order: Prepared, pay: CreatedTopup | null) {
  const { found, playerId, serverId, accountInfo } = order;
  const sql = await getSql();
  const id = await nextOrderId(sql, "W");
  const unitCost = await unitCostOf(found.pack);
  const accounts = await sql<{ name: string }>`select name from "user" where id = ${userId}`;
  await sql`
    insert into orders (id, channel, user_id, customer_name, game_id, game_name, package_id, package_label,
                        player_id, server_id, account_info, razer_link, quantity, unit_price, price, unit_cost,
                        pay_ref, pay_amount, pay_qr, pay_expires_at)
    values (${id}, 'W', ${userId}, ${accounts[0]?.name ?? null}, ${found.game.id}, ${found.game.name},
            ${found.pack.id}, ${found.pack.label}, ${playerId}, ${serverId},
            ${accountInfo ? JSON.stringify(accountInfo) : null}::jsonb,
            ${found.game.linkFlow ? input.razerLink || null : null},
            1, ${found.pack.price}, ${found.pack.price}, ${unitCost},
            ${pay?.ref ?? null}, ${pay?.amount ?? null}, ${pay?.qr ?? null}, ${pay?.expiresAt ?? null})
  `;
  await keepSecrets(sql, id, order.secrets);
  return id;
}

/**
 * Seal and store the order's passwords. The order itself is never removed here
 * (with slips the customer has already paid): if storing fails, the order says so
 * to the admins, who ask the customer in the chat.
 */
async function keepSecrets(sql: Sql, id: string, secrets: SecretEntry[]) {
  if (!secrets.length) return;
  try {
    const sealed = sealSecrets(id, secrets);
    if (!sealed) throw new Error("no key");
    await saveSealed(sql, id, sealed);
  } catch (error) {
    console.error("[orders] could not store the password of", id, String((error as Error)?.message ?? "").slice(0, 80));
    await sql`
      update orders set admin_note = ${"บันทึกรหัสผ่านเกมไม่สำเร็จ ทักแชทขอรหัสจากลูกค้า"}, updated_at = now() where id = ${id}
    `.catch(() => undefined);
  }
}

/** /admin → ออเดอร์ → "ดูรหัสผ่าน": the order's passwords, admins only, each look counted. */
export async function adminRevealSecrets(userId: string, id: string) {
  const email = await requireAdmin(userId);
  await (await import("@/lib/auth/admin-guard.server")).auditAdmin(email, "revealPassword", id);
  const sql = await getSql();
  return revealSecrets(sql, id, email);
}

export async function createOrder(userId: string, input: OrderInput, test = false) {
  if (test) await requireAdmin(userId);
  if (input.razerLink && (await razerLinkInUse(userId, [input.razerLink]))) return { ok: false as const, error: "linkUsed" as const };
  // Slip flow: the customer transfers BEFORE this call, so a game closed in the
  // meantime still gets its order (left for an admin), never money with no record.
  const prepared = await prepareOrder(input, true, true);
  if (!prepared.ok) return prepared;
  const id = await insertWebOrder(userId, input, prepared, null);
  // Money was sent before this call, so a lost link race never drops the order: an admin checks.
  if (input.razerLink && !(await claimRazerLinks(userId, id, [input.razerLink]))) {
    const sql = await getSql();
    await sql`
      update orders set admin_note = coalesce(admin_note || ' / ', '') || ${"ลิงก์ Razer ซ้ำกับออเดอร์อื่น ตรวจก่อนเติม"}, updated_at = now()
      where id = ${id}`;
  }
  if (test) await markTest(id, "ข้ามการจ่ายเงินตอนสั่ง");
  else if (prepared.found.game.paused) {
    const sql = await getSql();
    await sql`
      update orders set admin_note = coalesce(admin_note, ${"เกมปิดปรับปรุงอยู่ตอนลูกค้าส่งสลิป ตรวจก่อนเติม หรือคืนเงิน"}), updated_at = now()
      where id = ${id}
    `;
  }
  return { ok: true as const, id };
}

/**
 * Admin test order (owner 2026-12-08: admins may skip order steps and send test
 * orders): counts as paid without money, never goes to the supplier and never
 * counts in sales. The Discord alert still fires, marked as a test.
 */
async function markTest(id: string, why: string) {
  const sql = await getSql();
  const check: SlipCheck = { ...unavailableCheck(`Admin test: ${why}`), provider: "admin-test", result: "verified" };
  const rows = await sql<{ id: string }>`
    update orders set is_test = true, status = 'slip_ok', paid_at = now(),
      slip_check = ${JSON.stringify(check)}::jsonb, admin_note = coalesce(admin_note, ${"ออเดอร์ทดสอบ: " + why}), updated_at = now()
    where id = ${id} and status = 'pending'
    returning id
  `;
  if (rows.length) await notifyOrder(id, "paid");
  return rows.length > 0;
}

/** Admin on the pay step: skip paying, the order becomes a test order. */
export async function adminSkipPayment(userId: string, id: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where id = ${id}`;
  const row = rows[0];
  if (!row || row.status !== "pending") return { ok: false as const, error: "closed" as const };
  if (row.pay_ref) {
    const { cancelTopup } = await import("./plernpay.server");
    await cancelTopup(row.pay_ref).catch(() => undefined);
  }
  await markTest(id, "ข้ามขั้นตอนจ่ายเงิน");
  return { ok: true as const };
}

/** /admin → ออเดอร์ → "ส่งออเดอร์ทดสอบ": a paid test order for any pack, to try alerts, email and the order page. */
export async function adminCreateTestOrder(userId: string, gameId: string, packageId: string) {
  await requireAdmin(userId);
  const found = await findActivePackage(gameId, packageId, true);
  if (!found) return { ok: false as const, error: "package" as const };
  const accountInfo = found.game.linkFlow ? null : found.game.fields.map((f) => ({ label: f.label, value: "TEST" }));
  const prepared: Prepared = {
    ok: true,
    found,
    playerId: found.game.linkFlow ? "-" : "TEST",
    serverId: null,
    accountInfo: accountInfo && accountInfo.length ? accountInfo : null,
    secrets: [],
  };
  const input: OrderInput = { gameId, packageId, fields: [], razerLink: "" };
  const id = await insertWebOrder(userId, input, prepared, null);
  await markTest(id, "ส่งจากหลังร้าน");
  return { ok: true as const, id };
}

/**
 * Automatic payment (PlernPay): the order is made BEFORE paying, with a QR for
 * the price + random satang. PlernPay sees that exact amount arrive in the bank.
 * Link games bring their Razer link with them (step 2 comes before paying since 2026-12-21).
 */
const MAX_LIVE_QR = 3;

export async function startAutoOrder(userId: string, input: OrderInput) {
  const { createTopup, plernPayConfigured } = await import("./plernpay.server");
  if (!plernPayConfigured()) return { ok: false as const, error: "off" as const };
  // Link games: the link comes first now (owner 2026-12-21), so the QR is never made without it.
  const prepared = await prepareOrder(input, true);
  if (!prepared.ok) return prepared;
  if (input.razerLink && (await razerLinkInUse(userId, [input.razerLink]))) return { ok: false as const, error: "linkUsed" as const };
  // At most MAX_LIVE_QR unpaid PlernPay QRs per buyer at once (security review 2026-12-21:
  // guest checkout made extra buyers cheap, and every live QR is polled at PlernPay, whose
  // limit is shop-wide). A real customer finishes or lets one expire first.
  const live = await (await getSql())<{ n: number }>`
    select count(*)::int as n from orders
    where user_id = ${userId} and status = 'pending' and pay_ref is not null and pay_expires_at > now()`;
  if (Number(live[0]?.n ?? 0) >= MAX_LIVE_QR) return { ok: false as const, error: "busy" as const };
  const topup = await createTopup(prepared.found.pack.price, `${prepared.found.game.name} ${prepared.found.pack.label}`);
  if (!topup) return { ok: false as const, error: "pay" as const };
  const id = await insertWebOrder(userId, input, prepared, topup);
  if (input.razerLink && !(await claimRazerLinks(userId, id, [input.razerLink]))) {
    await dropRaceOrder(id);
    return { ok: false as const, error: "linkUsed" as const };
  }
  return { ok: true as const, id };
}

/**
 * Pay with R coin (owner 2026-12-11): the order is made and paid in one go, no
 * QR and no slip. Link games bring their Razer link (asked before paying). The balance is checked first so a short wallet makes no order.
 */
export async function startCoinOrder(userId: string, input: OrderInput) {
  const prepared = await prepareOrder(input, true);
  if (!prepared.ok) return prepared;
  if (input.razerLink && (await razerLinkInUse(userId, [input.razerLink]))) return { ok: false as const, error: "linkUsed" as const };
  const { walletBalance } = await import("./coins.server");
  const balance = await walletBalance(await getSql(), userId);
  const price = prepared.found.pack.price;
  if (balance < price) return { ok: false as const, error: "coins" as const, balance, price };
  const id = await insertWebOrder(userId, input, prepared, null);
  if (input.razerLink && !(await claimRazerLinks(userId, id, [input.razerLink]))) {
    await dropRaceOrder(id);
    return { ok: false as const, error: "linkUsed" as const };
  }
  return finishCoinOrder(userId, id);
}

/** An order of this customer still waiting for money (e.g. a PlernPay QR on screen): pay it with R coin instead. */
export async function payExistingWithCoins(userId: string, id: string) {
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where id = ${id} and user_id = ${userId}`;
  const row = rows[0];
  if (!row || row.status !== "pending" || row.paid_at || row.slip_hash) return { ok: false as const, error: "closed" as const };
  if (await anyGamePaused(orderGameIds(row))) return { ok: false as const, error: "paused" as const };
  // The money may have arrived by QR a moment ago: count that instead of taking coins too.
  if (row.pay_ref) {
    // Short wallet: say so before touching the QR, so the customer can still pay it.
    const { walletBalance } = await import("./coins.server");
    const balance = await walletBalance(sql, userId);
    const price = Number(row.price);
    if (balance < price) return { ok: false as const, error: "coins" as const, balance, price };
    // Close the QR first, then look once more: money that arrived counts instead of coins.
    const { cancelTopup, topupState } = await import("./plernpay.server");
    await cancelTopup(row.pay_ref).catch(() => undefined);
    const state = await topupState(row.pay_ref);
    if (state === "confirmed") {
      await markPaid(sql, row);
      return { ok: true as const, id, balance: null };
    }
    // The QR is (being) cancelled: never leave it on screen as if it could still be paid.
    await sql`update orders set pay_expires_at = least(pay_expires_at, now()) where id = ${id}`;
    // Take coins only once PlernPay says the QR is closed. "pending" (cancel didn't go through),
    // "failed" or no answer: a transfer may still land, so coins too could charge twice.
    if (state !== "cancelled" && state !== "expired") return { ok: false as const, error: "pay" as const };
    return finishCoinOrder(userId, id);
  }
  return finishCoinOrder(userId, id);
}

/** Take the coins for a just-made order; if that fails the order is closed so it never waits for money. */
async function finishCoinOrder(userId: string, id: string) {
  const sql = await getSql();
  const { payOrderWithCoins } = await import("./coins.server");
  const paid = await payOrderWithCoins(sql, userId, id);
  if (!paid.ok) {
    if (paid.error === "coins") {
      await sql`
        update orders set status = 'rejected', admin_note = ${"R coin ไม่พอตอนจ่าย (ยกเลิกเอง ไม่มีเงินเข้า)"}, updated_at = now()
        where id = ${id} and status = 'pending' and paid_at is null and pay_ref is null and slip_hash is null
      `;
      await deleteSecrets(sql, id);
    }
    return { ok: false as const, error: paid.error, balance: paid.balance, price: paid.price };
  }
  await notifyOrder(id, "paid");
  await autoFulfil(id);
  return { ok: true as const, id, balance: paid.balance };
}

/** Link games on automatic payment: the customer adds the Razer link after paying. */
export async function setOrderLink(userId: string, id: string, link: string) {
  if (!link) return { ok: false as const, error: "link" as const };
  if (await razerLinkInUse(userId, [link], id)) return { ok: false as const, error: "linkUsed" as const };
  const sql = await getSql();
  const mine = await sql<{ id: string }>`
    select id from orders
    where id = ${id} and user_id = ${userId} and status in ('pending', 'slip_ok') and razer_link is null`;
  if (!mine.length) return { ok: false as const, error: "closed" as const };
  if (!(await claimRazerLinks(userId, id, [link]))) return { ok: false as const, error: "linkUsed" as const };
  const rows = await sql<{ id: string }>`
    update orders set razer_link = ${link}, updated_at = now()
    where id = ${id} and user_id = ${userId} and status in ('pending', 'slip_ok') and razer_link is null
    returning id
  `;
  if (!rows.length) return { ok: false as const, error: "closed" as const };
  await notifyOrder(id, "link");
  await autoFulfil(id);
  return { ok: true as const };
}

/** New QR on the same order after the old one expired. */
export async function renewPayment(userId: string, id: string) {
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where id = ${id} and user_id = ${userId}`;
  const row = rows[0];
  if (!row || row.status !== "pending" || !row.pay_ref) return { ok: false as const, error: "closed" as const };
  const { cancelTopup, createTopup, topupState } = await import("./plernpay.server");
  // Paid at the last second? Count it instead of making a new QR.
  if ((await topupState(row.pay_ref)) === "confirmed") {
    await markPaid(sql, row);
    return { ok: true as const };
  }
  // The game was closed for maintenance meanwhile: no new QR (money already sent still counts above).
  if (await anyGamePaused(orderGameIds(row))) return { ok: false as const, error: "paused" as const };
  await cancelTopup(row.pay_ref);
  const topup = await createTopup(Number(row.price), `${row.game_name ?? row.game_id} ${row.package_label}`);
  if (!topup) {
    // The old QR is cancelled at PlernPay: never leave it on screen as if it could be paid.
    await sql`update orders set pay_expires_at = least(pay_expires_at, now()), updated_at = now() where id = ${id}`;
    return { ok: false as const, error: "pay" as const };
  }
  await sql`
    update orders set pay_ref = ${topup.ref}, pay_amount = ${topup.amount}, pay_qr = ${topup.qr},
      pay_expires_at = ${topup.expiresAt}, pay_checked_at = null, updated_at = now()
    where id = ${id} and status = 'pending'
  `;
  return { ok: true as const };
}

/** Every game an order is for (cart orders list theirs in items). */
function orderGameIds(row: Row) {
  return [row.game_id, ...(Array.isArray(row.items) ? row.items.map((l) => l.gameId) : [])];
}

async function markPaid(sql: Sql, row: Row) {
  const check: SlipCheck = {
    ...unavailableCheck("PlernPay: money received"),
    provider: "plernpay",
    result: "verified",
    transRef: row.pay_ref,
    amount: num(row.pay_amount),
  };
  const updated = await sql<{ id: string }>`
    update orders set status = 'slip_ok', paid_at = now(), slip_amount = ${row.pay_amount},
      slip_check = ${JSON.stringify(check)}::jsonb, updated_at = now()
    where id = ${row.id} and status = 'pending'
    returning id
  `;
  if (updated.length) {
    await notifyOrder(row.id, "paid");
    await autoFulfil(row.id);
  }
}

/** Ask PlernPay whether the money arrived (at most every 10 s per order). */
async function refreshPayment(sql: Sql, row: Row, quiet = false) {
  if (row.status !== "pending" || !row.pay_ref || row.paid_at) return false;
  const claimed = await sql<{ id: string }>`
    update orders set pay_checked_at = now()
    where id = ${row.id} and (pay_checked_at is null or pay_checked_at < now() - interval '10 seconds')
    returning id
  `;
  if (!claimed.length) return false;
  const { topupState } = await import("./plernpay.server");
  if ((await topupState(row.pay_ref, quiet)) !== "confirmed") return false;
  await markPaid(sql, row);
  return true;
}

/**
 * Background check (Cloudflare Cron, hourly at :37, its own run so it can't use up the other jobs'
 * request budget; audit 2026-12-21): ask PlernPay about unpaid QRs that expired in the last 2 hours, so a payment counts even when the customer closed the page. Hourly, not
 * every few minutes: Neon's free plan would never sleep (100 CU-hours a month). While the page is
 * open it polls every few seconds, and reopening the pay step resumes the same order.
 */
export async function refreshPendingPayments() {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from orders
    where status = 'pending' and pay_ref is not null and paid_at is null
      -- live QRs are polled by the open page; this catches the ones nobody is watching any more
      and pay_expires_at < now() - interval '2 minutes'
      and pay_expires_at > now() - interval '2 hours' and created_at > now() - interval '1 day'
    order by pay_checked_at nulls first, created_at desc limit 6`;
  let paid = 0;
  for (const row of rows) if (await refreshPayment(sql, row, true).catch(() => false)) paid++;
  const { refreshPendingTopups } = await import("./wallet.server");
  const wallet = await refreshPendingTopups();
  return { checked: rows.length, paid, wallet };
}

export type CartInput = {
  lines: { gameId: string; packageId: string; qty: number }[];
  /** UID games: the boxes typed once per game, by game id. */
  fields: Record<string, string[]>;
};

/**
 * Cart checkout (owner 2026-12-07: "จ่ายรวม QR เดียว"): one order for every
 * pack in the cart, priced from the live catalog. UID games need their boxes
 * filled now; link games send one Razer link per pack after paying
 * (setCartLinks). With PlernPay the QR is made now for the total.
 */
export async function createCartOrder(userId: string, input: CartInput, payWith: "qr" | "rcoin" = "qr") {
  if (!input.lines.length) return { ok: false as const, error: "empty" as const };
  const lines: CartLine[] = [];
  let total = 0;
  let cost: number | null = 0;
  const secrets: SecretEntry[] = [];
  for (const want of input.lines) {
    const found = await findActivePackage(want.gameId, want.packageId);
    if (!found) return { ok: false as const, error: "package" as const, gameId: want.gameId };
    if (found.game.paused) return { ok: false as const, error: "paused" as const, gameId: want.gameId };
    let fields: CartLine["fields"] = null;
    if (!found.game.linkFlow) {
      const values = checkFieldValues(found.game.fields, input.fields[found.game.id]);
      if (!values) return { ok: false as const, error: "player" as const, gameId: found.game.id };
      const split = splitSecrets(found.game.fields, values);
      if (split.secrets.length && !secretsAvailable()) return { ok: false as const, error: "secret" as const, gameId: found.game.id };
      fields = split.shown;
      if (!secrets.some((x) => x.gameId === found.game.id)) secrets.push(...split.secrets.map((x) => ({ gameId: found.game.id, ...x })));
    }
    const unitCost = await unitCostOf(found.pack);
    const same = lines.find((l) => l.gameId === found.game.id && l.packageId === found.pack.id);
    if (same) same.qty += want.qty;
    else
      lines.push({
        gameId: found.game.id,
        gameName: found.game.name,
        packageId: found.pack.id,
        packageLabel: found.pack.label,
        qty: want.qty,
        unitPrice: found.pack.price,
        unitCost,
        fields,
        linkFlow: found.game.linkFlow,
        links: [],
      });
  }
  for (const line of lines) {
    total += line.unitPrice * line.qty;
    cost = cost == null || line.unitCost == null ? null : cost + line.unitCost * line.qty;
  }
  total = Math.round(total * 100) / 100;
  if (total <= 0) return { ok: false as const, error: "empty" as const };

  const { createTopup, plernPayConfigured } = await import("./plernpay.server");
  let pay: CreatedTopup | null = null;
  if (payWith === "rcoin") {
    // Paying with R coin: no QR. Check the balance first so a short wallet makes no order.
    const { walletBalance } = await import("./coins.server");
    const balance = await walletBalance(await getSql(), userId);
    if (balance < total) return { ok: false as const, error: "coins" as const, balance, price: total };
  } else if (plernPayConfigured()) {
    // PlernPay refused (recorded + Discord in plernpay.server): the cart still works with the
    // shop's own PromptPay QR + slip, like single packs, instead of stopping every sale.
    pay = await createTopup(total, `ตะกร้า ${lines.length} รายการ`);
  }

  const sql = await getSql();
  const id = await nextOrderId(sql, "W");
  const accounts = await sql<{ name: string }>`select name from "user" where id = ${userId}`;
  const games = [...new Set(lines.map((l) => l.gameName))];
  const first = lines[0];
  // account_info lists every line so the order page, /admin and the CSV show the whole cart.
  const summary = lines.map((l) => ({
    label: `${l.gameName} · ${l.packageLabel} ×${l.qty}`,
    value: l.fields ? l.fields.map((f) => f.value).join(" · ") : "ลิงค์ Razer Gold",
  }));
  await sql`
    insert into orders (id, channel, user_id, customer_name, game_id, game_name, package_id, package_label,
                        player_id, server_id, account_info, items, quantity, unit_price, price, unit_cost,
                        pay_ref, pay_amount, pay_qr, pay_expires_at)
    values (${id}, 'W', ${userId}, ${accounts[0]?.name ?? null}, ${games.length === 1 ? first.gameId : "cart"},
            ${games.join(", ").slice(0, 200)}, ${lines.length === 1 ? first.packageId : "cart"},
            ${lines.map((l) => `${l.packageLabel} ×${l.qty}`).join(", ").slice(0, 200)},
            ${lines.find((l) => l.fields)?.fields?.[0]?.value ?? "-"}, null,
            ${JSON.stringify(summary)}::jsonb, ${JSON.stringify(lines)}::jsonb,
            1, ${total}, ${total}, ${cost == null ? null : Math.round(cost * 100) / 100},
            ${pay?.ref ?? null}, ${pay?.amount ?? null}, ${pay?.qr ?? null}, ${pay?.expiresAt ?? null})
  `;
  await keepSecrets(sql, id, secrets);
  if (payWith === "rcoin") return finishCoinOrder(userId, id);
  return { ok: true as const, id };
}

/** Cart orders with link games: after paying, one Razer link per pack (links[i] = line i). */
export async function setCartLinks(userId: string, id: string, links: string[][]) {
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where id = ${id} and user_id = ${userId}`;
  const row = rows[0];
  if (!row || !Array.isArray(row.items) || !["pending", "slip_ok"].includes(row.status)) {
    return { ok: false as const, error: "closed" as const };
  }
  const items = row.items.map((line, i) => {
    if (!line.linkFlow) return line;
    const mine = (links[i] ?? []).filter(Boolean);
    return { ...line, links: mine.slice(0, line.qty) };
  });
  if (items.some((line) => line.linkFlow && line.links.length !== line.qty)) {
    return { ok: false as const, error: "link" as const };
  }
  const all = items.flatMap((line) => line.links);
  if (new Set(all.map(razerLinkToken)).size !== all.length) return { ok: false as const, error: "same" as const };
  if (await razerLinkInUse(userId, all, id)) return { ok: false as const, error: "linkUsed" as const };
  if (row.razer_link) return { ok: true as const };
  if (!(await claimRazerLinks(userId, id, all))) return { ok: false as const, error: "linkUsed" as const };
  const summary = items.map((l) => ({
    label: `${l.gameName} · ${l.packageLabel} ×${l.qty}`,
    value: l.fields ? l.fields.map((f) => f.value).join(" · ") : l.links.join("\n"),
  }));
  const saved = await sql<{ id: string }>`
    update orders set items = ${JSON.stringify(items)}::jsonb, account_info = ${JSON.stringify(summary)}::jsonb,
      razer_link = ${all.join("\n")}, updated_at = now()
    where id = ${id} and user_id = ${userId} and razer_link is null
    returning id
  `;
  if (saved.length) {
    await notifyOrder(id, "link");
    await autoFulfil(id);
  }
  return { ok: true as const };
}

export type ManualOrderInput = {
  channel: Channel;
  gameId: string;
  packageId: string;
  quantity: number;
  unitPrice: number | null;
  playerId: string;
  serverId: string;
  customerName: string;
  customerContact: string;
  orderRoom: string;
  note: string;
  done: boolean;
  bankChecked: boolean;
  bonusCredit: boolean;
};

export async function adminCreateOrder(userId: string, input: ManualOrderInput) {
  const email = await requireAdmin(userId);
  const result = await adminCreateOrderRun(email, userId, input);
  const { auditResult } = await import("@/lib/auth/admin-guard.server");
  return auditResult(email, "createOrder", `${input.channel} ${input.gameId}/${input.packageId} x${input.quantity}${input.done ? " done" : ""}`, result);
}

/** Admin records an order that came in through LINE, Discord or the shop. */
async function adminCreateOrderRun(email: string, userId: string, input: ManualOrderInput) {
    const found = await findActivePackage(input.gameId, input.packageId, true);
  if (!found) return { ok: false as const, error: "package" as const };
  if (input.done && !input.bankChecked) return { ok: false as const, error: "bank" as const };
  const unitPrice = input.unitPrice ?? found.pack.price;
  const unitCost = await unitCostOf(found.pack);
  const sql = await getSql();
  const id = await nextOrderId(sql, input.channel);
  await sql`
    insert into orders (id, channel, user_id, customer_name, customer_contact, order_room, game_id, game_name,
                        package_id, package_label, player_id, server_id, quantity, unit_price, price, unit_cost,
                        status, admin_note, bonus_credit, created_by, fulfilled_by, bank_checked_by, bank_checked_at)
    values (${id}, ${input.channel}, null, ${input.customerName || null}, ${input.customerContact || null},
            ${input.orderRoom || null}, ${found.game.id}, ${found.game.name}, ${found.pack.id}, ${found.pack.label},
            ${input.playerId || "-"}, ${input.serverId || null}, ${input.quantity}, ${unitPrice},
            ${Math.round(unitPrice * input.quantity * 100) / 100}, ${unitCost},
            ${input.done ? "done" : "pending"}, ${input.note || null}, ${input.bonusCredit}, ${email},
            ${input.done ? email : null}, ${input.done ? email : null}, ${input.done ? new Date().toISOString() : null})
  `;
  return { ok: true as const, id };
}

export async function getOrderView(userId: string, id: string): Promise<OrderView | null> {
  const sql = await getSql();
  let rows = await sql<Row>`select * from orders where id = ${id}`;
  if (!rows[0]) return null;
  // An admin's session counts as admin here only once unlocked (2FA step-up), so a
  // stolen cookie can't read other customers' orders by walking order numbers.
  const admin =
    (await isAdminUser(userId)) &&
    (await (await import("@/lib/auth/admin-guard.server")).adminLockState(userId)) === "ok";
  if (rows[0].user_id !== userId && !admin) return null;
  if (await refreshPayment(sql, rows[0])) rows = await sql<Row>`select * from orders where id = ${id}`;
  // Supplier still topping up: ask it (at most every 15 s per order).
  if (rows[0].status === "slip_ok" && (rows[0].fulfil_state === "processing" || rows[0].fulfil_state === "sending")) {
    const { refreshFulfil } = await import("./fulfil.server");
    if (await refreshFulfil(id).catch(() => null)) rows = await sql<Row>`select * from orders where id = ${id}`;
  }
  const row = rows[0];
  const order = toOrder(row);
  if (!admin) hideCosts(order);
  const payment = await getPaymentSettings();
  // The QR is only needed while the slip is missing.
  const qr =
    order.status !== "pending" || order.slipReceived
      ? null
      : row.pay_qr
        ? await QRCode.toDataURL(row.pay_qr, { margin: 1, width: 320 }).catch(() => null)
        : await payQr(order.price);
  return { order, qr, payeeName: payment.promptPayName || null, serverNow: new Date().toISOString() };
}

export async function listMyOrders(userId: string) {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from orders where user_id = ${userId} order by created_at desc limit 100
  `;
  return rows.map((row) => hideCosts(toOrder(row)));
}

/** Customer's slip: checked (SlipOK / amount reader) and kept so an admin can look at it. */
export async function attachSlip(userId: string, id: string, imageHash: string, image: string) {
  const result = await checkSlip(userId, id, imageHash, image);
  if (result.ok || result.error === "amount" || result.error === "manual") {
    const sql = await getSql();
    const kept = await sql<{ id: string }>`select id from orders where id = ${id} and user_id = ${userId} and slip_hash = ${imageHash}`;
    if (kept.length) {
      await sql`
        insert into order_slips (order_id, image) values (${id}, ${image})
        on conflict (order_id) do update set image = excluded.image, created_at = now()
      `;
      await notifyOrder(id, "slip");
      // A slip on an order that had a PlernPay QR, or with the amount of a transfer
      // PlernPay already confirmed, waits for an admin (security review 2026-12-11).
      if (result.ok) {
        const order = await sql<{ pay_ref: string | null; slip_amount: string | null }>`
          select pay_ref, slip_amount from orders where id = ${id}
        `;
        const { matchesPlernPayAmount } = await import("./coins.server");
        if (!order[0]?.pay_ref && !(await matchesPlernPayAmount(sql, num(order[0]?.slip_amount ?? null)))) await autoFulfil(id);
      }
    }
  }
  return result;
}

async function checkSlip(userId: string, id: string, imageHash: string, image: string) {
  try {
    const bytes = slipBytes(image, imageHash);
    if (!bytes) return { ok: false as const, error: "invalid" as const };
    const sql = await getSql();
    const rows = await sql<Row>`select * from orders where id = ${id} and user_id = ${userId}`;
    const row = rows[0];
    if (!row) return { ok: false as const, error: "missing" as const };
    if (row.status !== "pending") return { ok: false as const, error: "closed" as const };
    // Same image on another order or on an R coin top-up (security review 2026-12-09).
    const used = await sql<{ id: string }>`
      select id from orders where slip_hash = ${imageHash} and id <> ${id}
      union all select id from wallet_topups where slip_hash = ${imageHash}
    `;
    if (used.length) {
      // Same image as another order: remember why, so the order page can say so.
      const check = { ...unavailableCheck("same slip image as another order or R coin top-up"), result: "duplicate" as const };
      await sql`update orders set slip_check = ${JSON.stringify(check)}::jsonb, updated_at = now() where id = ${id}`;
      return { ok: false as const, error: "duplicate" as const };
    }
    const { claimSlip } = await import("./slip-claims.server");
    if (!(await claimSlip(sql, `hash:${imageHash}`, "order", id))) return { ok: false as const, error: "duplicate" as const };

    // Automatic-payment orders show price + satang in the QR: that is what the slip should say.
    const price = num(row.pay_amount) ?? Number(row.price);
    const payment = await getPaymentSettings();
    const { verifySlipWithSlipOk } = await import("./slipok.server");
    let check = await verifySlipWithSlipOk(bytes, price, payment.promptPayId);
    if (check?.transRef) {
      const sameTransfer = await sql<{ id: string }>`
        select id from orders where slip_trans_ref = ${check.transRef} and id <> ${id}
        union all select id from wallet_topups where slip_trans_ref = ${check.transRef}
      `;
      if (sameTransfer.length || !(await claimSlip(sql, `ref:${check.transRef}`, "order", id))) {
        check = { ...check, result: "duplicate" };
      }
    }
    if (check && check.result !== "unavailable") return await saveSlipOkResult(sql, id, imageHash, check);

    // SlipOK not set up or not reachable: read the amount ourselves, admin checks the bank.
    const { readSlipImage } = await import("@/lib/slip-ocr.server");
    const amount = await readSlipImage(bytes);
    if (check) await sql`update orders set slip_check = ${JSON.stringify(check)}::jsonb where id = ${id}`;
    if (amount == null) {
      // Couldn't read it: keep the slip for an admin to check by hand (owner's rule).
      await sql`
        update orders set slip_hash = ${imageHash},
          slip_check = ${JSON.stringify({ ...unavailableCheck("รอแอดมินตรวจสลิปเอง"), amount: null })}::jsonb,
          updated_at = now()
        where id = ${id} and status = 'pending' and paid_at is null
      `;
      return { ok: false as const, error: "manual" as const };
    }
    const matches = Math.abs(amount - price) < 0.005;
    // A readable, matching amount is NOT proof of payment: slips can be edited.
    // The order moves to slip_ok and an admin confirms the money arrived in the bank.
    await sql`
      update orders
      set slip_hash = ${imageHash}, slip_amount = ${amount},
          status = ${matches ? "slip_ok" : "pending"}, updated_at = now()
      where id = ${id} and status = 'pending' and paid_at is null
    `;
    return matches
      ? { ok: true as const, amount }
      : { ok: false as const, error: "amount" as const, amount };
  } catch (error) {
    console.error("[orders] attach slip failed", error);
    return { ok: false as const, error: "failed" as const };
  }
}

/** Save what SlipOK said about the slip and tell the customer. */
async function saveSlipOkResult(sql: Sql, id: string, imageHash: string, check: SlipCheck) {
  const json = JSON.stringify(check);
  if (check.result === "verified") {
    try {
      // Bank-confirmed slip. The admin still checks the bank before "done".
      await sql`
        update orders
        set slip_hash = ${imageHash}, slip_amount = ${check.amount}, slip_check = ${json}::jsonb,
            slip_trans_ref = ${check.transRef}, status = 'slip_ok', updated_at = now()
        where id = ${id} and status = 'pending' and paid_at is null
      `;
      return { ok: true as const, amount: check.amount ?? 0 };
    } catch (error) {
      // Unique slip_trans_ref: the same transfer was saved on another order a moment ago.
      console.error("[orders] slip save failed", error);
      await sql`update orders set slip_check = ${JSON.stringify({ ...check, result: "duplicate" })}::jsonb where id = ${id}`;
      return { ok: false as const, error: "duplicate" as const };
    }
  }
  if (check.result === "amount") {
    try {
      // Keep the bank transfer ref too, so the same transfer can't be reused on an R coin top-up.
      await sql`
        update orders set slip_hash = ${imageHash}, slip_amount = ${check.amount}, slip_check = ${json}::jsonb,
          slip_trans_ref = ${check.transRef}, updated_at = now()
        where id = ${id} and status = 'pending' and paid_at is null
      `;
    } catch (error) {
      const { isUniqueViolation } = await import("./slip-claims.server");
      if (!isUniqueViolation(error)) throw error;
      await sql`update orders set slip_check = ${JSON.stringify({ ...check, result: "duplicate" })}::jsonb where id = ${id}`;
      return { ok: false as const, error: "duplicate" as const };
    }
    return { ok: false as const, error: "amount" as const, amount: check.amount };
  }
  await sql`update orders set slip_check = ${json}::jsonb, updated_at = now() where id = ${id}`;
  if (check.result === "duplicate") return { ok: false as const, error: "duplicate" as const };
  if (check.result === "receiver") return { ok: false as const, error: "receiver" as const };
  return { ok: false as const, error: "fake" as const };
}

export type OrderFilter = { status: OrderStatus | "all"; channel: Channel | "all" };

async function queryOrders(filter: OrderFilter, limit: number) {
  const sql = await getSql();
  const rows = await sql<Row>`
    select o.*, u.email as account_email, u.name as account_name
    from orders o left join "user" u on u.id = o.user_id
    where (${filter.status} = 'all' or o.status = ${filter.status})
      and (${filter.channel} = 'all' or o.channel = ${filter.channel})
    order by o.created_at desc
    limit ${limit}
  `;
  return rows.map(toOrder);
}

export async function adminListOrders(userId: string, filter: OrderFilter) {
  await requireAdmin(userId);
  return queryOrders(filter, 300);
}

export async function adminSetStatus(userId: string, id: string, status: OrderStatus, note: string, bankChecked: boolean) {
  const email = await requireAdmin(userId);
  const result = await adminSetStatusRun(email, userId, id, status, note, bankChecked);
  const { auditResult } = await import("@/lib/auth/admin-guard.server");
  return auditResult(email, "orderStatus", `${id} → ${status}${bankChecked ? " (bank ✓)" : ""}`, result);
}

async function adminSetStatusRun(
  email: string,
  userId: string,
  id: string,
  status: OrderStatus,
  note: string,
  bankChecked: boolean,
) {
  const sql = await getSql();
  // Slips can be faked: "done" requires the admin to confirm the money is in the bank.
  // Test orders (no money) may skip that step.
  const { coinPaid, coinRefunded, refundOrderCoins } = await import("./coins.server");
  const coins = await coinPaid(sql, id);
  // R coin orders: the coins were given back when it was cancelled, so it stays cancelled.
  if (coins != null && status !== "rejected" && (await coinRefunded(sql, id))) {
    return { ok: false as const, error: "refunded" as const };
  }
  // Cancelling a coin order gives the coins back, so never once the pack was (or may be) delivered.
  if (coins != null && status === "rejected") {
    const state = await sql<{ status: OrderStatus; live: boolean }>`
      select status, exists (
        select 1 from supplier_orders s where s.order_id = o.id and s.status in ('sending', 'processing', 'success', 'unknown')
      ) as live
      from orders o where o.id = ${id}
    `;
    if (state[0]?.status === "done") return { ok: false as const, error: "delivered" as const };
    if (state[0]?.live) return { ok: false as const, error: "supplier" as const };
  }
  if (status === "done" && !bankChecked) {
    // Paid with R coin = the money reached the bank when the coins were topped up.
    const test = await sql<{ is_test: boolean }>`select is_test from orders where id = ${id}`;
    if (!test[0]?.is_test && coins == null) return { ok: false as const, error: "bank" as const };
  }
  await sql`
    update orders set status = ${status}, admin_note = coalesce(${note || null}, admin_note), updated_at = now(),
      bank_checked_by = case when ${status} = 'done' then ${email} else bank_checked_by end,
      bank_checked_at = case when ${status} = 'done' then now() else bank_checked_at end,
      fulfilled_by = case when ${status} = 'done' then coalesce(fulfilled_by, ${email}) else fulfilled_by end
    where id = ${id}
  `;
  // Finished either way: the game password is not needed any more.
  if (status === "done" || status === "rejected") await deleteSecrets(sql, id);
  // Cancelled after paying with R coin: the coins go back to the customer (once).
  const refunded = status === "rejected" && coins != null ? await refundOrderCoins(sql, id, email) : 0;
  if (refunded > 0) {
    await sql`
      update orders set admin_note = concat_ws(' · ', admin_note, ${`คืน ${refunded.toLocaleString("en-US")} R coin เข้าบัญชีแล้ว`}::text), updated_at = now()
      where id = ${id}
    `;
  }
  const emailed = status === "done" ? await sendReceipt(sql, id) : false;
  return { ok: true as const, emailed, refunded };
}

/** Public address of the shop for links in emails. */
function siteOrigin(): string | null {
  const raw = process.env.BETTER_AUTH_URL?.trim() || process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || "";
  if (!raw) return null;
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return null;
  }
}

/**
 * "Order complete" email to the customer, once per order (owner 2026-12-07:
 * the receipt goes by email). Skipped without SMTP or a customer account;
 * a failed send never blocks marking the order done.
 */
export async function sendReceipt(sql: Sql, id: string): Promise<boolean> {
  const { mailConfigured, sendOrderReceiptEmail } = await import("../auth/mailer.server");
  if (!mailConfigured()) return false;
  const claimed = await sql<Row & { email: string | null; user_name: string | null }>`
    update orders o set receipt_sent_at = now()
    from "user" u
    where o.id = ${id} and o.status = 'done' and o.receipt_sent_at is null and u.id = o.user_id
      and coalesce(u."isAnonymous", false) = false
    returning o.*, u.email, u.name as user_name
  `;
  const row = claimed[0];
  if (!row?.email) return false;
  const order = toOrder(row);
  const lines: ReceiptLine[] = order.items
    ? order.items.map((line) => ({
        label: `${line.gameName} · ${line.packageLabel} ×${line.qty}`,
        detail: [
          ...(line.fields ?? []),
          ...line.links.map((link, n) => ({
            label: line.links.length > 1 ? `Razer Link ${n + 1}` : "Razer Link",
            value: link,
            link: true,
          })),
        ],
        price: line.unitPrice * line.qty,
      }))
    : [
        {
          label: `${order.gameName ?? order.gameId} · ${order.packageLabel}${order.quantity > 1 ? ` ×${order.quantity}` : ""}`,
          detail: order.razerLink
            ? [{ label: "Razer Link", value: order.razerLink, link: true }]
            : (order.accountInfo ?? [{ label: "ไอดีผู้เล่น", value: order.playerId }]),
          price: order.price,
        },
      ];
  const origin = siteOrigin();
  try {
    await sendOrderReceiptEmail({
      to: row.email,
      name: order.customerName ?? row.user_name,
      orderId: order.id,
      createdAt: new Date(order.createdAt),
      lines,
      total: order.price,
      orderUrl: origin ? `${origin}/order/${encodeURIComponent(order.id)}` : null,
    });
    return true;
  } catch (error) {
    console.error("[orders] receipt email failed", error);
    // Let a later "done" try again.
    await sql`update orders set receipt_sent_at = null where id = ${id}`;
    return false;
  }
}

export async function adminSetBonus(userId: string, id: string, bonusCredit: boolean) {
  await requireAdmin(userId);
  const sql = await getSql();
  await sql`update orders set bonus_credit = ${bonusCredit}, updated_at = now() where id = ${id}`;
  return { ok: true as const };
}

// ---- sales summary (mirrors the sheet's "สรุปยอดขาย" tab) -------------------

type Totals = { orders: number; sales: number; cost: number; profit: number; missingCost: number };

export type SalesSummary = {
  ranges: { key: string; th: string; totals: Totals }[];
  channels: { channel: Channel; totals: Totals }[];
  months: { period: string; totals: Totals }[];
  topPackages: { label: string; gameName: string; count: number; sales: number; profit: number }[];
};

export async function adminSalesSummary(userId: string): Promise<SalesSummary> {
  await requireAdmin(userId);
  return salesSummary();
}

/** Same numbers as the admin tab, without the admin check: only for server jobs (daily report). */
export async function salesSummary(): Promise<SalesSummary> {
  const sql = await getSql();
  // Only completed orders count as sales, like "ลูกค้าได้รับแล้ว" in the sheet.
  const rows = await sql<Row>`select * from orders where status = 'done' and is_test = false order by created_at`;
  const orders = rows.map(toOrder);
  const add = (list: typeof orders): Totals => {
    const totals = { orders: 0, sales: 0, cost: 0, profit: 0, missingCost: 0 };
    for (const o of list) {
      totals.orders += 1;
      totals.sales += o.price;
      if (o.cost == null) totals.missingCost += 1;
      else {
        totals.cost += o.cost;
        totals.profit += o.profit ?? 0;
      }
    }
    return totals;
  };
  const day = (d: Date) => periodOf(d) + String(new Date(d.getTime() + 7 * 3600e3).getUTCDate()).padStart(2, "0");
  const now = new Date();
  const today = day(now);
  const yesterday = day(new Date(now.getTime() - 86400e3));
  const thisMonth = periodOf(now);
  const bkk = new Date(now.getTime() + 7 * 3600e3);
  const lmYear = bkk.getUTCMonth() === 0 ? bkk.getUTCFullYear() - 1 : bkk.getUTCFullYear();
  const lmMonth = bkk.getUTCMonth() === 0 ? 12 : bkk.getUTCMonth();
  const lastMonth = String(lmYear % 100).padStart(2, "0") + String(lmMonth).padStart(2, "0");
  const at = (o: Order) => new Date(o.createdAt);

  const months = new Map<string, typeof orders>();
  for (const o of orders) {
    const p = periodOf(at(o));
    months.set(p, [...(months.get(p) ?? []), o]);
  }
  const packs = new Map<string, { label: string; gameName: string; count: number; sales: number; profit: number }>();
  for (const o of orders) {
    const entry = packs.get(o.packageId) ?? { label: o.packageLabel, gameName: o.gameName ?? "", count: 0, sales: 0, profit: 0 };
    entry.count += o.quantity;
    entry.sales += o.price;
    entry.profit += o.profit ?? 0;
    packs.set(o.packageId, entry);
  }
  return {
    ranges: [
      { key: "today", th: "วันนี้", totals: add(orders.filter((o) => day(at(o)) === today)) },
      { key: "yesterday", th: "เมื่อวาน", totals: add(orders.filter((o) => day(at(o)) === yesterday)) },
      { key: "month", th: "เดือนนี้", totals: add(orders.filter((o) => periodOf(at(o)) === thisMonth)) },
      { key: "lastMonth", th: "เดือนที่แล้ว", totals: add(orders.filter((o) => periodOf(at(o)) === lastMonth)) },
      { key: "all", th: "ทั้งหมด", totals: add(orders) },
    ],
    channels: (["W", "L", "D"] as Channel[]).map((channel) => ({
      channel,
      totals: add(orders.filter((o) => o.channel === channel && periodOf(at(o)) === thisMonth)),
    })),
    months: [...months.entries()].sort(([a], [b]) => (a < b ? 1 : -1)).map(([period, list]) => ({ period, totals: add(list) })),
    topPackages: [...packs.values()].sort((a, b) => b.count - a.count).slice(0, 10),
  };
}

// ---- dashboard (/admin → แดชบอร์ด) ------------------------------------------

/** Who bought, so repeat buyers can be told apart: the account for web orders, the contact for LINE/Discord. */
function dashCustomer(row: Row) {
  if ((row.channel ?? "W") === "W") return row.user_id ? `u:${row.user_id}` : null;
  const who = (row.customer_contact || row.customer_name || "").trim().toLowerCase();
  return who ? `${row.channel}:${who}` : null;
}

function dashLines(o: Order): DashLine[] {
  if (o.items?.length)
    return o.items.map((line) => ({
      gameId: line.gameId,
      gameName: line.gameName,
      packageId: line.packageId,
      packageLabel: line.packageLabel,
      qty: line.qty,
      sales: line.qty * line.unitPrice,
      cost: line.unitCost == null ? null : line.qty * line.unitCost,
    }));
  return [
    { gameId: o.gameId, gameName: o.gameName ?? o.gameId, packageId: o.packageId, packageLabel: o.packageLabel, qty: o.quantity, sales: o.price, cost: o.cost },
  ];
}

export async function adminDashboard(userId: string, range: DashRange): Promise<Dashboard> {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where status = 'done' and is_test = false order by created_at`;
  const orders: DashOrder[] = rows.map((row) => {
    const o = toOrder(row);
    return { createdAt: o.createdAt, price: o.price, cost: o.cost, customer: dashCustomer(row), lines: dashLines(o) };
  });
  const coins = await sql<{ created_at: string | Date; delta: string; ref: string }>`
    select created_at, delta, ref from wallet_ledger`;
  return buildDashboard(
    orders,
    coins.map((m) => ({ createdAt: new Date(m.created_at).toISOString(), delta: Number(m.delta), ref: m.ref })),
    range,
    new Date(),
  );
}

// ---- CSV export (columns match the sheet tab "บันทึกการขาย (เว็บ)") -------------

export const EXPORT_HEADERS = [
  "เลขออเดอร์",
  "ช่องทาง",
  "วันที่",
  "เกม",
  "แพ็กเกจ",
  "จำนวน",
  "ราคาขาย/แพ็ก (บาท)",
  "ยอดขายรวม (บาท)",
  "ต้นทุน/แพ็ก (บาท)",
  "ต้นทุนรวม (บาท)",
  "กำไร (บาท)",
  "กำไร %",
  "ลูกค้า",
  "Discord / LINE ID",
  "ไอดีผู้เล่น",
  "ห้องออเดอร์",
  "สถานะ",
  "เติมโดย",
  "+1 เครดิต",
  "หมายเหตุ",
];

const STATUS_SHEET: Record<OrderStatus, string> = {
  pending: "รอชำระ",
  slip_ok: "รอเติม",
  done: "ลูกค้าได้รับแล้ว",
  rejected: "ยกเลิก",
};
const CHANNEL_SHEET: Record<Channel, string> = { W: "เว็บ", L: "LINE", D: "Discord" };

function csvCell(value: unknown) {
  const text = value == null ? "" : String(value);
  // Keep formulas from running when the CSV is opened in a spreadsheet.
  const safe = text.length > 1 && /^[=+\-@]/.test(text) && !/^-?\d+(\.\d+)?%?$/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export async function adminExportCsv(userId: string, filter: OrderFilter) {
  await requireAdmin(userId);
  // Test orders are not sales: they stay out of the sheet export.
  const orders = (await queryOrders(filter, 100000)).filter((o) => !o.isTest);
  const fmtDate = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 7 * 3600e3);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
  };
  const lines = [EXPORT_HEADERS.join(",")];
  for (const o of [...orders].reverse()) {
    lines.push(
      [
        o.id,
        CHANNEL_SHEET[o.channel],
        fmtDate(o.createdAt),
        o.gameName ?? o.gameId,
        o.packageLabel,
        o.quantity,
        o.unitPrice.toFixed(2),
        o.price.toFixed(2),
        o.unitCost?.toFixed(2) ?? "",
        o.cost?.toFixed(2) ?? "",
        o.profit?.toFixed(2) ?? "",
        o.profit != null && o.price ? `${((o.profit / o.price) * 100).toFixed(2)}%` : "",
        o.customerName ?? o.accountName ?? "",
        o.customerContact ?? "",
        o.playerId,
        o.orderRoom ?? "",
        STATUS_SHEET[o.status],
        o.fulfilledBy ?? "",
        o.bonusCredit ? "TRUE" : "FALSE",
        o.adminNote ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return "﻿" + lines.join("\n");
}

export function slipBytes(image: string, imageHash: string) {
  if (image.length > 1_600_000) return null;
  const bytes = Buffer.from(image, "base64");
  if (bytes.length < 32 || bytes.length > 1_200_000) return null;
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash !== imageHash) return null;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const webp = bytes[0] === 0x52 && bytes[1] === 0x49;
  if (!jpeg && !png && !webp) return null;
  return bytes;
}

/** Admin: the slip image the customer attached, as a data URL. */
export async function adminSlipImage(userId: string, id: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<{ image: string }>`select image from order_slips where order_id = ${id}`;
  const image = rows[0]?.image;
  if (!image) return null;
  const type = image.startsWith("iVBOR") ? "image/png" : image.startsWith("UklGR") ? "image/webp" : "image/jpeg";
  return `data:${type};base64,${image}`;
}
