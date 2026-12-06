-- Small label on a package card ("เริ่มต้น", "ขายดี", "คุ้มค่า"), edited in /admin.
alter table packages add column if not exists tag text not null default '';

update packages set tag = 'เริ่มต้น' where id = 'c9k-68' and tag = '';
update packages set tag = 'ขายดี' where id = 'c9k-648' and tag = '';
update packages set tag = 'คุ้มค่า' where id = 'c9k-1296' and tag = '';
