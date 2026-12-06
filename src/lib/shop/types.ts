export type OrderStatus = "pending" | "slip_ok" | "done" | "rejected";

export const ORDER_STATUSES: OrderStatus[] = ["pending", "slip_ok", "done", "rejected"];

export type Order = {
  id: string;
  gameId: string;
  packageId: string;
  packageLabel: string;
  playerId: string;
  serverId: string | null;
  price: number;
  status: OrderStatus;
  slipAmount: number | null;
  adminNote: string | null;
  createdAt: string;
  accountEmail: string | null;
  accountName: string | null;
};

export type OrderView = {
  order: Order;
  /** PromptPay QR as a data URL; null when paid or PROMPTPAY_ID is unset. */
  qr: string | null;
  payeeName: string | null;
};

export const STATUS_TEXT: Record<OrderStatus, { th: string; en: string }> = {
  pending: { th: "รอชำระเงิน", en: "Awaiting payment" },
  slip_ok: { th: "ได้รับสลิปแล้ว รอเติม", en: "Slip received, topping up" },
  done: { th: "เติมสำเร็จ", en: "Completed" },
  rejected: { th: "ถูกปฏิเสธ", en: "Rejected" },
};
