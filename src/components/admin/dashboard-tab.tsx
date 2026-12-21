import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { change, DASH_RANGES, type DashRange } from "@/lib/shop/dashboard";
import { adminDashboard } from "@/lib/shop/orders";
import { adminPayHealth } from "@/lib/shop/store";

type Data = Awaited<ReturnType<typeof adminDashboard>>;

const baht = (n: number) => `฿${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const baht2 = (n: number) =>
  `฿${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Admin dashboard: today / month at a glance. Only completed, non-test orders count. */
export function DashboardTab() {
  const { tx } = useLang();
  const [range, setRange] = useState<DashRange>("today");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setError(false);
    adminDashboard({ data: { range } })
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [range]);

  const loading = !data || data.range !== range;
  const t = data?.totals;
  const prev = data?.previous;
  const vs =
    range === "today"
      ? tx("เมื่อวาน", "yesterday")
      : range === "month"
        ? tx("เดือนก่อน (ช่วงเดียวกัน)", "last month, same days")
        : tx("ช่วงก่อนหน้า", "previous period");

  return (
    <div className="dash">
      <PayHealthCard />
      <div className="dash-bar">
        <div className="dash-ranges" role="group" aria-label={tx("ช่วงเวลา", "Period")}>
          {DASH_RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`chip ${range === r.id ? "is-selected" : ""}`}
              aria-pressed={range === r.id}
              onClick={() => setRange(r.id)}
            >
              {tx(r.th, r.en)}
            </button>
          ))}
        </div>
        {data ? <span className="muted">{data.spanTh}</span> : null}
      </div>

      {error ? (
        <p className="card">{tx("โหลดไม่สำเร็จ ลองกดใหม่อีกครั้ง", "Could not load")}</p>
      ) : null}
      {loading && !error ? <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p> : null}

      {data && t && prev && !loading ? (
        <>
          <div className="dash-kpis">
            <Kpi
              label={tx("ยอดขาย", "Sales")}
              value={baht2(t.sales)}
              delta={change(t.sales, prev.sales)}
              vs={vs}
            />
            <Kpi
              label={tx("กำไร", "Profit")}
              value={baht2(t.profit)}
              delta={change(t.profit, prev.profit)}
              vs={vs}
              tone={t.profit >= 0 ? "pos" : "neg"}
              note={t.sales ? `${((t.profit / t.sales) * 100).toFixed(1)}%` : undefined}
            />
            <Kpi
              label={tx("ออเดอร์สำเร็จ", "Orders done")}
              value={String(t.orders)}
              delta={change(t.orders, prev.orders)}
              vs={vs}
            />
            <Kpi label={tx("เฉลี่ยต่อออเดอร์", "Avg. order")} value={baht2(data.avgOrder)} />
          </div>
          {t.missingCost ? (
            <p className="hint">
              {tx(
                `มี ${t.missingCost} ออเดอร์ที่ยังไม่มีต้นทุน จึงไม่นับในกำไร`,
                `${t.missingCost} orders have no cost yet, so they're left out of profit.`,
              )}
            </p>
          ) : null}

          <section className="card dash-card">
            <h2 className="dash-title">
              {range === "today"
                ? tx("ยอดขายรายชั่วโมง", "Sales by hour")
                : tx("ยอดขายรายวัน", "Sales by day")}
            </h2>
            <BarChart buckets={data.buckets} tx={tx} />
          </section>

          <div className="dash-two">
            <section className="card dash-card">
              <h2 className="dash-title">{tx("เกมขายดี", "Best-selling games")}</h2>
              <Ranks rows={data.topGames} tx={tx} />
            </section>
            <section className="card dash-card">
              <h2 className="dash-title">{tx("แพ็กขายดี", "Best-selling packs")}</h2>
              <Ranks rows={data.topPacks} tx={tx} />
            </section>
          </div>

          <div className="dash-two">
            <section className="card dash-card">
              <h2 className="dash-title">{tx("ลูกค้า", "Customers")}</h2>
              <p className="dash-big">{data.customers.total}</p>
              <p className="muted">{tx("คนที่ซื้อสำเร็จในช่วงนี้", "buyers in this period")}</p>
              <Split
                parts={[
                  { label: tx("ลูกค้าใหม่", "New"), value: data.customers.new, cls: "is-a" },
                  {
                    label: tx("ลูกค้าเก่า", "Returning"),
                    value: data.customers.returning,
                    cls: "is-b",
                  },
                ]}
              />
              <p className="hint">
                {tx(
                  "ลูกค้าใหม่ = ซื้อสำเร็จครั้งแรกในช่วงนี้",
                  "New = first completed purchase falls in this period",
                )}
              </p>
            </section>
            <section className="card dash-card">
              <h2 className="dash-title">R coin</h2>
              <dl className="dash-coins">
                <div>
                  <dt>{tx("เติมเข้า", "Topped up")}</dt>
                  <dd>{baht(data.coins.toppedUp)}</dd>
                </div>
                <div>
                  <dt>{tx("ลูกค้าใช้จ่าย", "Spent on orders")}</dt>
                  <dd>{baht(data.coins.spent)}</dd>
                </div>
                <div>
                  <dt>{tx("คืนเหรียญ", "Refunded")}</dt>
                  <dd>{baht(data.coins.refunded)}</dd>
                </div>
                <div>
                  <dt>
                    {tx("ยอดเหรียญค้างในระบบ (ทั้งหมด)", "Coins held by customers (all time)")}
                  </dt>
                  <dd>{baht(data.coins.outstanding)}</dd>
                </div>
              </dl>
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Kpi({
  label,
  value,
  delta,
  vs,
  tone,
  note,
}: {
  label: string;
  value: string;
  delta?: number | null;
  vs?: string;
  tone?: "pos" | "neg";
  note?: string;
}) {
  const { tx } = useLang();
  return (
    <div className="card dash-kpi">
      <span className="muted">{label}</span>
      <strong className={tone === "neg" ? "profit-neg" : tone === "pos" ? "profit-pos" : undefined}>
        {value}
      </strong>
      {note ? (
        <span className="muted">
          {tx("มาร์จิน", "margin")} {note}
        </span>
      ) : null}
      {delta !== undefined ? (
        delta === null ? (
          <span className="muted">{tx("ยังไม่มีข้อมูลเทียบ", "nothing to compare")}</span>
        ) : (
          <span className={delta >= 0 ? "profit-pos" : "profit-neg"}>
            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}%{" "}
            <span className="muted">
              {tx("เทียบ", "vs")} {vs}
            </span>
          </span>
        )
      ) : null}
    </div>
  );
}

function BarChart({
  buckets,
  tx,
}: {
  buckets: Data["buckets"];
  tx: (th: string, en: string) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...buckets.map((b) => b.sales));
  const total = buckets.reduce((s, b) => s + b.sales, 0);
  if (!total)
    return (
      <p className="muted dash-empty">{tx("ยังไม่มียอดขายในช่วงนี้", "No sales in this period")}</p>
    );
  const every = buckets.length > 14 ? Math.ceil(buckets.length / 7) : buckets.length > 7 ? 2 : 1;
  const tip = hover == null ? null : buckets[hover];
  return (
    <div className="dash-chart" role="img" aria-label={tx("กราฟแท่งยอดขาย", "Sales bar chart")}>
      <div className="dash-tip" aria-live="polite">
        {tip ? (
          <>
            <b>{tip.label}</b> · {baht2(tip.sales)} · {tip.orders} {tx("ออเดอร์", "orders")}
            {tip.orders ? (
              <span className="profit-pos">
                {" "}
                · {tx("กำไร", "profit")} {baht2(tip.profit)}
              </span>
            ) : null}
          </>
        ) : (
          <span className="muted">
            {tx("แตะแท่งกราฟเพื่อดูตัวเลข", "Tap a bar for the numbers")}
          </span>
        )}
      </div>
      <div className="dash-bars" onMouseLeave={() => setHover(null)}>
        {buckets.map((b, i) => (
          <button
            key={b.key}
            type="button"
            className={`dash-col ${hover === i ? "is-hover" : ""}`}
            aria-label={`${b.label} ${baht2(b.sales)}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onClick={() => setHover(i)}
          >
            <span
              className="dash-bar-fill"
              style={{ height: `${b.sales ? Math.max(3, (b.sales / max) * 100) : 0}%` }}
            />
          </button>
        ))}
      </div>
      <div className="dash-axis" aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={b.key}>{i % every === 0 ? b.label.replace(":00", "") : ""}</span>
        ))}
      </div>
    </div>
  );
}

function Ranks({ rows, tx }: { rows: Data["topGames"]; tx: (th: string, en: string) => string }) {
  if (!rows.length)
    return (
      <p className="muted dash-empty">{tx("ยังไม่มียอดขายในช่วงนี้", "No sales in this period")}</p>
    );
  const max = Math.max(1, ...rows.map((r) => r.sales));
  return (
    <ol className="dash-ranks">
      {rows.map((r, i) => (
        <li key={r.id}>
          <span className="dash-rank-no">{i + 1}</span>
          <div className="dash-rank-body">
            <div className="dash-rank-head">
              <span className="dash-rank-name">
                {r.name}
                {r.sub ? <small className="muted"> · {r.sub}</small> : null}
              </span>
              <b>{baht(r.sales)}</b>
            </div>
            <div className="dash-meter" aria-hidden="true">
              <span style={{ width: `${(r.sales / max) * 100}%` }} />
            </div>
            <small className="muted">
              {r.qty} {tx("แพ็ก", "packs")} · {tx("กำไร", "profit")} {baht(r.profit)}
            </small>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Split({ parts }: { parts: { label: string; value: number; cls: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return (
    <div className="dash-split">
      <div className="dash-split-bar" aria-hidden="true">
        {parts.map((p) =>
          p.value ? <span key={p.label} className={p.cls} style={{ flexGrow: p.value }} /> : null,
        )}
      </div>
      <ul>
        {parts.map((p) => (
          <li key={p.label}>
            <i className={p.cls} aria-hidden="true" /> {p.label} <b>{p.value}</b>
            {total ? (
              <span className="muted"> ({Math.round((p.value / total) * 100)}%)</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

type Health = Awaited<ReturnType<typeof adminPayHealth>>;

const when = (iso: string, lang: string) =>
  new Date(iso).toLocaleString(lang === "th" ? "th-TH" : "en-GB", {
    timeZone: "Asia/Bangkok",
    dateStyle: "short",
    timeStyle: "short",
  });

/**
 * "สถานะระบบจ่ายเงิน" (audit 2026-12-21): is PlernPay making QRs, and is any shown pack sold
 * at a loss or a thin margin. The hourly shop check posts the same problems to Discord.
 */
function PayHealthCard() {
  const { tx, lang } = useLang();
  const [h, setH] = useState<Health | null>(null);
  useEffect(() => {
    adminPayHealth()
      .then(setH)
      .catch(() => setH(null));
  }, []);
  if (!h) return null;
  const failing =
    h.plernPayOn && h.lastFail && (!h.lastOkAt || h.lastFail.at > h.lastOkAt) && h.failsDay > 0;
  const tone =
    !h.plernPayOn || failing || h.lossPacks.length ? "bad" : h.thinPacks.length ? "warn" : "ok";
  return (
    <section
      className={`card pay-health is-${tone}`}
      aria-label={tx("สถานะระบบจ่ายเงิน", "Payment status")}
    >
      <h2>{tx("สถานะระบบจ่ายเงิน", "Payment status")}</h2>
      <ul>
        <li className={!h.plernPayOn || failing ? "is-bad" : "is-ok"}>
          {!h.plernPayOn
            ? tx(
                "PlernPay ปิดอยู่ (ไม่มีคีย์) ลูกค้าจ่าย QR พร้อมเพย์ + แนบสลิป",
                "PlernPay is off: customers pay a PromptPay QR + slip",
              )
            : failing && h.lastFail
              ? `${tx("PlernPay ไม่ยอมสร้าง QR", "PlernPay refuses QRs")} (${when(h.lastFail.at, lang)}): ${h.lastFail.code ?? ""} ${h.lastFail.error ?? ""} ${h.lastFail.hint} · ${tx("24 ชม.", "24 h")} ${h.failsDay} ${tx("ครั้ง", "times")}`
              : `${tx("PlernPay ทำงานปกติ", "PlernPay OK")}${h.lastOkAt ? ` · ${tx("QR ล่าสุด", "last QR")} ${when(h.lastOkAt, lang)}` : ""}${h.liveQrs ? ` · ${tx("รอจ่าย", "waiting")} ${h.liveQrs}` : ""}`}
        </li>
        {h.lossPacks.map((m) => (
          <li key={`l${m.gameName}${m.label}`} className="is-bad">
            {tx("ขายขาดทุน", "Below cost")}: {m.gameName} {m.label} · {tx("ขาย", "price")} ฿
            {m.price} / {tx("ทุน", "cost")} ฿{m.cost}
          </li>
        ))}
        {h.thinPacks.length ? (
          <li className="is-warn">
            {tx(`กำไรต่ำกว่า 2% (เรตขึ้นนิดเดียวก็ขาดทุน)`, "Margin under 2%")}:{" "}
            {h.thinPacks.map((m) => `${m.gameName} ${m.label} ${m.marginPct}%`).join(" · ")}
          </li>
        ) : null}
        {!h.lossPacks.length && !h.thinPacks.length ? (
          <li className="is-ok">
            {tx("ทุกแพ็กที่แสดงขายได้กำไร", "Every shown pack sells above cost")}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
