import { useEffect, useState } from "react";
import { useLang } from "@/lib/i18n";
import { DESKTOP_CLASS, VIEW_KEY, readDesktopView, viewportFor } from "@/lib/desktop-view";

/**
 * Sets every viewport tag: the router adds its own copy of the head tags after
 * hydration, and the last viewport tag is the one the phone uses.
 */
function setViewport(content: string) {
  for (const meta of document.querySelectorAll('meta[name="viewport"]')) {
    if (meta.getAttribute("content") !== content) meta.setAttribute("content", content);
  }
}

/** Whether this device is set to the desktop layout, and a switch for it. */
export function useDesktopView() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    setDesktop(readDesktopView(window.localStorage));
  }, []);
  const set = (next: boolean) => {
    try {
      if (next) window.localStorage.setItem(VIEW_KEY, "desktop");
      else window.localStorage.removeItem(VIEW_KEY);
    } catch {
      // Private mode without storage: still switch for this page.
    }
    document.documentElement.classList.toggle(DESKTOP_CLASS, next);
    setViewport(viewportFor(next));
    setDesktop(next);
    // A fresh load makes every phone browser zoom to the new width.
    window.location.reload();
  };
  return { desktop, set, toggle: () => set(!desktop) };
}

/**
 * Keeps the viewport on the chosen width if the head is re-rendered on
 * navigation, and shows a "back to phone view" pill while desktop is forced.
 */
export function DesktopViewDock() {
  const { tx } = useLang();
  const { desktop, set } = useDesktopView();
  useEffect(() => {
    if (!desktop) return;
    const want = viewportFor(true);
    const fix = () => {
      setViewport(want);
      document.documentElement.classList.add(DESKTOP_CLASS);
    };
    fix();
    const watch = new MutationObserver(fix);
    watch.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
    return () => watch.disconnect();
  }, [desktop]);
  if (!desktop) return null;
  return (
    <button type="button" className="view-back" onClick={() => set(false)}>
      <span aria-hidden="true">📱</span> {tx("กลับเป็นแบบมือถือ", "Phone view")}
    </button>
  );
}

/** Footer link, shown on touch screens only (CSS `.view-switch`). */
export function DesktopViewLink() {
  const { tx } = useLang();
  const { desktop, toggle } = useDesktopView();
  return (
    <button type="button" className="footer-link view-switch" onClick={toggle}>
      {desktop ? tx("📱 ดูแบบมือถือ", "📱 Phone view") : tx("🖥️ ดูแบบเดสก์ท็อป", "🖥️ Desktop view")}
    </button>
  );
}
