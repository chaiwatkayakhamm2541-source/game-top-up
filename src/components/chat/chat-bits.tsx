import { Link } from "@tanstack/react-router";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { chatTime, IMAGE_SIDE, linkParts, MAX_BODY, MAX_IMAGE, type ChatMessage, type ChatSender } from "@/lib/chat/chat";
import { useLang } from "@/lib/i18n";

/** Shrink a picture in the browser to a JPEG data URL that fits MAX_IMAGE. */
export async function shrinkChatImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of [0.82, 0.7, 0.58, 0.46]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length <= MAX_IMAGE) return url;
  }
  throw new Error("large");
}

/** Message text with https links clickable; everything else stays plain (escaped) text. */
function Body({ text, orderLinks }: { text: string; orderLinks?: boolean }) {
  return (
    <>
      {linkParts(text, orderLinks).map((part, i) =>
        part.order ? (
          <Link key={i} className="chat-order" to="/order/$orderId" params={{ orderId: part.order }} target="_blank">
            {part.text}
          </Link>
        ) : part.href ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow">
            {part.text}
          </a>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

function dayKey(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

/**
 * Bubbles, newest at the bottom. `mine` = which side is "me" (right, red);
 * the other side is on the left with a small avatar.
 */
export function MessageList({
  messages,
  mine,
  otherAvatar,
  intro,
  onOlder,
  hasOlder,
  pending,
}: {
  messages: ChatMessage[];
  mine: ChatSender;
  otherAvatar?: ReactNode;
  intro?: ReactNode;
  onOlder?: () => void;
  hasOlder?: boolean;
  pending?: { body: string; image: string | null }[];
}) {
  const { lang, tx } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [zoom, setZoom] = useState<string | null>(null);
  const lastId = messages[messages.length - 1]?.id ?? 0;
  const pendingCount = pending?.length ?? 0;

  // Stay at the bottom while the reader is there; don't yank them down while they read older messages.
  useLayoutEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lastId, pendingCount]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const now = new Date();
  let prevDay = "";
  return (
    <div className="chat-msgs" ref={box} onScroll={onScroll} aria-live="polite">
      {hasOlder && onOlder ? (
        <button type="button" className="chat-older" onClick={onOlder}>
          {tx("ดูข้อความก่อนหน้า", "Older messages")}
        </button>
      ) : null}
      {intro}
      {messages.map((m, i) => {
        const day = dayKey(m.createdAt);
        const divider = day !== prevDay;
        prevDay = day;
        const me = m.sender === mine;
        const next = messages[i + 1];
        const tail = !next || next.sender !== m.sender || dayKey(next.createdAt) !== day;
        return (
          <Fragment key={m.id}>
            {divider ? (
              <div className="chat-day">
                <span>
                  {new Date(m.createdAt).toLocaleDateString(lang === "th" ? "th-TH" : "en-GB", {
                    timeZone: "Asia/Bangkok",
                    day: "numeric",
                    month: "short",
                  })}
                </span>
              </div>
            ) : null}
            <div className={`chat-row ${me ? "is-me" : "is-them"} ${tail ? "is-tail" : ""}`}>
              {!me ? <span className="chat-ava">{tail ? otherAvatar : null}</span> : null}
              <div className="chat-bubble">
                {m.image ? (
                  <button type="button" className="chat-img" onClick={() => setZoom(m.image)}>
                    <img src={m.image} alt={tx("รูปที่ส่งมา", "Picture")} loading="lazy" />
                  </button>
                ) : null}
                {m.body ? (
                  <p>
                    <Body text={m.body} orderLinks={mine === "admin"} />
                  </p>
                ) : null}
                <time dateTime={m.createdAt}>
                  {m.authorName && mine === "admin" && me ? `${m.authorName} · ` : ""}
                  {chatTime(m.createdAt, now, lang === "en" ? "en" : "th")}
                </time>
              </div>
            </div>
          </Fragment>
        );
      })}
      {pending?.map((p, i) => (
        <div key={`p${i}`} className="chat-row is-me is-tail is-sending">
          <div className="chat-bubble">
            {p.image ? (
              <span className="chat-img">
                <img src={p.image} alt="" />
              </span>
            ) : null}
            {p.body ? <p>{p.body}</p> : null}
            <time>{tx("กำลังส่ง…", "Sending…")}</time>
          </div>
        </div>
      ))}
      {zoom ? (
        <button type="button" className="chat-zoom" onClick={() => setZoom(null)} aria-label={tx("ปิดรูป", "Close picture")}>
          <img src={zoom} alt="" />
        </button>
      ) : null}
    </div>
  );
}

/** Text box + picture + send. Enter sends, Shift+Enter = new line (phones: the send button). */
export function Composer({
  onSend,
  disabled,
  placeholder,
  draft,
  setDraft,
  extra,
}: {
  onSend: (body: string, image: string | null) => Promise<boolean>;
  disabled?: boolean;
  placeholder: string;
  draft: string;
  setDraft: (v: string) => void;
  extra?: ReactNode;
}) {
  const { tx } = useLang();
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const text = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  // Grow the box with the text (up to 5 lines).
  useEffect(() => {
    const el = text.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  const send = async () => {
    const body = draft.trim();
    if ((!body && !image) || busy || disabled) return;
    setBusy(true);
    setError("");
    const keepImage = image;
    setDraft("");
    setImage(null);
    const ok = await onSend(body, keepImage).catch(() => false);
    if (!ok) {
      setDraft(body);
      setImage(keepImage);
      setError(tx("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't send. Try again."));
    }
    setBusy(false);
    text.current?.focus({ preventScroll: true });
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError("");
    try {
      setImage(await shrinkChatImage(f));
    } catch {
      setError(tx("รูปนี้ใช้ไม่ได้ ลองรูปอื่น", "That picture can't be used. Try another."));
    }
  };

  return (
    <div className="chat-compose">
      {extra}
      {image ? (
        <div className="chat-attach">
          <img src={image} alt="" />
          <button type="button" onClick={() => setImage(null)} aria-label={tx("เอารูปออก", "Remove picture")}>
            ×
          </button>
        </div>
      ) : null}
      {error ? <p className="chat-error" role="alert">{error}</p> : null}
      <div className="chat-compose-row">
        <button
          type="button"
          className="chat-icon-btn"
          onClick={() => file.current?.click()}
          disabled={disabled}
          aria-label={tx("แนบรูป", "Attach a picture")}
          title={tx("แนบรูป", "Attach a picture")}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="m21 16-5-5-8 8" />
          </svg>
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void pick(e.target.files?.[0]).finally(() => (e.target.value = ""))} />
        <textarea
          ref={text}
          rows={1}
          value={draft}
          maxLength={MAX_BODY}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onPaste={(e) => {
            const f = Array.from(e.clipboardData.files).find((x) => x.type.startsWith("image/"));
            if (f) {
              e.preventDefault();
              void pick(f);
            }
          }}
          placeholder={placeholder}
          title={tx("Enter = ส่ง, Shift+Enter = ขึ้นบรรทัดใหม่", "Enter sends, Shift+Enter = new line")}
          disabled={disabled}
          aria-label={placeholder}
        />
        <button
          type="button"
          className="chat-send"
          onClick={() => void send()}
          disabled={disabled || busy || (!draft.trim() && !image)}
          aria-label={tx("ส่ง", "Send")}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12 20 4l-6 16-3-7z" />
            <path d="m11 13 9-9" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/** Polls `fn` every `ms` while `on` and the tab is visible; polls once right away when the tab comes back. */
export function usePoll(fn: () => Promise<unknown> | void, ms: number, on: boolean) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          await saved.current();
        } catch {
          /* next tick tries again */
        }
      }
      if (!stopped) timer = setTimeout(tick, ms);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void tick();
      }
    };
    timer = setTimeout(tick, ms);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms, on]);
}

/** Merge new messages into the list by id (polls and sends can overlap). */
export function mergeMessages(list: ChatMessage[], add: ChatMessage[]): ChatMessage[] {
  if (add.length === 0) return list;
  const seen = new Set(list.map((m) => m.id));
  const merged = [...list, ...add.filter((m) => !seen.has(m.id))];
  merged.sort((a, b) => a.id - b.id);
  return merged;
}
