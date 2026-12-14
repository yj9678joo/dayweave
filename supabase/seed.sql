-- Local-only deterministic account and overnight shift for DB and permission checks.
insert into auth.users(id,aud,role,email) values ('00000000-0000-4000-8000-000000000001','authenticated','authenticated','fixture@example.invalid') on conflict do nothing;
insert into public.entries(owner,id,body) values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','{"kind":"shift","date":"2028-02-29","title":"N","start":"22:00","end":"07:00","repeat":"none","visibility":"private"}') on conflict do nothing;
