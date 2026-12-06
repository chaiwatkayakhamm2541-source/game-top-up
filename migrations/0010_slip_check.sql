-- SlipOK slip verification result per order (latest check), and the bank
-- transaction reference so one transfer can't pay for two orders.
alter table orders add column if not exists slip_check jsonb;
alter table orders add column if not exists slip_trans_ref text;
create unique index if not exists orders_slip_trans_ref_key on orders (slip_trans_ref) where slip_trans_ref is not null;
