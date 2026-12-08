import { useCallback, useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useLang } from "@/lib/i18n";
import { useShop } from "@/lib/shop/use-shop";
import { chatOpenFromResize, OPEN_CHAT_EVENT, ZAAPI_FRAME_ID, ZAAPI_ORIGIN, type ChatConfig } from "@/lib/shop/chat-widget";

/** Add Zaapi's script exactly like its install snippet (script tag with `zcw-id`). Once per page. */
function loadZaapi(chat: ChatConfig) {
  if (document.querySelector("script[zcw-id]")) return;
  const g = document.createElement("script");
  g.src = chat.scriptUrl;
  g.setAttribute("zcw-id", chat.widgetId);
  g.async = true;
  const s = document.getElementsByTagName("script")[0];
  if (s?.parentNode) s.parentNode.insertBefore(g, s);
  else document.head.appendChild(g);
}

function sendToZaapi(message: { type: string; payload?: unknown }) {
  const frame = document.getElementById(ZAAPI_FRAME_ID) as HTMLIFrameElement | null;
  if (!frame?.contentWindow) return false;
  frame.contentWindow.postMessage(message, ZAAPI_ORIGIN);
  return true;
}

/**
 * "ติดต่อแอดมิน" bottom right with the mascot on top (owner 2026-12-08).
 * With Zaapi connected (chat-widget.ts) this is the ONE chat button: Zaapi's own
 * frame (and its bubble) stays hidden (`html.zcw-open` in styles.css) until the
 * button opens the chat, and hides again when the chat window closes, so there
 * are never two chat buttons. Without Zaapi it says "เร็วๆ นี้" and points to
 * Facebook. Not shown in /admin or on the maintenance screen (the frame stays
 * hidden there too, because nothing adds `zcw-open`).
 */
export function ContactWidget() {
  const { tx } = useLang();
  const { chat, settings } = useShop();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // Zaapi didn't open in time (blocked, slow or switched off in Zaapi): show our button again + a fallback.
  const [failed, setFailed] = useState(false);
  const ready = useRef(false);
  const pending = useRef(false);
  const sawOpen = useRef(false);
  const hidden = path.startsWith("/admin");

  // Load Zaapi when the browser is idle, so the first paint isn't slowed.
  useEffect(() => {
    if (!chat || hidden) return;
    if (new URLSearchParams(window.location.search).get("zcwopen") === "1") {
      loadZaapi(chat);
      return;
    }
    const w = window as typeof window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => loadZaapi(chat), { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => loadZaapi(chat), 2500);
    return () => window.clearTimeout(id);
  }, [chat, hidden]);

  // Messages from Zaapi's frame: "loaded" (send a waiting open) and resizes (open / closed).
  useEffect(() => {
    if (!chat) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== ZAAPI_ORIGIN) return;
      const type = (e.data as { type?: unknown } | null)?.type;
      if (type === "zcw:loaded" || !ready.current) {
        ready.current = true;
        if (pending.current && sendToZaapi({ type: "zcw:open-chat" })) pending.current = false;
      }
      const isOpen = chatOpenFromResize(e.data);
      if (isOpen === true) {
        // Also when Zaapi opens itself (link with ?zcwopen=1): show its window.
        sawOpen.current = true;
        setFailed(false);
        setChatOpen(true);
      }
      // Back to the bubble after the window was open = the customer closed the chat.
      if (isOpen === false && sawOpen.current) {
        sawOpen.current = false;
        setChatOpen(false);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [chat]);

  // Show Zaapi's frame only while the customer has the chat open.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("zcw-open", chatOpen && !hidden);
    return () => root.classList.remove("zcw-open");
  }, [chatOpen, hidden]);

  const openChat = useCallback(() => {
    if (!chat) return;
    loadZaapi(chat);
    sawOpen.current = false;
    setFailed(false);
    setOpen(false);
    setChatOpen(true);
    if (!(ready.current && sendToZaapi({ type: "zcw:open-chat" }))) pending.current = true;
  }, [chat]);

  // Never leave the corner empty: if the chat window hasn't opened 8 s after the tap, bring our button back.
  useEffect(() => {
    if (!chatOpen) return;
    const id = window.setTimeout(() => {
      if (sawOpen.current) return;
      pending.current = false;
      setChatOpen(false);
      setFailed(true);
      setOpen(true);
    }, 8000);
    return () => window.clearTimeout(id);
  }, [chatOpen]);

  // Other "ติดต่อแอดมิน" buttons (ContactAdmin) open the same chat.
  useEffect(() => {
    if (!chat) return;
    window.addEventListener(OPEN_CHAT_EVENT, openChat);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, openChat);
  }, [chat, openChat]);

  if (hidden) return null;
  // Messenger chosen in /admin: the button goes straight to the page's Messenger chat (no Zaapi; store.ts sends chat = null).
  if (settings.messengerUrl) {
    return (
      <div className="contact-dock">
        <img
          className="contact-mascot"
          src="/brand/mascot-thumbs-v2-260.webp"
          alt=""
          width={260}
          height={254}
          loading="lazy"
          decoding="async"
        />
        <a
          className="contact-btn is-live"
          href={settings.messengerUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={tx("แชทกับแอดมินทาง Messenger", "Chat with us on Messenger")}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2.5C6.6 2.5 2.5 6.5 2.5 11.6c0 2.7 1.1 5 3 6.6v3.3l3-1.7c1.1.3 2.2.5 3.5.5 5.4 0 9.5-4 9.5-9.1S17.4 2.5 12 2.5Zm1 12.2-2.4-2.6-4.7 2.6 5.2-5.5 2.5 2.6 4.6-2.6-5.2 5.5Z"
            />
          </svg>
          <span>{tx("แชทกับแอดมิน", "Chat with us")}</span>
          <i className="contact-live" aria-hidden="true" />
        </a>
      </div>
    );
  }
  // While the Zaapi window is open it covers this corner; our button comes back when it closes.
  if (chat && chatOpen) return null;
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
      {open && (!chat || failed) ? (
        <div className="contact-pop" role="dialog" aria-label={tx("ติดต่อแอดมิน", "Contact us")}>
          <b>{tx("แชทสดกับแอดมิน", "Live chat")}</b>
          <p>
            {chat
              ? tx(
                  "เปิดหน้าต่างแชทไม่สำเร็จ ลองกดปุ่มแชทอีกครั้ง หรือรีเฟรชหน้าเว็บ",
                  "The chat didn't open. Tap the chat button again or reload the page.",
                )
              : tx("ระบบแชทกำลังเชื่อมต่อ เปิดใช้เร็วๆ นี้", "Live chat is being connected. Coming soon.")}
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
        className={chat ? "contact-btn is-live" : "contact-btn"}
        onClick={chat ? openChat : () => setOpen(!open)}
        aria-expanded={chat ? undefined : open}
        aria-label={chat ? tx("แชทกับแอดมิน", "Chat with us") : undefined}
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
        <span>{chat ? tx("แชทกับแอดมิน", "Chat with us") : tx("ติดต่อแอดมิน", "Contact us")}</span>
        {chat ? <i className="contact-live" aria-hidden="true" /> : <small>{tx("เร็วๆ นี้", "Soon")}</small>}
      </button>
    </div>
  );
}
