import { useEffect, useRef, useState } from "react";
import { useLang } from "@/lib/i18n";

/**
 * A sticky row of chips, one per `<legend>` / `.card > h2` in the next sibling block, that
 * scrolls to that section (owner 2026-12-21: a long settings page becomes "one page").
 */
export function SectionJump() {
  const { tx } = useLang();
  const ref = useRef<HTMLElement>(null);
  const [items, setItems] = useState<{ label: string; el: Element }[]>([]);
  useEffect(() => {
    const scan = () => {
      const scope = ref.current?.parentElement;
      if (!scope) return;
      const found = [...scope.querySelectorAll(":scope > fieldset > legend, :scope > .card > h2, :scope > section.card > h2")]
        .map((el) => ({ label: (el.textContent ?? "").trim(), el: el.parentElement ?? el }))
        .filter((x) => x.label);
      setItems((old) => (old.length === found.length && old.every((o, i) => o.label === found[i].label) ? old : found));
    };
    scan();
    const timer = window.setTimeout(scan, 800);
    return () => window.clearTimeout(timer);
  });
  return (
    <nav ref={ref} className="section-jump" aria-label={tx("ไปที่หัวข้อ", "Jump to section")}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          className="chip"
          onClick={() => item.el.scrollIntoView({ behavior: "smooth", block: "start" })}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}
