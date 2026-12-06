export type OrderStatus = "pending" | "slip_ok" | "done" | "rejected";

export const ORDER_STATUSES: OrderStatus[] = ["pending", "slip_ok", "done", "rejected"];

export type Order = {
  id: string;
  gameId: string;
  gameName: string | null;
  packageId: string;
  packageLabel: string;
  playerId: string;
  serverId: string | null;
  price: number;
  status: OrderStatus;
  slipAmount: number | null;
  adminNote: string | null;
  bankCheckedBy: string | null;
  createdAt: string;
  accountEmail: string | null;
  accountName: string | null;
};

export type OrderView = {
  order: Order;
  /** PromptPay QR as a data URL; null when paid or no PromptPay account is set. */
  qr: string | null;
  payeeName: string | null;
};

export const STATUS_TEXT: Record<OrderStatus, { th: string; en: string }> = {
  pending: { th: "รอชำระเงิน", en: "Awaiting payment" },
  slip_ok: { th: "ได้รับสลิปแล้ว รอเติม", en: "Slip received, topping up" },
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
  active: boolean;
  sort: number;
};

export type Game = {
  id: string;
  name: string;
  /** Short text on the game tile (e.g. an abbreviation). */
  badge: string;
  color: string;
  playerIdLabelTh: string;
  playerIdLabelEn: string;
  needsServer: boolean;
  active: boolean;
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
  noticeTh: string;
};

/** Admin-only settings. */
export type PaymentSettings = {
  promptPayId: string;
  promptPayName: string;
};

export type ShopData = {
  settings: ShopSettings;
  games: Game[];
};

export const DEFAULT_SETTINGS: ShopSettings = {
  nameTh: "ท็อปอัพ ช็อป",
  nameEn: "TopUp Shop",
  taglineTh: "เติมเกมราคาถูก ได้ของไว ปลอดภัย",
  taglineEn: "Cheap, fast and safe game top-ups",
  contactUrl: "",
  noticeTh: "",
};
