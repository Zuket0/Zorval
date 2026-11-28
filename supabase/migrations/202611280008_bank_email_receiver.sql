begin;
create table if not exists public.bank_email_routes (
 recipient text primary key check(recipient=lower(recipient)),
 user_id uuid not null references auth.users(id) on delete cascade,
 forwarder text not null check(forwarder=lower(forwarder)),owner_name text not null,
 interbank_account text not null,bcp_account text not null,enabled boolean not null default false,
 foreign key(user_id,interbank_account) references public.accounts(user_id,id),
 foreign key(user_id,bcp_account) references public.accounts(user_id,id)
);
create table if not exists public.bank_email_deliveries (
 user_id uuid not null references auth.users(id) on delete cascade,
 event_id text not null,message_id text not null,operation text not null,
 amount bigint not null,status text not null,created_at timestamptz not null default now(),
 primary key(user_id,event_id)
);
alter table public.bank_email_routes enable row level security;
alter table public.bank_email_deliveries enable row level security;
revoke all on public.bank_email_routes,public.bank_email_deliveries from public,anon,authenticated;
grant select on public.bank_email_routes to service_role;

create or replace function public.receive_bank_email_v1(p_route text,p_message_id text,p_event_id text,p_receipt jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare route public.bank_email_routes%rowtype;result jsonb;previous text;stamp timestamptz;day date;cents bigint;
begin
 select * into route from public.bank_email_routes where recipient=p_route and enabled for share;
 if not found then raise exception 'Unknown route' using errcode='42501';end if;
 if p_event_id is null or p_event_id !~ '^[a-f0-9]{64}$' or p_message_id is null or length(p_message_id)>100 or p_receipt->>'provider' is distinct from 'interbank' or p_receipt->>'kind' is distinct from 'plin' or coalesce(p_receipt->>'operation','') !~ '^[0-9]{6,20}$' then raise exception 'Invalid receipt';end if;
 stamp:=(p_receipt->>'occurredAt')::timestamptz;day:=(p_receipt->>'date')::date;cents:=(p_receipt->>'amount')::bigint;
 if stamp is null or day is null or cents is null or cents not between 1 and 9007199254740991 or day>current_date+1 or stamp>now()+interval '1 day' or (stamp at time zone 'America/Lima')::date<>day then raise exception 'Invalid date or amount';end if;
 perform 1 from public.finance_workspaces where user_id=route.user_id for update;
 if not found then raise exception 'Workspace missing';end if;
 select status into previous from public.bank_email_deliveries where user_id=route.user_id and event_id=p_event_id;
 if found then return jsonb_build_object('status','duplicate');end if;
 perform set_config('request.jwt.claim.sub',route.user_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',route.user_id,'role','authenticated')::text,true);
 if coalesce((p_receipt->>'transfer')::boolean,false) then
  result:=public.import_bank_transfer_v1(p_event_id,'interbank',route.bcp_account,cents,stamp,day,'Transferencia Interbank → BCP / Yape',false,route.interbank_account);
 else
  result:=public.import_bank_expense_v1(p_event_id,'interbank',route.interbank_account,cents,stamp,day,left('Plin a '||coalesce(p_receipt->>'recipient','Destinatario'),160),false,'Otros gastos');
 end if;
 insert into public.bank_email_deliveries(user_id,event_id,message_id,operation,amount,status)
 values(route.user_id,p_event_id,p_message_id,p_receipt->>'operation',cents,result->>'status');
 return jsonb_build_object('status',result->>'status');
end;$$;
revoke all on function public.receive_bank_email_v1(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.receive_bank_email_v1(text,text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
