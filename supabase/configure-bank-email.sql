-- Run AFTER migration 008, in SQL Editor as the project administrator.
-- This enables only the existing owner's forwarding address, not arbitrary senders.
begin;
do $$
declare uid uuid;owners integer;
begin
 select count(distinct user_id) into owners from public.accounts where id='834ae30f-0b10-4b9d-a885-4669be7ea241';
 if owners<>1 then raise exception 'Cannot identify the unique Interbank owner';end if;
 select user_id into uid from public.accounts where id='834ae30f-0b10-4b9d-a885-4669be7ea241' and data->>'bank'='interbank';
 if uid is null then raise exception 'Interbank account does not match';end if;
 if not exists(select 1 from public.accounts where user_id=uid and id='bf6684a1-d690-46a7-bed8-a2ca36311323' and data->>'bank'='bcp') then raise exception 'BCP account does not match';end if;
 insert into public.bank_email_routes(recipient,user_id,forwarder,owner_name,interbank_account,bcp_account,enabled)
 values('zorval-62f174ae1cab854aa4e66555@estutalo.resend.app',uid,'juancarloszk1804@hotmail.com','Juan Carlos Chavez Espinoza','834ae30f-0b10-4b9d-a885-4669be7ea241','bf6684a1-d690-46a7-bed8-a2ca36311323',true)
 on conflict(recipient) do update set forwarder=excluded.forwarder,owner_name=excluded.owner_name,enabled=true
 where public.bank_email_routes.user_id=excluded.user_id;
end;$$;
commit;
