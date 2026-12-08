-- Our own live chat (owner 2026-12-08, replaces Zaapi): signed-in customers chat
-- with the shop from the "แชทกับแอดมิน" button; admins answer in /admin → แชท or
-- in the admin chat app (/admin/chat, installable, Web Push alerts).

-- One conversation per customer. A new message re-opens a closed one.
create table if not exists chat_threads (
  id bigserial primary key,
  user_id text not null unique references "user" ("id") on delete cascade,
  status text not null default 'open' check (status in ('open', 'closed')),
  last_message_at timestamptz not null default now(),
  last_preview text not null default '',
  last_sender text not null default 'customer' check (last_sender in ('customer', 'admin')),
  -- Messages the other side hasn't opened yet.
  admin_unread integer not null default 0,
  customer_unread integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists chat_threads_list_idx on chat_threads (status, last_message_at desc);

create table if not exists chat_messages (
  id bigserial primary key,
  thread_id bigint not null references chat_threads (id) on delete cascade,
  sender text not null check (sender in ('customer', 'admin')),
  -- Who typed it (the admin's account for admin replies).
  author_id text references "user" ("id") on delete set null,
  body text not null default '' check (char_length(body) <= 2000),
  -- Optional picture as a small data URL (resized in the browser, at most ~600 KB).
  image text check (image is null or char_length(image) <= 800000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_thread_idx on chat_messages (thread_id, id);

-- Ready-made answers for admins, edited in the inbox.
create table if not exists chat_quick_replies (
  id bigserial primary key,
  body text not null check (char_length(body) between 1 and 1000),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
insert into chat_quick_replies (body, sort)
select * from (values
  ('สวัสดีครับ แอดมิน RTS SPACE TOPUP ยินดีให้บริการครับ 🚀', 1),
  ('รบกวนแจ้งเลขออเดอร์ (ORD-...) ด้วยครับ', 2),
  ('ได้รับยอดแล้วครับ กำลังเติมให้ ภายใน 15 นาทีครับ', 3),
  ('เติมเรียบร้อยแล้วครับ ขอบคุณที่ใช้บริการครับ 🙏', 4)
) as v(body, sort)
where not exists (select 1 from chat_quick_replies);

-- Web Push subscriptions of admin devices (the admin chat app).
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);
