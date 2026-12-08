import { useEffect, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";
import {
  bangkokToday,
  daysInMonth,
  formatDateInput,
  parseDateInput,
  ymdKey,
  type Ymd,
} from "@/lib/date-input";

const MONTHS_TH = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];
const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const DAYS_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const DAYS_EN = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

/**
 * Date box with a calendar (owner 2026-12-08): type it ("1/11/2569", "1/11", "1")
 * and it is completed when you leave the box, or open the calendar and tick a
 * day, with month and year pickers.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: Ymd | null;
  onChange: (value: Ymd | null) => void;
  /** Days before this are greyed out (e.g. "to" before "from"). */
  min?: Ymd | null;
}) {
  const { tx, lang } = useLang();
  const [text, setText] = useState(value ? formatDateInput(value, lang) : "");
  const [open, setOpen] = useState(false);
  const today = bangkokToday();
  const [view, setView] = useState<{ y: number; m: number }>(() =>
    value ? { y: value.y, m: value.m } : { y: today.y, m: today.m },
  );
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(value ? formatDateInput(value, lang) : "");
    if (value) setView({ y: value.y, m: value.m });
  }, [value, lang]);

  // Close the calendar on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function commit() {
    if (!text.trim()) return onChange(null);
    const parsed = parseDateInput(text, today);
    if (parsed) {
      onChange(parsed);
      setText(formatDateInput(parsed, lang));
    } else setText(value ? formatDateInput(value, lang) : "");
  }

  function shift(months: number) {
    const index = view.y * 12 + (view.m - 1) + months;
    setView({ y: Math.floor(index / 12), m: (index % 12) + 1 });
  }

  const first = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay();
  const count = daysInMonth(view.y, view.m);
  const cells: (number | null)[] = [
    ...Array.from({ length: first }, () => null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ];
  const years = Array.from({ length: 6 }, (_, i) => today.y - 4 + i);
  const months = lang === "th" ? MONTHS_TH : MONTHS_EN;
  const id = `df-${label}`;

  return (
    <div className="date-field" ref={box}>
      <label htmlFor={id}>{label}</label>
      <div className="date-input">
        <input
          id={id}
          value={text}
          inputMode="numeric"
          placeholder={lang === "th" ? "วว/ดด/ปปปป" : "dd/mm/yyyy"}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
        <button
          type="button"
          className="date-open"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={tx("เปิดปฏิทิน", "Open calendar")}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <rect x="3.5" y="5" width="17" height="15" rx="2" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
        </button>
      </div>
      {open ? (
        <div className="cal" role="dialog" aria-label={tx("ปฏิทิน", "Calendar")}>
          <div className="cal-head">
            <button
              type="button"
              onClick={() => shift(-1)}
              aria-label={tx("เดือนก่อน", "Previous month")}
            >
              ‹
            </button>
            <select
              value={view.m}
              onChange={(e) => setView({ ...view, m: Number(e.target.value) })}
              aria-label={tx("เดือน", "Month")}
            >
              {months.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={view.y}
              onChange={(e) => setView({ ...view, y: Number(e.target.value) })}
              aria-label={tx("ปี", "Year")}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {lang === "th" ? y + 543 : y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => shift(1)}
              aria-label={tx("เดือนถัดไป", "Next month")}
            >
              ›
            </button>
          </div>
          <div className="cal-grid">
            {(lang === "th" ? DAYS_TH : DAYS_EN).map((d) => (
              <span key={d} className="cal-dow">
                {d}
              </span>
            ))}
            {cells.map((day, i) => {
              if (!day) return <span key={`e${i}`} />;
              const date = { y: view.y, m: view.m, d: day };
              const picked = value && ymdKey(value) === ymdKey(date);
              const isToday = ymdKey(today) === ymdKey(date);
              const blocked = min ? ymdKey(date) < ymdKey(min) : false;
              return (
                <button
                  key={day}
                  type="button"
                  disabled={blocked}
                  className={`cal-day${picked ? " is-picked" : ""}${isToday ? " is-today" : ""}`}
                  onClick={() => {
                    onChange(date);
                    setOpen(false);
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>
          <div className="cal-foot">
            <button
              type="button"
              className="auth-link"
              onClick={() => {
                onChange(today);
                setOpen(false);
              }}
            >
              {tx("วันนี้", "Today")}
            </button>
            {value ? (
              <button
                type="button"
                className="auth-link"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                {tx("ล้าง", "Clear")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
