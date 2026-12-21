import type { SlipCheck } from "./slipok";

/** One line of a cart order (orders.items). */
export type CartLine = {
  gameId: string;
  gameName: string;
  packageId: string;
  packageLabel: string;
  qty: number;
  unitPrice: number;
  /** Admin only; null for customers or when unknown. */
  unitCost: number | null;
  /** UID games: what the customer typed. */
  fields: { label: string; value: string }[] | null;
  /** Razer link games: one link per pack (qty links), sent after paying. */
  linkFlow: boolean;
  links: string[];
};

export type OrderStatus = "pending" | "slip_ok" | "done" | "rejected";

export const ORDER_STATUSES: OrderStatus[] = ["pending", "slip_ok", "done", "rejected"];

export type Channel = "W" | "L" | "D";

export type Order = {
  id: string;
  /** W = website, L = LINE, D = Discord */
  channel: Channel;
  gameId: string;
  gameName: string | null;
  packageId: string;
  packageLabel: string;
  playerId: string;
  serverId: string | null;
  /** Razer Gold payment link the customer sent (link-flow games). */
  razerLink: string | null;
  /** What the customer filled in (UID, server...), with the label shown at the time. */
  accountInfo: { label: string; value: string }[] | null;
  quantity: number;
  /** Cart orders: the packs bought together (one QR for all). Null for one-pack orders. */
  items: CartLine[] | null;
  unitPrice: number;
  /** Total price (unitPrice x quantity). */
  price: number;
  /** Admin only; null for customers or when the cost is unknown. */
  unitCost: number | null;
  cost: number | null;
  profit: number | null;
  status: OrderStatus;
  slipAmount: number | null;
  /** Latest SlipOK check of the customer's slip; null when SlipOK wasn't used. */
  slipCheck: SlipCheck | null;
  /** Automatic payment (PlernPay): the QR amount is price + satang and the bank confirms it. */
  /** The customer attached a slip that was kept (read or not): an admin can check it. */
  slipReceived: boolean;
  autoPay: boolean;
  payAmount: number | null;
  payExpiresAt: string | null;
  paidAt: string | null;
  adminNote: string | null;
  bankCheckedBy: string | null;
  customerName: string | null;
  customerContact: string | null;
  orderRoom: string | null;
  fulfilledBy: string | null;
  bonusCredit: boolean;
  /** Admin test order (paying skipped): never sent to the supplier, never counted in sales. */
  isTest: boolean;
  /** Supplier auto top-up (fulfil.ts): null = not tried. Admin only. */
  fulfilState: "sending" | "processing" | "done" | "failed" | null;
  createdBy: string | null;
  createdAt: string;
  accountEmail: string | null;
  accountName: string | null;
};

export type OrderView = {
  order: Order;
  /** PromptPay QR as a data URL; null when paid or no PromptPay account is set. */
  qr: string | null;
  payeeName: string | null;
  /** Server clock, so the 15-minute countdown is right even if the phone's clock is off. */
  serverNow: string;
};

/** Minutes the customer is told the top-up takes after sending the link. */
export const TOPUP_MINUTES = 15;

export const STATUS_TEXT: Record<OrderStatus, { th: string; en: string }> = {
  pending: { th: "รอชำระเงิน", en: "Awaiting payment" },
  slip_ok: { th: "รอแอดมินเติม", en: "Topping up" },
  done: { th: "เติมสำเร็จ", en: "Completed" },
  rejected: { th: "ถูกปฏิเสธ", en: "Rejected" },
};

export type Package = {
  id: string;
  gameId: string;
  label: string;
  price: number;
  /** Optional crossed-out price to show a discount. */
  fullPrice: number | null;
  /**
   * Short label shown on the package card, e.g. "คุ้มค่า". Empty = none. Admin catalog: what the
   * admin typed. Public catalog: what the card shows ("ขายดี" / "แนะนำ" from sales win, see pack-sales.ts).
   */
  tag: string;
  /** Picture on the pack card, e.g. "/packs/c9k-token-1-v1.svg". Empty = none. */
  image: string;
  /** Packs sold in completed orders (cart lines included). Public: null when hidden by the setting or under the minimum. */
  sold: number | null;
  /** Group heading on the game page (e.g. "Diamonds", "Pass"). Empty = no group. */
  category: string;
  active: boolean;
  sort: number;
  /** Admin only (stripped from the public catalog). USD face value. */
  usdValue: number | null;
  /** Admin only. Fixed cost per pack; when null, usdValue x usdRate + fee. */
  cost: number | null;
  /** Admin only. The supplier's (SuperSix) product code for automatic top-up; empty = admin tops up by hand. */
  supplierCode?: string;
};

