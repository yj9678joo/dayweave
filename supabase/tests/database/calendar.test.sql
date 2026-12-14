begin;
select plan(12);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-4000-8000-000000000011','authenticated','authenticated','a@example.invalid'),
 ('00000000-0000-4000-8000-000000000012','authenticated','authenticated','b@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
select is((public.apply_entry('30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',0,'{"kind":"shift","title":"secret","visibility":"busy"}')->>'revision')::int,1,'first write');
select is((public.apply_entry('30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001',0,null)->>'revision')::int,1,'replay');
select is(public.apply_entry('30000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002',0,null)->>'conflict','true','outdated revision');
select set_config('test.ticket',public.new_invite()::text,true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000012',true);
select is((select count(*) from public.entries),0::bigint,'personal rows are private');
select is((select count(*) from public.shared_schedule()),0::bigint,'no pair');
select lives_ok($$select public.join_pair(current_setting('test.ticket')::uuid)$$,'join pair');
select is((select body->>'title' from public.shared_schedule()),'바쁨','redact title');
select throws_ok($$select public.join_pair(current_setting('test.ticket')::uuid)$$,'P0001','invalid invite','single use');
select ok(not has_function_privilege('authenticated','public.reserve_ocr()','execute'),'clients cannot reserve OCR');
select lives_ok($$select public.leave_pair()$$,'unlink');
select is((select count(*) from public.shared_schedule()),0::bigint,'unlink revokes access');
select is((select count(*) from public.partners),0::bigint,'no pair remains');
select * from finish();
rollback;
