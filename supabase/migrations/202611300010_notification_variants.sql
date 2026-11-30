-- Run once after migration 004; existing data is preserved.
begin;
create or replace function public.import_bank_expense_v1(
 p_event_id text,p_provider text,p_account text,p_amount bigint,
 p_occurred_at timestamptz,p_date date,p_description text,p_confirm_duplicate boolean default false,p_category text default 'Otros gastos'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();version bigint;existing text;tid text;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_event_id is null or p_event_id !~ '^[a-f0-9]{64}$' or p_provider not in ('yape','bcp','interbank') or p_provider is null or p_amount is null or p_amount not between 1 and 9007199254740991 or p_occurred_at is null or p_date is null or p_date>current_date+1 then raise exception 'Invalid notification';end if;
 select revision into version from public.finance_workspaces where user_id=uid for update;
 if not found or not exists(select 1 from public.relational_workspaces where user_id=uid and active) then raise exception 'Relational storage required';end if;
 select transaction_id into existing from public.notification_imports where user_id=uid and event_id=p_event_id;
 if found then return jsonb_build_object('status','duplicate','transactionId',existing,'revision',version);end if;
 if not exists(select 1 from public.accounts where user_id=uid and id=p_account) then raise exception 'Select an existing account' using errcode='23503';end if;
 -- Another bank app can notify the same deposit. Never assume this is a second income.
 if not p_confirm_duplicate and exists(select 1 from public.transactions where user_id=uid and account_id=p_account and type='expense' and amount=p_amount and created between extract(epoch from p_occurred_at)*1000-3600000 and extract(epoch from p_occurred_at)*1000+3600000) then
  return jsonb_build_object('status','review_required','reason','possible_duplicate','revision',version);
 end if;
 tid:='notification-'||p_event_id;
 perform public._finance_apply(uid,jsonb_build_object('transactions',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object(
  'id',tid,'account',p_account,'type','expense','amount',p_amount,'date',p_date,
  'category',case when p_category in ('Comida','Transporte','Educación','Servicios') then p_category else 'Otros gastos' end,'description',left(coalesce(nullif(trim(p_description),''),'Ingreso por notificación'),160),
  'created',floor(extract(epoch from p_occurred_at)*1000)::bigint,
  'notificationSource',p_provider,'notificationEvent',p_event_id
 )))));
 insert into public.notification_imports(user_id,event_id,provider,transaction_id,account_id,amount,occurred_at) values(uid,p_event_id,p_provider,tid,p_account,p_amount,p_occurred_at);
 update public.finance_workspaces set revision=revision+1 where user_id=uid returning revision into version;
 return jsonb_build_object('status','created','transactionId',tid,'revision',version);
end; $$;
revoke all on function public.import_bank_expense_v1(text,text,text,bigint,timestamptz,date,text,boolean,text) from public,anon,authenticated;
grant execute on function public.import_bank_expense_v1(text,text,text,bigint,timestamptz,date,text,boolean,text) to authenticated;

notify pgrst,'reload schema';
create or replace function public.receive_bank_email_v1(p_route text,p_message_id text,p_event_id text,p_receipt jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare route public.bank_email_routes%rowtype;result jsonb;previous text;stamp timestamptz;day date;cents bigint;
begin
 select * into route from public.bank_email_routes where recipient=p_route and enabled for share;
 if not found then raise exception 'Unknown route' using errcode='42501';end if;
 if p_event_id is null or p_event_id !~ '^[a-f0-9]{64}$' or p_message_id is null or length(p_message_id)>100 or p_receipt->>'provider' is distinct from 'interbank' or coalesce(p_receipt->>'kind','') not in ('plin','transport_topup') or coalesce(p_receipt->>'operation','') !~ '^[0-9]{6,20}$' then raise exception 'Invalid receipt';end if;
 stamp:=(p_receipt->>'occurredAt')::timestamptz;day:=(p_receipt->>'date')::date;cents:=(p_receipt->>'amount')::bigint;
 if stamp is null or day is null or cents is null or cents not between 1 and 9007199254740991 or day>current_date+1 or stamp>now()+interval '1 day' or (stamp at time zone 'America/Lima')::date<>day then raise exception 'Invalid date or amount';end if;
 perform 1 from public.finance_workspaces where user_id=route.user_id for update;
 if not found then raise exception 'Workspace missing';end if;
 select status into previous from public.bank_email_deliveries where user_id=route.user_id and event_id=p_event_id;
 if found then return jsonb_build_object('status','duplicate');end if;
 perform set_config('request.jwt.claim.sub',route.user_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',route.user_id,'role','authenticated')::text,true);
 if p_receipt->>'kind'='plin' and coalesce((p_receipt->>'transfer')::boolean,false) then
  result:=public.import_bank_transfer_v1(p_event_id,'interbank',route.bcp_account,cents,stamp,day,'Transferencia Interbank → BCP / Yape',false,route.interbank_account);
 else
  result:=public.import_bank_expense_v1(p_event_id,'interbank',route.interbank_account,cents,stamp,day,case when p_receipt->>'kind'='transport_topup' then 'Recarga Metropolitano' else left('Plin a '||coalesce(p_receipt->>'recipient','Destinatario'),160) end,false,case when p_receipt->>'kind'='transport_topup' then 'Transporte' else 'Otros gastos' end);
 end if;
 insert into public.bank_email_deliveries(user_id,event_id,message_id,operation,amount,status)
 values(route.user_id,p_event_id,p_message_id,p_receipt->>'operation',cents,result->>'status');
 return jsonb_build_object('status',result->>'status');
end;$$;
revoke all on function public.receive_bank_email_v1(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.receive_bank_email_v1(text,text,text,jsonb) to service_role;

commit;
