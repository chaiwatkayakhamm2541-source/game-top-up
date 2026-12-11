// Admin sales dashboard (owner 2026-12-11): pure numbers, no database.
// Only completed (`done`), non-test orders count as sales, like สรุปยอดขาย.
// Days and hours are in Bangkok time (UTC+7, no DST).

export type DashRange = "today" | "7d" | "30d" | "month";
export const DASH_RANGES: { id: DashRange; th: string; en: string }[] = [
  { id: "today", th: "วันนี้", en: "Today" },
  { id: "7d", th: "7 วัน", en: "7 days" },
  { id: "30d", th: "30 วัน", en: "30 days" },
  { id: "month", th: "เดือนนี้", en: "This month" },
];
export function dashRangeOf(value: unknown): DashRange {
  return DASH_RANGES.some((r) => r.id === value) ? (value as DashRange) : "today";
}

/** One line of a sale: a single-pack order is one line, a cart order one line per pack. */
export type DashLine = { gameId: string; gameName: string; packageId: string; packageLabel: string; qty: number; sales: number; cost: number | null };
export type DashOrder = {
  createdAt: string;
  price: number;
  /** null when the cost is unknown (left out of profit). */
  cost: number | null;
  /** Who bought: user id for web orders, contact for LINE/Discord; null = unknown. */
  customer: string | null;
  lines: DashLine[];
};
export type DashCoins = { createdAt: string; delta: number; ref: string };

export type DashTotals = { orders: number; sales: number; cost: number; profit: number; missingCost: number };
export type DashBucket = { key: string; label: string; sales: number; profit: number; orders: number };
export type DashRank = { id: string; name: string; sub: string; qty: number; sales: number; profit: number };

export type Dashboard = {
  range: DashRange;
  /** Readable span, e.g. "11 ธ.ค." or "4 - 11 ธ.ค." */
  spanTh: string;
  totals: DashTotals;
  previous: DashTotals;
  avgOrder: number;
  customers: { total: number; new: number; returning: number };
  /** Per hour for "today", else per day. */
  buckets: DashBucket[];
  topGames: DashRank[];
  topPacks: DashRank[];
  coins: { toppedUp: number; spent: number; refunded: number; outstanding: number };
};

const HOUR = 3600e3;
const DAY = 24 * HOUR;
const BKK = 7 * HOUR;
const MONTHS_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Start of the Bangkok day holding `t`, as a UTC timestamp. */
function dayStart(t: number) {
  return Math.floor((t + BKK) / DAY) * DAY - BKK;
}
function bkk(t: number) {
  return new Date(t + BKK);
}
function dayLabel(t: number) {
  const d = bkk(t);
  return `${d.getUTCDate()} ${MONTHS_TH[d.getUTCMonth()]}`;
}

/** [start, end) of the chosen range and of the one before it to compare with. */
export function dashWindow(range: DashRange, now: Date) {
  const today = dayStart(now.getTime());
  const end = today + DAY;
  if (range === "today") return { start: today, end, prevStart: today - DAY, prevEnd: today };
  if (range === "7d" || range === "30d") {
    const days = range === "7d" ? 7 : 30;
    const start = end - days * DAY;
    return { start, end, prevStart: start - days * DAY, prevEnd: start };
  }
  // Month to date, compared with the same days of last month.
  const d = bkk(today);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - BKK;
  const prevStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1) - BKK;
  const prevEnd = Math.min(prevStart + (end - start), start);
  return { start, end, prevStart, prevEnd };
}

function addUp(list: DashOrder[]): DashTotals {
  const t: DashTotals = { orders: 0, sales: 0, cost: 0, profit: 0, missingCost: 0 };
  for (const o of list) {
    t.orders += 1;
    t.sales += o.price;
    if (o.cost == null) t.missingCost += 1;
    else {
      t.cost += o.cost;
      t.profit += o.price - o.cost;
    }
  }
  t.sales = round(t.sales);
  t.cost = round(t.cost);
  t.profit = round(t.profit);
  return t;
}
const round = (n: number) => Math.round(n * 100) / 100;

/** % change from `before` to `now`; null when there is nothing to compare with. */
export function change(now: number, before: number): number | null {
  if (!before) return null;
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
}

