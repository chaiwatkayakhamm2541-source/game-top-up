-- Owner 2026-12-21: the "open the official site" button should land on the top-up page itself,
-- not the Rastar home page (which has no top-up). Only changes the old default value.
update games set topup_url = 'https://sea-pc.rastargames.com/pay/index'
where id = 'conquest-nine-kingdoms' and topup_url in ('https://sea-pc.rastargames.com/', 'https://sea-pc.rastargames.com');

-- Guide picture v3: step 6 said "paste in the Discord order room"; now "paste in the box on this site".
update games set guide_image = '/guides/conquest-nine-kingdoms-razer-link-v3.webp'
where id = 'conquest-nine-kingdoms' and guide_image = '/guides/conquest-nine-kingdoms-razer-link-v2.webp';
