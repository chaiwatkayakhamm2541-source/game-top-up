-- Automatic payment check (PlernPay): the QR the customer paid, its unique
-- amount (price + random satang) and when it expires / was confirmed.
alter table orders add column if not exists pay_ref text;
alter table orders add column if not exists pay_amount numeric(12, 2);
alter table orders add column if not exists pay_qr text;
alter table orders add column if not exists pay_expires_at timestamptz;
alter table orders add column if not exists pay_checked_at timestamptz;
alter table orders add column if not exists paid_at timestamptz;
create unique index if not exists orders_pay_ref_key on orders (pay_ref) where pay_ref is not null;
