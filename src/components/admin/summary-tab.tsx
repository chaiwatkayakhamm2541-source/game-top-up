import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { CHANNELS } from "@/lib/shop/order-number";
import { adminSalesSummary } from "@/lib/shop/orders";

type Summary = Awaited<ReturnType<typeof adminSalesSummary>>;
type Totals = Summary["ranges"][number]["totals"];

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rate = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const pct = (t: Totals) => (t.sales ? `${((t.profit / t.sales) * 100).toFixed(2)}%` : "0.00%");

/** Mirrors the sheet's "สรุปยอดขาย" tab. Only completed orders count. */
export function SummaryTab() {
  const { tx } = useLang();
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    adminSalesSummary()
      .then(setData)
      .catch(() => setError(true));
  }, []);
  if (error) return <p className="card">{tx("โหลดไม่สำเร็จ", "Could not load")}</p>;
  if (!data) return <p className="muted">{tx("กำลังโหลด…", "Loading…")}</p>;

  const month = data.ranges.find((r) => r.key === "month")?.totals;
  const missing = data.ranges.find((r) => r.key === "all")?.totals.missingCost ?? 0;

  return (
    <div className="summary">
      {month ? (
        <div className="kpis">
          <div className="card kpi">
            <span className="muted">{tx("ยอดขายเดือนนี้", "Sales this month")}</span>
            <strong>฿{money(month.sales)}</strong>
          </div>
          <div className="card kpi">
            <span className="muted">{tx("กำไรเดือนนี้", "Profit this month")}</span>
            <strong className={month.profit >= 0 ? "profit-pos" : "profit-neg"}>฿{money(month.profit)}</strong>
          </div>
          <div className="card kpi">
            <span className="muted">{tx("ออเดอร์เดือนนี้", "Orders this month")}</span>
            <strong>{month.orders}</strong>
          </div>
          <div className="card kpi">
            <span className="muted">{tx("กำไร %", "Margin")}</span>
            <strong>{pct(month)}</strong>
          </div>
        </div>
      ) : null}
      {missing ? (
        <p className="hint">
          {tx(
            `มี ${missing} ออเดอร์ที่ยังไม่มีต้นทุน จึงยังไม่นับในกำไร (ตั้งเรท USD ที่ ตั้งค่าร้าน)`,
            `${missing} orders have no cost yet, so they're left out of profit.`,
          )}
        </p>
      ) : null}

      <h2 className="section-title">{tx("ตามช่วงเวลา", "By period")}</h2>
      <TotalsTable
        rows={data.ranges.map((r) => ({ key: r.key, label: r.th, totals: r.totals }))}
        firstHeader={tx("ช่วง", "Period")}
      />

      <h2 className="section-title">{tx("แยกช่องทาง (เดือนนี้)", "By channel (this month)")}</h2>
      <TotalsTable
        rows={data.channels.map((c) => ({
          key: c.channel,
          label: `${c.channel} · ${CHANNELS.find((x) => x.id === c.channel)?.th ?? c.channel}`,
          totals: c.totals,
        }))}
        firstHeader={tx("ช่องทาง", "Channel")}
      />

      <h2 className="section-title">{tx("รายเดือน", "Monthly")}</h2>
      <TotalsTable
        rows={data.months.map((m) => ({
          key: m.period,
          label: `20${m.period.slice(0, 2)}-${m.period.slice(2)}`,
          totals: m.totals,
        }))}
        firstHeader={tx("เดือน", "Month")}
      />

      <h2 className="section-title">{tx("แยกตามเรทต้นทุน", "By cost rate")}</h2>
      <p className="hint">
        {tx(
          "เรทบาทต่อ 1 USD ที่ใช้คิดต้นทุนตอนลูกค้าสั่ง (แพ็กที่ตั้งต้นทุนตายตัวไม่นับ) ล่าสุดอยู่บนสุด",
          "Baht per USD used for the cost when each order was made (fixed-cost packs left out), newest first.",
        )}
      </p>
      <TotalsTable
        rows={data.rates.map((r) => ({
          key: String(r.rate),
          label: `฿${rate(r.rate)} / USD`,
          sub: dateRange(r.from, r.to),
          totals: r.totals,
        }))}
        firstHeader={tx("เรทต้นทุน", "Cost rate")}
        hideRate
      />

      <h2 className="section-title">{tx("แพ็กขายดี", "Best-selling packs")}</h2>
      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>{tx("แพ็กเกจ", "Package")}</th>
              <th>{tx("ขาย (แพ็ก)", "Sold")}</th>
              <th>{tx("ยอดขาย", "Sales")}</th>
              <th>{tx("กำไร", "Profit")}</th>
            </tr>
          </thead>
          <tbody>
            {data.topPackages.map((p) => (
              <tr key={`${p.gameName}-${p.label}`}>
                <td>
                  {p.label}
                  <br />
                  <small className="muted">{p.gameName}</small>
                </td>
                <td>{p.count}</td>
                <td>฿{money(p.sales)}</td>
                <td>฿{money(p.profit)}</td>
              </tr>
            ))}
            {!data.topPackages.length ? (
              <tr>
                <td colSpan={4} className="muted">
                  {tx("ยังไม่มียอดขาย", "No sales yet")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Bangkok" });
const dateRange = (from: string, to: string) => (day(from) === day(to) ? day(from) : `${day(from)} – ${day(to)}`);

/** Rate cell: one rate, or lowest–highest with the average under it. */
function RateCell({ totals }: { totals: Totals }) {
  const { tx } = useLang();
  if (totals.rateMin == null || totals.rateMax == null) return <span className="muted">-</span>;
  if (totals.rateMin === totals.rateMax) return <>{rate(totals.rateMin)}</>;
  return (
    <>
      {rate(totals.rateMin)}–{rate(totals.rateMax)}
      <br />
      <small className="muted">
        {tx("เฉลี่ย", "avg")} {(totals.rateAvg ?? totals.rateMin).toFixed(2)}
      </small>
    </>
  );
}

function TotalsTable({
  rows,
  firstHeader,
  hideRate = false,
}: {
  rows: { key: string; label: string; sub?: string; totals: Totals }[];
  firstHeader: string;
  hideRate?: boolean;
}) {
  const { tx } = useLang();
  const cols = hideRate ? 6 : 7;
  return (
    <div className="table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>{firstHeader}</th>
            <th>{tx("ออเดอร์", "Orders")}</th>
            <th>{tx("ยอดขาย (บาท)", "Sales")}</th>
            {hideRate ? null : <th>{tx("เรทต้นทุน (บาท/USD)", "Cost rate (฿/USD)")}</th>}
            <th>{tx("ต้นทุน (บาท)", "Cost")}</th>
            <th>{tx("กำไร (บาท)", "Profit")}</th>
            <th>{tx("กำไร %", "Margin")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                {row.label}
                {row.sub ? (
                  <>
                    <br />
                    <small className="muted">{row.sub}</small>
                  </>
                ) : null}
              </td>
              <td>{row.totals.orders}</td>
              <td>{money(row.totals.sales)}</td>
              {hideRate ? null : (
                <td>
                  <RateCell totals={row.totals} />
                </td>
              )}
              <td>{money(row.totals.cost)}</td>
              <td className={row.totals.profit >= 0 ? "profit-pos" : "profit-neg"}>{money(row.totals.profit)}</td>
              <td>{pct(row.totals)}</td>
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={cols} className="muted">
                {tx("ยังไม่มีข้อมูล", "No data yet")}
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
