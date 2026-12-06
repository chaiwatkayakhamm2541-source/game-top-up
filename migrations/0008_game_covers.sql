-- Games shown on the home page grid. They have no packs yet, so the home page
-- shows them as "coming soon" until an admin adds packs in /admin.
-- Names, covers and order stay editable in /admin -> เกมและราคา.
insert into games (id, name, badge, color, image, sort) values
  ('animo',            'Animo',              'AN', '#f59e0b', '/games/animo.webp',            1),
  ('sword-of-justice', 'Sword of Justice',   'SJ', '#334155', '/games/sword-of-justice.webp', 2),
  ('roblox',           'Roblox',             'RB', '#2563eb', '/games/roblox.webp',           3),
  ('blood-strike',     'Blood Strike',       'BS', '#b91c1c', '/games/blood-strike.webp',     4),
  ('free-fire',        'Free Fire',          'FF', '#ea580c', '/games/free-fire.webp',        5),
  ('heartopia',        'Heartopia',          'HT', '#ec4899', '/games/heartopia.webp',        6),
  ('mobile-legends',   'Mobile Legends',     'ML', '#1d4ed8', '/games/mobile-legends.webp',   7),
  ('pubg-mobile',      'PUBG Mobile',        'PG', '#ca8a04', '/games/pubg-mobile.webp',      8),
  ('rov',              'ROV',                'RV', '#a16207', '/games/rov.webp',              9)
on conflict (id) do nothing;
