import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";

/**
 * "ติดต่อแอดมิน" bottom right with the mascot on top (owner 2026-12-08).
 * Off until Zaapi is connected (ZAAPI_WIDGET_ID + ZAAPI_SCRIPT_URL in Vercel):
 * until then it says "เร็วๆ นี้" and points to the Facebook page. Once set,
 * Zaapi's script is loaded after the page is idle and its chat opens instead.
 */
export function ContactWidget() {
  const { tx } = useLang();
  const { chat, settings } = useShop();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!chat || loaded) return;
    const load = () => {
      if (document.querySelector("script[data-zaapi]")) return setLoaded(true);
      const w = window as typeof window & { zaapiSettings?: { widgetId: string } };
      w.zaapiSettings = { widgetId: chat.widgetId };
      const script = document.createElement("script");
      script.src = chat.scriptUrl;
      script.async = true;
      script.dataset.zaapi = "1";
      script.dataset.widgetId = chat.widgetId;
      document.body.appendChild(script);
      setLoaded(true);
    };
    // Don't slow the first paint: wait until the browser is idle.
    const idle = (window as typeof window & { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (idle) idle(load);
    else window.setTimeout(load, 2500);
  }, [chat, loaded]);

  if (path.startsWith("/admin")) return null;
  // Zaapi draws its own chat bubble here once connected.
  if (chat) return null;
  const fb = settings.facebookUrl || settings.contactUrl;

  return (
    <div className={open ? "contact-dock is-open" : "contact-dock"}>
      <img
        className="contact-mascot"
        src="/brand/mascot-thumbs-v2-260.webp"
        alt=""
        width={260}
        height={254}
        loading="lazy"
        decoding="async"
      />
      {open ? (
        <div className="contact-pop" role="dialog" aria-label={tx("ติดต่อแอดมิน", "Contact us")}>
          <b>{tx("แชทสดกับแอดมิน", "Live chat")}</b>
          <p>
            {tx(
              "ระบบแชทกำลังเชื่อมต่อ เปิดใช้เร็วๆ นี้",
              "Live chat is being connected. Coming soon.",
            )}
          </p>
          {fb ? (
            <a
              className="btn btn-primary btn-sm"
              href={fb}
              target="_blank"
              rel="noopener noreferrer"
            >
              {settings.facebookUrl
                ? tx("ทักเพจ Facebook แทน", "Message our Facebook page")
                : tx("ติดต่อทางลิงก์ร้าน", "Contact the shop")}
            </a>
          ) : null}
        </div>
      ) : null}
      <button
        type="button"
        className="contact-btn"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 5h16v11H9l-5 4z" />
          <path d="M8 9.5h8M8 12.5h5" />
        </svg>
        <span>{tx("ติดต่อแอดมิน", "Contact us")}</span>
        <small>{tx("เร็วๆ นี้", "Soon")}</small>
      </button>
    </div>
  );
}
