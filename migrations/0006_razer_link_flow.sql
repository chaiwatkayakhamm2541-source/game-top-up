-- Games whose top-up is paid by the shop through a Razer Gold payment link.
-- image: cover art on the game tile (replaces the text badge when set).
-- topup_url: official top-up site; when set, customers send a Razer Gold link
--            instead of a player ID.
-- guide_image: picture that shows how to make the link.
alter table games add column if not exists image text not null default '';
alter table games add column if not exists topup_url text not null default '';
alter table games add column if not exists guide_image text not null default '';

-- The customer's Razer Gold payment link (pay.gold.razer.com/order/...).
alter table orders add column if not exists razer_link text;

update games set
  image = case when image = '' then '/games/conquest-nine-kingdoms.webp' else image end,
  topup_url = case when topup_url = '' then 'https://sea-pc.rastargames.com/' else topup_url end,
  guide_image = case when guide_image = '' then '/guides/conquest-nine-kingdoms-razer-link.webp' else guide_image end
where id = 'conquest-nine-kingdoms';