/** One box the customer fills in on a UID game. options set = dropdown, else a text box. */
export type GameField = {
  label: string;
  placeholder: string;
  options: string[];
  /** Small help line under the box (e.g. "กรอกเฉพาะตัวเลข · UID มักมี 12–18 หลัก"). */
  hint?: string;
  /** Digits only, with this many digits (e.g. ROV UID 12-18). */
  digits?: { min: number; max: number };
  /** A game password (ID/PASS games, owner 2026-12-09): encrypted in order_secrets, never shown or stored in plain text. */
  secret?: boolean;
};

/** How a game is topped up, for the home page filter (owner 2026-12-09). Razer link games are "link". */
export type TopupType = "uid" | "idpass";

export type Game = {
  id: string;
  name: string;
  /** Short text on the game tile (e.g. an abbreviation). */
  badge: string;
  color: string;
  playerIdLabelTh: string;
  playerIdLabelEn: string;
  needsServer: boolean;
  /** Boxes on the UID form. Empty = the single legacy player-ID box (+ server when needsServer). */
  fields: GameField[];
  /** Cover art URL for the game tile; empty = show the text badge. */
  image: string;
  /** Official top-up site. When set, customers send a Razer Gold link instead of a player ID. */
  topupUrl: string;
  /** Picture that shows how to make the Razer Gold link. */
  guideImage: string;
  /** 1200x630 picture shown when the game page link is shared; empty = the shop's card. */
  shareImage: string;
  /** Heading the game sits under on the home page (FPS, MOBA...); empty = "other". */
  category: string;
  /** "uid" = customer types UID (+ server), "idpass" = game login + password (form not built yet). */
  topupType: TopupType;
  active: boolean;
  /** "ปิดปรับปรุง" (owner 2026-12-13): still shown, packs visible, nothing can be bought. */
  paused: boolean;
  sort: number;
  packages: Package[];
};

/** Public shop settings, editable in /admin → ตั้งค่าร้าน. */
export type ShopSettings = {
  nameTh: string;
  nameEn: string;
  taglineTh: string;
  taglineEn: string;
  contactUrl: string;
  /** Facebook page, shown as the "f" icon in the header (owner 2026-12-08). */
  facebookUrl: string;
  noticeTh: string;
  /** Red strip under the home hero (static text, owner 2026-12-07). */
  promoTh: string;
  promoEn: string;
  /** Open hours, Bangkok time (owner 2026-12-08). hoursOn "on" = no paying outside them. See shop-hours.ts. */
  hoursOn: string;
  openTime: string;
  closeTime: string;
  /** Maintenance mode (owner 2026-12-08): "on" = customers only see the "กำลังปรับปรุง" page; admins still get in. */
  maintenance: string;
  maintenanceTh: string;
  maintenanceEn: string;
};

/** Admin-only settings. */
export type PaymentSettings = {
  promptPayId: string;
  promptPayName: string;
};

/** Admin only: where new-order alerts go. */
export type AlertSettings = {
  /** Discord channel webhook URL; empty = DISCORD_WEBHOOK_URL in Vercel, or no alerts. */
  discordWebhook: string;
};

/** Admin-only: how package costs are computed (like the sheet's rate cells). */
export type CostSettings = {
  /** Baht per 1 USD you actually pay. 0 = unknown. */
  usdRate: number;
  /** Hidden cost / fee per pack in baht. */
  feePerPack: number;
};

export type ShopData = {
  settings: ShopSettings;
  games: Game[];
  /** True when the server has GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET. */
  googleSignIn?: boolean;
  /** True when the server can send "forgot password" emails (SMTP_USER + SMTP_PASS). */
  passwordReset?: boolean;
};

export const DEFAULT_SETTINGS: ShopSettings = {
  nameTh: "RTS SPACE TOPUP",
  nameEn: "RTS SPACE TOPUP",
  taglineTh: "เติมเกมไว ราคาถูก *สั่งเหมือนส่งยาน ขึ้นวงโคจร*",
  taglineEn: "Fast, cheap game top-ups *like launching into orbit*",
  contactUrl: "",
  facebookUrl: "",
  noticeTh: "",
  promoTh: "ราคาถูกกว่า 8 - 10% • ไม่ต้องสมัครสมาชิก • ส่วนใหญ่ใช้แค่ UID หรือ Razer link • แอดมินเติมให้ภายใน 15 นาที",
  promoEn: "8–10% cheaper • No sign-up needed • Most games need only a UID or Razer link • Topped up within 15 minutes",
  hoursOn: "on",
  openTime: "02:00",
  closeTime: "23:00",
  maintenance: "off",
  maintenanceTh: "ร้านกำลังปรับปรุงระบบ จะกลับมาให้บริการเร็วๆ นี้",
  maintenanceEn: "We're making some improvements and will be back soon.",
};
