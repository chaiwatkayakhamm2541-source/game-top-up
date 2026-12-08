import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Composer, MessageList, mergeMessages, usePoll } from "@/components/chat/chat-bits";
import { chatTime, POLL, type ChatCustomerOrder, type ChatFilter, type ChatMessage, type ChatThreadSummary } from "@/lib/chat/chat";
import {
  adminChatList,
  adminChatSend,
  adminChatStatus,
  adminChatThread,
  adminQuickReplies,
  adminSaveQuickReply,
} from "@/lib/chat/chat-fns";
import { useLang } from "@/lib/i18n";

type Counts = { unread: number; open: number; closed: number; messages: number };

function Avatar({ t, size = 40 }: { t: Pick<ChatThreadSummary, "name" | "avatar">; size?: number }) {
  if (t.avatar) return <img className="inbox-ava" src={t.avatar} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  const letter = (t.name || "?").trim().charAt(0).toUpperCase();
  return (
    <span className="inbox-ava is-letter" style={{ width: size, height: size }} aria-hidden="true">
      {letter}
    </span>
  );
}

const STATUS_TH: Record<string, [string, string]> = {
  pending: ["รอจ่าย", "Unpaid"],
  slip_ok: ["จ่ายแล้ว รอเติม", "Paid, to top up"],
  done: ["สำเร็จ", "Done"],
  rejected: ["ยกเลิก", "Rejected"],
};

/**
 * Admin chat inbox (owner 2026-12-08: like Zaapi's ticket inbox, but simpler).
 * Filters (unread / open / closed) → conversation list → messages → customer
 * card with their orders. Used in /admin → แชท and full screen in the admin chat
 * app (/admin/chat). Polls every few seconds while the tab is visible.
 */
