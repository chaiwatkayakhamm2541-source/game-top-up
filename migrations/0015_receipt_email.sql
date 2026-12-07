-- Receipt email when an admin marks an order done (owner 2026-12-07).
-- Set once so the customer never gets the same receipt twice.
alter table orders add column if not exists receipt_sent_at timestamptz;
