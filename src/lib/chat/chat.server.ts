import { getSql } from "@/lib/db";
import {
  formatUid,
  previewOf,
  pushPayload,
  type ChatCustomerOrder,
  type ChatFilter,
  type ChatMessage,
  type ChatSender,
  type ChatStatus,
  type ChatThreadSummary,
} from "./chat";

type MessageRow = {
  id: string | number;
  sender: ChatSender;
  body: string;
  image: string | null;
  created_at: string | Date;
  author_name?: string | null;
};

const iso = (v: string | Date) => new Date(v).toISOString();
/** How many messages one poll returns at most (the first load shows the latest ones). */
const PAGE = 60;

function toMessage(row: MessageRow, forAdmin: boolean): ChatMessage {
  return {
    id: Number(row.id),
    sender: row.sender,
    body: row.body,
    image: row.image,
    createdAt: iso(row.created_at),
    ...(forAdmin ? { authorName: row.author_name ?? null } : {}),
  };
}

async function admin(userId: string) {
  const { requireAdmin } = await import("@/lib/shop/orders.server");
  return requireAdmin(userId);
}

async function threadOf(userId: string) {
  const sql = await getSql();
  const rows = await sql<{ id: string; status: ChatStatus; customer_unread: number }>`
    select id, status, customer_unread from chat_threads where user_id = ${userId}
  `;
  return rows[0] ?? null;
}

/**
 * Messages after `after` (0 = the latest page). Newest last.
 * `before` loads older history (scrolling up).
 */
async function messages(threadId: number, after: number, forAdmin: boolean, before = 0): Promise<ChatMessage[]> {
  const sql = await getSql();
  let rows: MessageRow[];
  if (before > 0) {
    rows = await sql<MessageRow>`
      select m.id, m.sender, m.body, m.image, m.created_at, u."name" as author_name
      from chat_messages m left join "user" u on u."id" = m.author_id
      where m.thread_id = ${threadId} and m.id < ${before}
      order by m.id desc limit ${PAGE}
    `;
    rows.reverse();
  } else if (after > 0) {
    rows = await sql<MessageRow>`
      select m.id, m.sender, m.body, m.image, m.created_at, u."name" as author_name
      from chat_messages m left join "user" u on u."id" = m.author_id
      where m.thread_id = ${threadId} and m.id > ${after}
      order by m.id asc limit ${PAGE * 2}
    `;
  } else {
    rows = await sql<MessageRow>`
      select m.id, m.sender, m.body, m.image, m.created_at, u."name" as author_name
      from chat_messages m left join "user" u on u."id" = m.author_id
      where m.thread_id = ${threadId}
      order by m.id desc limit ${PAGE}
    `;
    rows.reverse();
  }
  return rows.map((r) => toMessage(r, forAdmin));
}

// ---------------------------------------------------------------- customer

/**
 * Customer poll. `open` = the chat window is showing, so their unread count is
 * cleared. Cheap when nothing changed: one indexed lookup + one indexed range.
 */
export async function customerPoll(userId: string, after: number, open: boolean, before = 0) {
  const thread = await threadOf(userId);
  if (!thread) return { hasThread: false as const, unread: 0, messages: [] as ChatMessage[], status: "open" as ChatStatus };
  const id = Number(thread.id);
  const list = await messages(id, after, false, before);
  if (open && thread.customer_unread > 0) {
    const sql = await getSql();
    await sql`update chat_threads set customer_unread = 0 where id = ${id}`;
  }
  return { hasThread: true as const, unread: open ? 0 : Number(thread.customer_unread), messages: list, status: thread.status };
}

