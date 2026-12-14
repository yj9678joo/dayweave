create table public.entries (
 owner uuid not null references auth.users on delete cascade,
 id uuid not null,
 revision integer not null default 1,
 body jsonb,
 primary key(owner,id)
);
create table public.receipts (
 owner uuid not null references auth.users on delete cascade,
 mutation uuid not null,
 revision integer not null,
 primary key(owner,mutation)
);
alter table public.entries enable row level security;
alter table public.receipts enable row level security;
revoke all on public.entries,public.receipts from public, anon, authenticated;
grant select on public.entries to authenticated;
create policy own_entries on public.entries for select to authenticated using (owner = (select auth.uid()));

create function public.apply_entry(entry_id uuid, mutation_id uuid, base_revision integer, payload jsonb, expected_owner uuid default auth.uid())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); current_rev integer; current_body jsonb; applied integer;
begin
 if actor is null or actor is distinct from expected_owner then raise exception 'login required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
 select revision into applied from public.receipts where owner=actor and mutation=mutation_id;
 if found then return jsonb_build_object('revision',applied); end if;
 select revision,body into current_rev,current_body from public.entries where owner=actor and id=entry_id;
 current_rev := coalesce(current_rev,0);
 if base_revision is distinct from current_rev then
   return jsonb_build_object('conflict',true,'revision',current_rev,'body',current_body);
 end if;
 if payload is not null and (jsonb_typeof(payload) <> 'object' or coalesce(payload->>'kind','') not in ('shift','event','todo','countdown','journal','code')) then raise exception 'invalid entry'; end if;
 insert into public.entries values(actor,entry_id,current_rev+1,payload)
 on conflict(owner,id) do update set revision=excluded.revision, body=excluded.body;
 insert into public.receipts values(actor,mutation_id,current_rev+1);
 return jsonb_build_object('revision',current_rev+1);
end $$;
revoke all on function public.apply_entry(uuid,uuid,integer,jsonb,uuid) from public,anon;
grant execute on function public.apply_entry(uuid,uuid,integer,jsonb,uuid) to authenticated;

create table public.invites (
 code uuid primary key default gen_random_uuid(), owner uuid not null unique references auth.users on delete cascade,
 expires timestamptz not null default now()+interval '1 day'
);
create table public.partners (
 member uuid primary key references auth.users on delete cascade,
 peer uuid unique not null references auth.users on delete cascade,
 check(member<>peer)
);
create table public.appointments (
 id uuid primary key default gen_random_uuid(), a uuid not null references auth.users on delete cascade,
 b uuid not null references auth.users on delete cascade, day date not null, title text not null check(length(trim(title))>0)
);
alter table public.invites enable row level security;
alter table public.partners enable row level security;
alter table public.appointments enable row level security;
revoke all on public.invites, public.partners, public.appointments from public,anon,authenticated;
grant select on public.partners to authenticated;
create policy own_pair on public.partners for select using (member=auth.uid());
create function public.new_invite() returns uuid language plpgsql security definer set search_path='' as $$
declare code_out uuid;
begin
 insert into public.invites(owner) values(auth.uid()) on conflict(owner) do update set code=gen_random_uuid(), expires=now()+interval '1 day' returning code into code_out;
 return code_out;
end $$;
create function public.join_pair(ticket uuid) returns void language plpgsql security definer set search_path='' as $$
declare inviter uuid; actor uuid:=auth.uid();
begin
 delete from public.invites where code=ticket and expires>now() returning owner into inviter;
 if inviter is null or inviter=actor or actor is null then raise exception 'invalid invite'; end if;
 insert into public.partners values(least(actor,inviter),greatest(actor,inviter)),(greatest(actor,inviter),least(actor,inviter));
 delete from public.invites where owner=actor;
end $$;
create function public.leave_pair() returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.partners where member=auth.uid() for update;
 delete from public.appointments where auth.uid() in (a,b);
 delete from public.partners where auth.uid() in (member,peer);
 delete from public.invites where owner=auth.uid();
end $$;
create function public.shared_schedule() returns table (id uuid, body jsonb)
language sql stable security definer set search_path='' as $$
 select e.id, jsonb_build_object('date',e.body->>'date','start',e.body->>'start','end',e.body->>'end',
 'repeat',e.body->>'repeat','title',case when e.body->>'visibility'='detail' then e.body->>'title' else '바쁨' end)
 from public.partners p join public.entries e on e.owner=p.peer where p.member=auth.uid() and
 e.body->>'kind' in ('shift','event') and e.body->>'visibility' in ('busy','detail')
$$;
grant select, insert, update(day,title),delete on public.appointments to authenticated;
create policy pair_events on public.appointments to authenticated
using (exists(select 1 from public.partners p where p.member=auth.uid() and ((a=p.member and b=p.peer) or (b=p.member and a=p.peer))))
with check (exists(select 1 from public.partners p where p.member=auth.uid() and ((a=p.member and b=p.peer) or (b=p.member and a=p.peer))));
revoke all on function public.new_invite(),public.join_pair(uuid),public.leave_pair(),public.shared_schedule() from public,anon;
grant execute on function public.new_invite(),public.join_pair(uuid),public.leave_pair(),public.shared_schedule() to authenticated;

create table public.ocr_usage (month date primary key, used int not null);
alter table public.ocr_usage enable row level security;
revoke all on public.ocr_usage from public,anon,authenticated;
create function public.reserve_ocr() returns boolean language plpgsql security definer set search_path='' as $$
begin
 insert into public.ocr_usage values(date_trunc('month',now() at time zone 'America/Los_Angeles')::date,2)
 on conflict(month) do update set used=public.ocr_usage.used+2 where public.ocr_usage.used<=898;
 return found;
end $$;
revoke all on function public.reserve_ocr() from public,anon,authenticated;
grant execute on function public.reserve_ocr() to service_role;
