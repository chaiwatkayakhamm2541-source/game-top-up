-- Cart checkout (owner 2026-12-07): one order, one QR for many packs from many games.
-- Each line: game, pack, qty, unit price, unit cost (admin only), what the customer
-- typed (UID games) and one Razer Gold link per pack (link games, sent after paying).
-- Null for ordinary one-pack orders. price = total of the lines.
alter table orders add column if not exists items jsonb;
