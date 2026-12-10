-- Owner 2026-12-10 ("ภาพแรก"): every shared link shows the shop card (public/brand/og-v2.jpg),
-- game pages included. 0031 had set per-game cards; clear them so the shop card is used.
-- The per-game files stay in public/og/ and can be set again in /admin → เกมและราคา.
update games set share_image = ''
 where share_image in ('/og/game-conquest-nine-kingdoms-v1.jpg', '/og/game-rov-v1.jpg',
                       '/og/game-sword-of-justice-v1.jpg', '/og/game-genshin-impact-v1.jpg');