function rank(entries: Map<string, DashRank>, limit: number) {
  return [...entries.values()]
    .map((r) => ({ ...r, sales: round(r.sales), profit: round(r.profit) }))
    .sort((a, b) => b.sales - a.sales || b.qty - a.qty)
    .slice(0, limit);
}

export function buildDashboard(orders: DashOrder[], coins: DashCoins[], range: DashRange, now: Date): Dashboard {
  const w = dashWindow(range, now);
  const at = (o: { createdAt: string }) => new Date(o.createdAt).getTime();
  const inRange = orders.filter((o) => at(o) >= w.start && at(o) < w.end);
  const before = orders.filter((o) => at(o) >= w.prevStart && at(o) < w.prevEnd);
  const totals = addUp(inRange);

  // New customer = their first ever completed order falls in this range.
  const first = new Map<string, number>();
  for (const o of orders) {
    if (!o.customer) continue;
    const t = at(o);
    if (!first.has(o.customer) || t < first.get(o.customer)!) first.set(o.customer, t);
  }
  const buyers = new Set(inRange.map((o) => o.customer).filter((c): c is string => Boolean(c)));
  let fresh = 0;
  for (const c of buyers) if ((first.get(c) ?? 0) >= w.start) fresh += 1;

  // Chart buckets.
  const buckets: DashBucket[] = [];
  if (range === "today") {
    for (let h = 0; h < 24; h++) buckets.push({ key: String(h), label: `${String(h).padStart(2, "0")}:00`, sales: 0, profit: 0, orders: 0 });
  } else {
    for (let t = w.start; t < w.end; t += DAY) buckets.push({ key: String(t), label: dayLabel(t), sales: 0, profit: 0, orders: 0 });
  }
  for (const o of inRange) {
    const i = range === "today" ? Math.floor((at(o) - w.start) / HOUR) : Math.floor((at(o) - w.start) / DAY);
    const b = buckets[i];
    if (!b) continue;
    b.orders += 1;
    b.sales = round(b.sales + o.price);
    if (o.cost != null) b.profit = round(b.profit + o.price - o.cost);
  }

  const games = new Map<string, DashRank>();
  const packs = new Map<string, DashRank>();
  for (const o of inRange) {
    for (const line of o.lines) {
      const profit = line.cost == null ? 0 : line.sales - line.cost;
      const g = games.get(line.gameId) ?? { id: line.gameId, name: line.gameName || line.gameId, sub: "", qty: 0, sales: 0, profit: 0 };
      g.qty += line.qty;
      g.sales += line.sales;
      g.profit += profit;
      games.set(line.gameId, g);
      const key = `${line.gameId}/${line.packageId}`;
      const p = packs.get(key) ?? { id: key, name: line.packageLabel, sub: line.gameName || line.gameId, qty: 0, sales: 0, profit: 0 };
      p.qty += line.qty;
      p.sales += line.sales;
      p.profit += profit;
      packs.set(key, p);
    }
  }

  const c = { toppedUp: 0, spent: 0, refunded: 0, outstanding: 0 };
  for (const m of coins) {
    c.outstanding += m.delta;
    const t = at(m);
    if (t < w.start || t >= w.end) continue;
    if (m.ref.startsWith("topup:")) c.toppedUp += m.delta;
    else if (m.ref.startsWith("order:")) c.spent += -m.delta;
    else if (m.ref.startsWith("refund:")) c.refunded += m.delta;
  }

  const lastDay = w.end - DAY;
  const spanTh = w.start === lastDay ? dayLabel(w.start) : `${dayLabel(w.start)} - ${dayLabel(lastDay)}`;

  return {
    range,
    spanTh,
    totals,
    previous: addUp(before),
    avgOrder: totals.orders ? round(totals.sales / totals.orders) : 0,
    customers: { total: buyers.size, new: fresh, returning: buyers.size - fresh },
    buckets,
    topGames: rank(games, 6),
    topPacks: rank(packs, 5),
    coins: { toppedUp: round(c.toppedUp), spent: round(c.spent), refunded: round(c.refunded), outstanding: round(c.outstanding) },
  };
}
