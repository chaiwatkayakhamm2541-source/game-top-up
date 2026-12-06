import { createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { getSql } from "@/lib/db";
import { findPackage } from "./catalog";
import { promptPayPayload } from "./promptpay";
import type { Order, OrderStatus, OrderView } from "./types";

type Row = {
  id: string;
  user_id: string;
  game_id: string;
  package_id: string;
  package_label: string;
  player_id: string;
  server_id: string | null;
  price: number;
  status: OrderStatus;
  slip_amount: string | null;
  admin_note: string | null;
  created_at: string | Date;
  account_email?: string | null;
  account_name?: string | null;
};

function toOrder(row: Row): Order {
  return {
    id: row.id,
    gameId: row.game_id,
    packageId: row.package_id,
    packageLabel: row.package_label,
    playerId: row.player_id,
    serverId: row.server_id,
    price: Number(row.price),
    status: row.status,
    slipAmount: row.slip_amount == null ? null : Number(row.slip_amount),
    adminNote: row.admin_note,
    createdAt: new Date(row.created_at).toISOString(),
    accountEmail: row.account_email ?? null,
    accountName: row.account_name ?? null,
  };
}

/** Admins are listed in ADMIN_EMAILS (comma separated). Never hard-code emails. */
export async function isAdminUser(userId: string) {
  const admins = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (!admins.length) return false;
  const sql = await getSql();
  const rows = await sql<{ email: string }>`select email from "user" where id = ${userId}`;
  return admins.includes(rows[0]?.email?.trim().toLowerCase() ?? "");
}

async function requireAdmin(userId: string) {
  if (!(await isAdminUser(userId))) throw new Error("Forbidden");
}

function newOrderId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(8);
  let id = "";
  for (const byte of bytes) id += alphabet[byte % alphabet.length];
  return `TU-${id}`;
}

export async function createOrder(
  userId: string,
  input: { gameId: string; packageId: string; playerId: string; serverId: string },
) {
  const found = findPackage(input.gameId, input.packageId);
  if (!found) return { ok: false as const, error: "package" as const };
  if (!input.playerId) return { ok: false as const, error: "player" as const };
  if (found.game.needsServer && !input.serverId) return { ok: false as const, error: "server" as const };
  const sql = await getSql();
  const id = newOrderId();
  await sql`
    insert into orders (id, user_id, game_id, package_id, package_label, player_id, server_id, price)
    values (${id}, ${userId}, ${found.game.id}, ${found.pack.id}, ${found.pack.label},
            ${input.playerId}, ${found.game.needsServer ? input.serverId : null}, ${found.pack.price})
  `;
  return { ok: true as const, id };
}

export async function getOrderView(userId: string, id: string): Promise<OrderView | null> {
  const sql = await getSql();
  const rows = await sql<Row>`select * from orders where id = ${id}`;
  const row = rows[0];
  if (!row) return null;
  if (row.user_id !== userId && !(await isAdminUser(userId))) return null;
  const order = toOrder(row);
  const promptPayId = process.env.PROMPTPAY_ID?.trim();
  let qr: string | null = null;
  if (promptPayId && order.status === "pending") {
    qr = await QRCode.toDataURL(promptPayPayload(promptPayId, order.price), { margin: 1, width: 320 });
  }
  return {
    order,
    qr,
    payeeName: process.env.PROMPTPAY_NAME?.trim() || null,
  };
}

export async function listMyOrders(userId: string) {
  const sql = await getSql();
  const rows = await sql<Row>`
    select * from orders where user_id = ${userId} order by created_at desc limit 100
  `;
  return rows.map(toOrder);
}

export async function attachSlip(userId: string, id: string, imageHash: string, image: string) {
  try {
    const bytes = slipBytes(image, imageHash);
    if (!bytes) return { ok: false as const, error: "invalid" as const };
    const sql = await getSql();
    const rows = await sql<Row>`select * from orders where id = ${id} and user_id = ${userId}`;
    const row = rows[0];
    if (!row) return { ok: false as const, error: "missing" as const };
    if (row.status !== "pending") return { ok: false as const, error: "closed" as const };
    const used = await sql<{ id: string }>`select id from orders where slip_hash = ${imageHash}`;
    if (used.length && used[0]?.id !== id) return { ok: false as const, error: "duplicate" as const };

    const { readSlipImage } = await import("@/lib/slip-ocr.server");
    const amount = await readSlipImage(bytes);
    if (amount == null) return { ok: false as const, error: "unread" as const };
    const matches = Math.abs(amount - Number(row.price)) < 0.005;
    // A readable, matching amount is NOT proof of payment: slips can be edited.
    // The order moves to slip_ok and an admin confirms the money arrived in the bank.
    await sql`
      update orders
      set slip_hash = ${imageHash}, slip_amount = ${amount},
          status = ${matches ? "slip_ok" : "pending"}, updated_at = now()
      where id = ${id}
    `;
    return matches
      ? { ok: true as const, amount }
      : { ok: false as const, error: "amount" as const, amount };
  } catch (error) {
    console.error("[orders] attach slip failed", error);
    return { ok: false as const, error: "failed" as const };
  }
}

export async function adminListOrders(userId: string, status: OrderStatus | "all") {
  await requireAdmin(userId);
  const sql = await getSql();
  const rows = await sql<Row>`
    select o.*, u.email as account_email, u.name as account_name
    from orders o join "user" u on u.id = o.user_id
    where ${status} = 'all' or o.status = ${status}
    order by o.created_at desc
    limit 200
  `;
  return rows.map(toOrder);
}

export async function adminSetStatus(userId: string, id: string, status: OrderStatus, note: string) {
  await requireAdmin(userId);
  const sql = await getSql();
  await sql`
    update orders set status = ${status}, admin_note = ${note || null}, updated_at = now()
    where id = ${id}
  `;
  return { ok: true as const };
}

function slipBytes(image: string, imageHash: string) {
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
