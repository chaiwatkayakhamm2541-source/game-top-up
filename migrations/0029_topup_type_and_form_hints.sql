-- Owner 2026-12-09: home page filter "เติมแบบ UID" / "เติมแบบ ID-PASS", and the ROV + Sword of Justice
-- boxes match what SuperSix asks for. Existing games are UID; Razer link games (topup_url set) are shown
-- as their own kind whatever this says. Genshin Impact (another change) sets 'idpass'.
-- Genshin's migration adds the same column too, so either one may run first.
alter table games add column if not exists topup_type text not null default 'uid';
alter table games add constraint games_topup_type_check check (topup_type in ('uid', 'idpass'));

-- ROV: one UID box, numbers only, 12-18 digits (SuperSix: "กรอกเฉพาะตัวเลข · UID มักมี 12–18 หลัก").
update games set fields = '[{"label":"UID / Player ID","placeholder":"1234567890123456","options":[],"hint":"กรอกเฉพาะตัวเลข · UID มักมี 12–18 หลัก","digits":{"min":12,"max":18}}]'::jsonb
where id = 'rov';

-- Sword of Justice: UID + server dropdown. SuperSix lists one server: SouthEast Asia (20501).
update games set fields = '[{"label":"UID / Player ID","placeholder":"1234567890123456","options":[]},{"label":"เซิร์ฟเวอร์ (Server)","placeholder":"","options":["SouthEast Asia (20501)"],"hint":"ใส่ UID และเลขเซิร์ฟเวอร์ของบัญชี (ดูได้ในเกม)"}]'::jsonb
where id = 'sword-of-justice';
