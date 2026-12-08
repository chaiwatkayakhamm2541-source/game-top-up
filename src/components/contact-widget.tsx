import { useCallback, useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { LoginLink } from "@/components/login-link";
import { ShineBorder } from "@/components/magic/shine-border";
import { Composer, MessageList, mergeMessages, usePoll } from "@/components/chat/chat-bits";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { POLL, type ChatMessage } from "@/lib/chat/chat";
import { chatPoll, chatSend } from "@/lib/chat/chat-fns";
import { useLang } from "@/lib/i18n";
import { OPEN_CHAT_EVENT } from "@/lib/shop/chat-widget";
import { useShop } from "@/lib/shop/use-shop";
import { useShopHours } from "@/lib/shop/use-shop-hours";

/** Ready-made first lines a customer can tap (they fill the box, the customer still presses send). */
const STARTERS: [string, string][] = [
  ["สอบถามออเดอร์ของฉัน", "About my order"],
  ["เติมแล้วยังไม่เข้า", "My top-up hasn't arrived"],
  ["อยากเติมเกมที่ยังไม่มีในเว็บ", "A game that isn't listed"],
];

/**
 * "แชทกับแอดมิน" bottom right with the mascot (owner 2026-12-08): our own live
 * chat, replacing Zaapi. Opens a chat window in the page. Customers sign in to
 * chat (admins then see who it is, their UID and orders). Admins answer in
 * /admin → แชท or the admin chat app (/admin/chat) with phone alerts.
 * Hidden in /admin and on the maintenance screen (ShopShell isn't shown there).
 */
export function ContactWidget() {
  const { tx } = useLang();
  const { settings } = useShop();
  const { user, isPending } = useCurrentUserState();
  const hours = useShopHours(60000);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hidden = path.startsWith("/admin");
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [hasThread, setHasThread] = useState(false);
  const [unread, setUnread] = useState(0);
  const [hasOlder, setHasOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<{ body: string; image: string | null }[]>([]);
  const lastId = useRef(0);
  const signedIn = Boolean(user && !user.isDevFallback);

  useEffect(() => {
    lastId.current = messages[messages.length - 1]?.id ?? 0;
  }, [messages]);

  const poll = useCallback(
    async (isOpen: boolean) => {
      if (!signedIn) return;
      const r = await chatPoll({ data: { after: lastId.current, open: isOpen } });
      setHasThread(r.hasThread);
      setUnread(r.unread);
      if (lastId.current === 0) setHasOlder(r.messages.length >= 60);
      setMessages((list) => mergeMessages(list, r.messages));
      setLoaded(true);
    },
    [signedIn],
  );

  // First look (unread dot) once signed in; then fast while open, slow while a conversation exists.
  useEffect(() => {
    if (!signedIn || hidden) return;
    void poll(false).catch(() => {});
  }, [signedIn, hidden, poll]);
  usePoll(() => poll(open), open ? POLL.open : POLL.idle, signedIn && !hidden && (open || hasThread));

  const openChat = useCallback(() => {
    setOpen(true);
    setUnread(0);
  }, []);
  useEffect(() => {
    if (open && signedIn) void poll(true).catch(() => {});
  }, [open, signedIn, poll]);

  // Every other "ติดต่อแอดมิน" button (ContactAdmin) opens this chat.
  // A button may hand over text to start with (e.g. "สอบถามออเดอร์ ORD-…").
  useEffect(() => {
    const onOpen = (e: Event) => {
      const text = (e as CustomEvent<{ text?: string }>).detail?.text?.trim();
      openChat();
      if (text) setDraft((d) => (d.includes(text) ? d : d.trim() ? `${d.trim()} ${text}` : `${text} `));
    };
    window.addEventListener(OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen);
  }, [openChat]);

  // Esc closes the window.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const older = async () => {
    const first = messages[0]?.id;
    if (!first) return;
    const r = await chatPoll({ data: { before: first, open: true } });
    setHasOlder(r.messages.length >= 60);
    setMessages((list) => mergeMessages(list, r.messages));
  };

  const send = async (body: string, image: string | null) => {
    setNotice("");
    setPending((p) => [...p, { body, image }]);
    try {
      const r = await chatSend({ data: { body, image } });
      if (!r.ok) {
        setNotice(
          r.error === "busy"
            ? tx("ส่งถี่เกินไป รอสักครู่แล้วส่งใหม่", "Too many messages. Wait a moment.")
            : r.error === "maintenance"
              ? tx("ร้านปิดปรับปรุงอยู่", "The shop is under maintenance")
              : r.error === "image"
                ? tx("รูปใหญ่เกินไป", "Picture is too big")
                : "",
        );
        return false;
      }
      setHasThread(true);
      setMessages((list) => mergeMessages(list, [r.message]));
      return true;
    } finally {
      setPending((p) => p.slice(1));
    }
  };

  if (hidden) return null;
  const fb = settings.facebookUrl || settings.contactUrl;
  const online = !hours.enforced || hours.open;
  const mascot = <img src="/brand/mascot-thumbs-v2-260.webp" alt="" width={28} height={28} />;

  const intro = (
    <div className="chat-row is-them is-tail">
      <span className="chat-ava">{mascot}</span>
      <div className="chat-bubble">
        <p>
          {tx(
            "สวัสดีครับ 👋 แอดมิน RTS SPACE TOPUP ยินดีให้บริการ พิมพ์คำถามหรือเลขออเดอร์ทิ้งไว้ได้เลยครับ",
            "Hi 👋 This is RTS SPACE TOPUP. Type your question or order number and we'll reply here.",
          )}
        </p>
      </div>
    </div>
  );

  return (
    <div className={open ? "contact-dock is-open" : "contact-dock"}>
      {open ? (
        <section className="chat-panel" role="dialog" aria-label={tx("แชทกับแอดมิน", "Chat with us")}>
          <ShineBorder width={1} duration={12} color={["#9fd8ff", "#ffffff", "#dc2638"]} />
          <header className="chat-head">
            <span className="chat-head-ava">
              <img src="/brand/mascot-thumbs-v2-260.webp" alt="" width={40} height={40} />
              <i className={online ? "is-on" : ""} aria-hidden="true" />
            </span>
            <div>
              <b>{tx("แอดมิน RTS SPACE", "RTS SPACE admin")}</b>
              <small>
                {online
                  ? tx("ออนไลน์ · ปกติตอบภายในไม่กี่นาที", "Online · usually replies in minutes")
                  : tx("ร้านปิดอยู่ ทิ้งข้อความไว้ แอดมินจะตอบเมื่อเปิด", "Closed now. Leave a message, we'll reply when we open")}
              </small>
            </div>
            <button type="button" className="chat-close" onClick={() => setOpen(false)} aria-label={tx("ปิดแชท", "Close chat")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>
          {signedIn ? (
            <>
              <MessageList messages={messages} mine="customer" otherAvatar={mascot} intro={intro} hasOlder={hasOlder} onOlder={() => void older()} pending={pending} />
              {notice ? <p className="chat-notice" role="status">{notice}</p> : null}
              <Composer
                onSend={send}
                draft={draft}
                setDraft={setDraft}
                disabled={!loaded}
                placeholder={tx("พิมพ์ข้อความ…", "Type a message…")}
                extra={
                  loaded && messages.length === 0 && !draft ? (
                    <div className="chat-starters">
                      {STARTERS.map(([th, en]) => (
                        <button key={th} type="button" onClick={() => setDraft(tx(th, en))}>
                          {tx(th, en)}
                        </button>
                      ))}
                    </div>
                  ) : null
                }
              />
            </>
          ) : (
            <div className="chat-guest">
              <div className="chat-msgs">{intro}</div>
              <div className="chat-guest-cta">
                <p>{tx("เข้าสู่ระบบก่อนเพื่อแชท แอดมินจะเห็นออเดอร์ของคุณและตอบได้เร็วขึ้น", "Sign in to chat, so we can see your orders and help faster.")}</p>
                {isPending ? null : (
                  <LoginLink className="btn btn-primary">{tx("เข้าสู่ระบบเพื่อแชท", "Sign in to chat")}</LoginLink>
                )}
                {fb ? (
                  <a className="chat-fb" href={fb} target="_blank" rel="noopener noreferrer">
                    {tx("หรือทักเพจ Facebook", "or message our Facebook page")}
                  </a>
                ) : null}
              </div>
            </div>
          )}
        </section>
      ) : (
        <img
          className="contact-mascot"
          src="/brand/mascot-thumbs-v2-260.webp"
          alt=""
          width={260}
          height={254}
          loading="lazy"
          decoding="async"
        />
      )}
      <button
        type="button"
        className={`contact-btn is-live ${open ? "is-active" : ""}`}
        onClick={() => (open ? setOpen(false) : openChat())}
        aria-expanded={open}
        aria-label={tx("แชทกับแอดมิน", "Chat with us")}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4z" />
          <path d="M8 9.5h8M8 12.5h5" />
        </svg>
        <span>{open ? tx("ปิดแชท", "Close chat") : tx("แชทกับแอดมิน", "Chat with us")}</span>
        {unread > 0 && !open ? (
          <b className="contact-unread" aria-label={tx(`${unread} ข้อความใหม่`, `${unread} new`)}>
            {unread > 9 ? "9+" : unread}
          </b>
        ) : (
          <i className={online ? "contact-live" : "contact-live is-off"} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