/** Customer sends a message. Creates the conversation on the first one; re-opens a closed one. */
export async function customerSend(userId: string, body: string, image: string | null) {
  const sql = await getSql();
  const preview = previewOf(body, Boolean(image));
  const rows = await sql<{ id: string }>`
    insert into chat_threads (user_id, status, last_message_at, last_preview, last_sender, admin_unread)
    values (${userId}, 'open', now(), ${preview}, 'customer', 1)
    on conflict (user_id) do update set
      status = 'open', last_message_at = now(), last_preview = excluded.last_preview,
      last_sender = 'customer', admin_unread = chat_threads.admin_unread + 1
    returning id
  `;
  const threadId = Number(rows[0].id);
  const inserted = await sql<MessageRow>`
    insert into chat_messages (thread_id, sender, author_id, body, image)
    values (${threadId}, 'customer', ${userId}, ${body}, ${image})
    returning id, sender, body, image, created_at
  `;
  // Phone alert for admins (the admin chat app). Never blocks or fails the send.
  try {
    const who = await sql<{ name: string | null; email: string | null }>`select "name", email from "user" where "id" = ${userId}`;
    const { pushToAdmins } = await import("./push.server");
    await pushToAdmins(pushPayload({ threadId, name: who[0]?.name || who[0]?.email || "", body, hasImage: Boolean(image) }));
  } catch (error) {
    console.error("[chat] push failed", error);
  }
  return { ok: true as const, message: toMessage(inserted[0], false) };
}

// ---------------------------------------------------------------- admin

type ThreadRow = {
  id: string;
  user_id: string;
  name: string | null;
  email: string | null;
  uid: string | number | null;
  avatar: string | null;
  image: string | null;
  status: ChatStatus;
  last_message_at: string | Date;
  last_preview: string;
  last_sender: ChatSender;
  admin_unread: number;
};

function toSummary(r: ThreadRow): ChatThreadSummary {
  return {
    id: Number(r.id),
    userId: r.user_id,
    name: r.name || (r.email ? r.email.split("@")[0] : "ลูกค้า"),
    email: r.email ?? "",
    uid: formatUid(r.uid),
    avatar: r.avatar || r.image || null,
    status: r.status,
    lastMessageAt: iso(r.last_message_at),
    lastPreview: r.last_preview,
    lastSender: r.last_sender,
    adminUnread: Number(r.admin_unread),
  };
}

/** Inbox list + counts for the filter tabs. `q` searches name, email, UID and the last message. */
export async function adminListThreads(userId: string, filter: ChatFilter, q: string) {
  await admin(userId);
  const sql = await getSql();
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : "";
  const uidQ = /^((space|rts)-)?\d+$/i.test(q) ? q.replace(/^(space|rts)-/i, "") : "";
  const rows = await sql<ThreadRow>`
    select t.id, t.user_id, u."name", u.email, p.uid, p.avatar, u.image, t.status, t.last_message_at,
           t.last_preview, t.last_sender, t.admin_unread
    from chat_threads t
    join "user" u on u."id" = t.user_id
    left join user_profiles p on p.user_id = t.user_id
    where (${filter} <> 'unread' or (t.admin_unread > 0 and t.status = 'open'))
      and (${filter} <> 'open' or t.status = 'open')
      and (${filter} <> 'closed' or t.status = 'closed')
      and (${like} = '' or u."name" ilike ${like} or u.email ilike ${like} or t.last_preview ilike ${like}
           or (${uidQ} <> '' and p.uid::text = ${uidQ}))
    order by t.last_message_at desc
    limit 200
  `;
  // Avatars can be big data URLs; the list only needs small ones.
  const threads = rows.map(toSummary).map((t) => (t.avatar && t.avatar.length > 60_000 ? { ...t, avatar: null } : t));
  return { threads, counts: await adminCounts() };
}

async function adminCounts() {
  const sql = await getSql();
  const rows = await sql<{ unread: string; open: string; closed: string; messages: string }>`
    select count(*) filter (where admin_unread > 0 and status = 'open') as unread,
           count(*) filter (where status = 'open') as open,
           count(*) filter (where status = 'closed') as closed,
           coalesce(sum(admin_unread) filter (where status = 'open'), 0) as messages
    from chat_threads
  `;
  const r = rows[0];
  return { unread: Number(r?.unread ?? 0), open: Number(r?.open ?? 0), closed: Number(r?.closed ?? 0), messages: Number(r?.messages ?? 0) };
}

/** Unread badge for the /admin tab and the app icon. */
export async function adminUnreadCount(userId: string) {
  await admin(userId);
  return adminCounts();
}