export function AdminInbox({
  app = false,
  initialThread = 0,
  onCounts,
  onSelect,
}: {
  app?: boolean;
  initialThread?: number;
  onCounts?: (c: Counts) => void;
  onSelect?: (id: number) => void;
}) {
  const { tx, lang } = useLang();
  const [filter, setFilter] = useState<ChatFilter>("open");
  const [q, setQ] = useState("");
  const [threads, setThreads] = useState<ChatThreadSummary[] | null>(null);
  const [counts, setCounts] = useState<Counts>({ unread: 0, open: 0, closed: 0, messages: 0 });
  const [selected, setSelected] = useState(initialThread);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialThread) setSelected(initialThread);
  }, [initialThread]);

  const loadList = useCallback(async () => {
    const r = await adminChatList({ data: { filter, q } });
    setThreads(r.threads);
    setCounts(r.counts);
    onCounts?.(r.counts);
    setError("");
  }, [filter, q, onCounts]);

  useEffect(() => {
    const t = setTimeout(() => void loadList().catch(() => setError(tx("โหลดแชทไม่ได้", "Couldn't load chats"))), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadList, q, tx]);
  usePoll(loadList, POLL.inbox, true);

  const pick = (id: number) => {
    setSelected(id);
    onSelect?.(id);
  };

  const filters: { id: ChatFilter; label: string; n: number; icon: string }[] = [
    { id: "unread", label: tx("ยังไม่อ่าน", "Unread"), n: counts.unread, icon: "M12 3a6 6 0 0 0-6 6v3.5L4 16h16l-2-3.5V9a6 6 0 0 0-6-6Zm-2 16a2 2 0 0 0 4 0" },
    { id: "open", label: tx("แชทที่เปิดอยู่", "Open"), n: counts.open, icon: "M4 5h16v11H9l-5 4z" },
    { id: "closed", label: tx("ปิดแล้ว", "Closed"), n: counts.closed, icon: "m5 12 5 5L20 7" },
  ];

  return (
    <div className={`inbox ${app ? "is-app" : ""} ${selected ? "has-thread" : ""}`}>
      <nav className="inbox-filters" aria-label={tx("กล่องแชท", "Inboxes")}>
        <b className="inbox-title">{tx("แชท", "Chats")}</b>
        {filters.map((f) => (
          <button key={f.id} type="button" className={filter === f.id ? "is-on" : ""} onClick={() => setFilter(f.id)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={f.icon} />
            </svg>
            <span>{f.label}</span>
            <em className={f.id === "unread" && f.n > 0 ? "is-hot" : ""}>{f.n}</em>
          </button>
        ))}
      </nav>

      <section className="inbox-list" aria-label={tx("รายชื่อแชท", "Conversations")}>
        <div className="inbox-search">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tx("ค้นหาชื่อ อีเมล UID ข้อความ", "Search name, email, UID, text")}
            aria-label={tx("ค้นหาแชท", "Search chats")}
          />
        </div>
        {error ? <p className="inbox-empty">{error}</p> : null}
        {threads === null ? (
          <p className="inbox-empty">{tx("กำลังโหลด…", "Loading…")}</p>
        ) : threads.length === 0 ? (
          <div className="inbox-empty">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M4 5h16v11H9l-5 4z" />
            </svg>
            <p>
              {filter === "unread"
                ? tx("อ่านครบทุกแชทแล้ว 🎉", "All caught up 🎉")
                : filter === "closed"
                  ? tx("ยังไม่มีแชทที่ปิด", "No closed chats")
                  : tx("ยังไม่มีแชทจากลูกค้า", "No chats yet")}
            </p>
          </div>
        ) : (
          <ul>
            {threads.map((t) => (
              <li key={t.id}>
                <button type="button" className={`inbox-item ${t.id === selected ? "is-on" : ""} ${t.adminUnread > 0 ? "is-unread" : ""}`} onClick={() => pick(t.id)}>
                  <Avatar t={t} />
                  <span className="inbox-item-main">
                    <span className="inbox-item-top">
                      <b>{t.name}</b>
                      <time>{chatTime(t.lastMessageAt, new Date(), lang === "en" ? "en" : "th")}</time>
                    </span>
                    <span className="inbox-item-sub">
                      <span>
                        {t.lastSender === "admin" ? tx("คุณ: ", "You: ") : ""}
                        {t.lastPreview}
                      </span>
                      {t.adminUnread > 0 ? <em>{t.adminUnread > 99 ? "99+" : t.adminUnread}</em> : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selected ? (
        <ThreadPane key={selected} id={selected} app={app} onBack={() => pick(0)} onChanged={() => void loadList().catch(() => {})} />
      ) : (
        <section className="inbox-pane is-blank">
          <div>
            <img src="/chat/app-icon-v4-192.png" alt="" width={96} height={96} />
            <p>{tx("เลือกแชททางซ้ายเพื่อเริ่มตอบลูกค้า", "Pick a chat on the left to reply")}</p>
          </div>
        </section>
      )}
    </div>
  );
}

function ThreadPane({ id, app, onBack, onChanged }: { id: number; app: boolean; onBack: () => void; onChanged: () => void }) {
  const { tx } = useLang();
  const [thread, setThread] = useState<ChatThreadSummary | null>(null);
  const [orders, setOrders] = useState<ChatCustomerOrder[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<{ body: string; image: string | null }[]>([]);
  const [showInfo, setShowInfo] = useState(false);
  const lastId = useRef(0);

  useEffect(() => {
    lastId.current = messages[messages.length - 1]?.id ?? 0;
  }, [messages]);

  const load = useCallback(async () => {
    const r = await adminChatThread({ data: { id, after: lastId.current } });
    if (!r) return setMissing(true);
    setThread(r.thread);
    if (r.orders) setOrders(r.orders);
    if (lastId.current === 0) setHasOlder(r.messages.length >= 60);
    setMessages((list) => mergeMessages(list, r.messages));
  }, [id]);

  useEffect(() => {
    void load()
      .then(onChanged)
      .catch(() => setMissing(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  usePoll(load, POLL.thread, !missing);

  const older = async () => {
    const first = messages[0]?.id;
    if (!first) return;
    const r = await adminChatThread({ data: { id, before: first } });
    if (!r) return;
    setHasOlder(r.messages.length >= 60);
    setMessages((list) => mergeMessages(list, r.messages));
  };

  const send = async (body: string, image: string | null) => {
    setPending((p) => [...p, { body, image }]);
    try {
      const r = await adminChatSend({ data: { id, body, image } });
      if (!r.ok) return false;
      setMessages((list) => mergeMessages(list, [r.message]));
      onChanged();
      return true;
    } finally {
      setPending((p) => p.slice(1));
    }
  };

  const setStatus = async (status: "open" | "closed" | "unread") => {
    await adminChatStatus({ data: { id, status } });
    if (status === "closed" || status === "unread") onBack();
    onChanged();
    if (status === "open") void load();
  };

  if (missing) {
    return (
      <section className="inbox-pane is-blank">
        <p>{tx("ไม่พบแชทนี้", "Chat not found")}</p>
      </section>
    );
  }

  return (
    <>
      <section className="inbox-pane" aria-label={thread?.name ?? ""}>
        <header className="inbox-pane-head">
          <button type="button" className="inbox-back" onClick={onBack} aria-label={tx("กลับ", "Back")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m15 5-7 7 7 7" />
            </svg>
          </button>
          {thread ? <Avatar t={thread} size={36} /> : null}
          <button type="button" className="inbox-who" onClick={() => setShowInfo(!showInfo)}>
            <b>{thread?.name ?? "…"}</b>
            <small>
              {thread?.uid ?? ""} {thread?.status === "closed" ? `· ${tx("ปิดแล้ว", "closed")}` : ""}
            </small>
          </button>
          <div className="inbox-actions">
            <button type="button" className="inbox-act" onClick={() => void setStatus("unread")} title={tx("ทำเป็นยังไม่อ่าน", "Mark unread")}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
              </svg>
              <span>{tx("ยังไม่อ่าน", "Unread")}</span>
            </button>
            {thread?.status === "closed" ? (
              <button type="button" className="inbox-act" onClick={() => void setStatus("open")}>
                <span>{tx("เปิดแชทอีกครั้ง", "Reopen")}</span>
              </button>
            ) : (
              <button type="button" className="inbox-act is-done" onClick={() => void setStatus("closed")} title={tx("ปิดแชท (ตอบจบแล้ว)", "Close chat")}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="m5 12 5 5L20 7" />
                </svg>
                <span>{tx("ปิดแชท", "Close")}</span>
              </button>
            )}
          </div>
        </header>
        <MessageList
          messages={messages}
          mine="admin"
          otherAvatar={thread ? <Avatar t={thread} size={28} /> : null}
          hasOlder={hasOlder}
          onOlder={() => void older()}
          pending={pending}
        />
        <Composer
          onSend={send}
          draft={draft}
          setDraft={setDraft}
          placeholder={tx("พิมพ์ตอบลูกค้า…", "Reply…")}
          extra={
            <QuickReplies
              onPick={(text) => {
                setDraft(draft ? `${draft} ${text}` : text);
                requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(".inbox-pane .chat-compose textarea")?.focus({ preventScroll: true }));
              }}
            />
          }
        />
      </section>
      <aside className={`inbox-info ${showInfo ? "is-shown" : ""}`} aria-label={tx("ข้อมูลลูกค้า", "Customer")}>
        {thread ? (
          <>
            <button type="button" className="inbox-info-close" onClick={() => setShowInfo(false)} aria-label={tx("ปิด", "Close")}>
              ×
            </button>
            <div className="inbox-info-who">
              <Avatar t={thread} size={64} />
              <b>{thread.name}</b>
              {thread.uid ? <span className="inbox-uid">{thread.uid}</span> : null}
              <small>{thread.email}</small>
            </div>
            <h3>{tx("ออเดอร์ล่าสุด", "Recent orders")}</h3>
            {orders.length === 0 ? (
              <p className="muted">{tx("ยังไม่มีออเดอร์", "No orders yet")}</p>
            ) : (
              <ul className="inbox-orders">
                {orders.map((o) => (
                  <li key={o.id}>
                    <Link to="/order/$orderId" params={{ orderId: o.id }} target={app ? "_blank" : undefined}>
                      <span>
                        <b>{o.id}</b>
                        <small>{o.label}</small>
                      </span>
                      <span>
                        <b>฿{o.price.toLocaleString()}</b>
                        <em className={`is-${o.status}`}>{tx(...(STATUS_TH[o.status] ?? [o.status, o.status]))}</em>
                      </span>
                    </Link>
                    <button type="button" className="inbox-mini" onClick={() => setDraft(draft ? `${draft} ${o.id}` : o.id)} title={tx("ใส่เลขออเดอร์ในข้อความ", "Insert order no.")}>
                      +
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </aside>
    </>
  );
}

function QuickReplies({ onPick }: { onPick: (text: string) => void }) {
  const { tx } = useLang();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [list, setList] = useState<{ id: number; body: string }[] | null>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    if (open && list === null) void adminQuickReplies().then(setList).catch(() => setList([]));
  }, [open, list]);

  const add = async () => {
    if (!text.trim()) return;
    setList(await adminSaveQuickReply({ data: { body: text } }));
    setText("");
  };

  return (
    <div className="quick">
      <button type="button" className={`quick-toggle ${open ? "is-on" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        ⚡ {tx("ข้อความด่วน", "Quick replies")}
      </button>
      {open ? (
        <div className="quick-pop">
          <div className="quick-head">
            <b>{tx("ข้อความด่วน", "Quick replies")}</b>
            <button type="button" onClick={() => setEdit(!edit)}>
              {edit ? tx("เสร็จ", "Done") : tx("แก้ไข", "Edit")}
            </button>
          </div>
          {list === null ? <p className="muted">…</p> : null}
          <ul>
            {list?.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="quick-item"
                  onClick={() => {
                    if (edit) return;
                    onPick(r.body);
                    setOpen(false);
                  }}
                >
                  {r.body}
                </button>
                {edit ? (
                  <button
                    type="button"
                    className="quick-del"
                    aria-label={tx("ลบ", "Delete")}
                    onClick={async () => setList(await adminSaveQuickReply({ data: { id: r.id, remove: true } }))}
                  >
                    ×
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {edit ? (
            <div className="quick-add">
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx("เพิ่มข้อความด่วน…", "New quick reply…")} maxLength={1000} />
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void add()}>
                {tx("เพิ่ม", "Add")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
