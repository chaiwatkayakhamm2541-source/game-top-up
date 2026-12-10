-- R coin for real (owner 2026-12-11): top-ups are credited by themselves once
-- PlernPay or SlipOK confirms the money (admins handle the rest), and customers
-- can pay orders with R coin.
--
-- wallet_accounts holds each customer's balance as one row, so spending can be
-- one statement: "take N coins if the balance is at least N". The row lock on
-- that UPDATE makes two payments at the same moment wait for each other, and the
-- CHECK means the balance can never go below zero. Every change still writes a
-- wallet_ledger line (unique `ref`), and balance = sum(ledger) at all times.
create table if not exists wallet_accounts (
  user_id text primary key references "user" ("id") on delete cascade,
  balance numeric(12, 2) not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

insert into wallet_accounts (user_id, balance)
select user_id, sum(delta) from wallet_ledger group by user_id
on conflict (user_id) do update set balance = excluded.balance, updated_at = now();

-- What was really credited (PlernPay amount with satang, SlipOK amount, or what
-- the admin typed). `amount` stays what the customer asked for.
alter table wallet_topups add column if not exists credited_amount numeric(12, 2);
update wallet_topups set credited_amount = amount where status = 'credited' and credited_amount is null;