/** One conversation: customer facts, recent orders and messages. Opening it marks it read. */
export async function adminGetThread(userId: string, threadId: number, after: number, before = 0) {
  await admin(userId);
  const sql = await getSql();
  const rows = await sql<ThreadRow>`
    select t.id, t.user_id, u."name", u.email, p.uid, p.avatar, u.image, t.status, t.last_message_at,
           t.last_preview, t.last_sender, t.admin_unread
    from chat_threads t
    join "user" u on u."id" = t.user_id
    left join user_profiles p on p.user_id = t.user_id
    where t.id = ${threadId}
  `;
  if (!rows[0]) return null;
  const list = await messages(threadId, after, true, before);
  if (Number(rows[0].admin_unread) > 0 && before === 0) {
    await sql`update chat_threads set admin_unread = 0 where id = ${threadId}`;
  }
  // Orders only on the first load (they don't change every 3 seconds).
  let orders: ChatCustomerOrder[] | null = null;
  if (after === 0 && before === 0) {
    const o = await sql<{ id: string; game_name: string | null; package_label: string; price: number; status: string; created_at: string | Date }>`
      select id, game_name, package_label, price, status, created_at from orders
      where user_id = ${rows[0].user_id} and not is_test
      order by created_at desc limit 8
    `;
    orders = o.map((r) => ({
      id: r.id,
      label: [r.game_name, r.package_label].filter(Boolean).join(" · "),
      price: Number(r.price),
      status: r.status,
      createdAt: iso(r.created_at),
    }));
  }
  return { thread: toSummary({ ...rows[0], admin_unread: 0 }), messages: list, orders };
}

/** Admin reply. Re-opens the conversation and counts as unread for the customer. */
export async function adminSend(userId: string, threadId: number, body: string, image: string | null) {
  await admin(userId);
  const sql = await getSql();
  const updated = await sql<{ id: string }>`
    update chat_threads set status = 'open', last_message_at = now(), last_preview = ${previewOf(body, Boolean(image))},
      last_sender = 'admin', customer_unread = customer_unread + 1, admin_unread = 0
    where id = ${threadId} returning id
  `;
  if (!updated[0]) return { ok: false as const, error: "missing" as const };
  const inserted = await sql<MessageRow>`
    with m as (
      insert into chat_messages (thread_id, sender, author_id, body, image)
      values (${threadId}, 'admin', ${userId}, ${body}, ${image})
      returning id, sender, body, image, created_at, author_id
    )
    select m.id, m.sender, m.body, m.image, m.created_at, u."name" as author_name
    from m left join "user" u on u."id" = m.author_id
  `;
  return { ok: true as const, message: toMessage(inserted[0], true) };
}

export async function adminSetStatus(userId: string, threadId: number, status: ChatStatus) {
  await admin(userId);
  const sql = await getSql();
  await sql`update chat_threads set status = ${status}, admin_unread = case when ${status} = 'closed' then 0 else admin_unread end where id = ${threadId}`;
  return { ok: true as const };
}

/** Mark unread again (like Messenger's "mark as unread"). */
export async function adminMarkUnread(userId: string, threadId: number) {
  await admin(userId);
  const sql = await getSql();
  await sql`update chat_threads set admin_unread = greatest(admin_unread, 1) where id = ${threadId}`;
  return { ok: true as const };
}

// ---------------------------------------------------------------- quick replies

export async function listQuickReplies(userId: string) {
  await admin(userId);
  const sql = await getSql();
  const rows = await sql<{ id: string; body: string }>`select id, body from chat_quick_replies order by sort, id`;
  return rows.map((r) => ({ id: Number(r.id), body: r.body }));
}

export async function saveQuickReply(userId: string, id: number, body: string) {
  await admin(userId);
  const sql = await getSql();
  if (id > 0) await sql`update chat_quick_replies set body = ${body} where id = ${id}`;
  else await sql`insert into chat_quick_replies (body, sort) select ${body}, coalesce(max(sort), 0) + 1 from chat_quick_replies`;
  return listQuickReplies(userId);
}

export async function deleteQuickReply(userId: string, id: number) {
  await admin(userId);
  const sql = await getSql();
  await sql`delete from chat_quick_replies where id = ${id}`;
  return listQuickReplies(userId);
}
