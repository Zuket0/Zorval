-- Edits labels only: preserves amounts, accounts, dates, ordering, debt allocations and receipts.
begin;
create or replace function public.finance_edit_transaction_v1(p_id text,p_description text,p_category text,p_revision bigint)
returns bigint language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();version bigint;record jsonb;group_id text;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_id is null or p_description is null or length(trim(p_description))>160 or p_category is null or length(trim(p_category)) not between 1 and 60 then raise exception 'Invalid labels';end if;
 select revision into version from public.finance_workspaces where user_id=uid for update;
 if not found or p_revision is null or version<>p_revision then raise exception 'Workspace changed in another session' using errcode='40001';end if;
 if not exists(select 1 from public.relational_workspaces where user_id=uid and active) then raise exception 'Relational storage required';end if;
 select data into record from public.transactions where user_id=uid and id=p_id for update;
 if not found then raise exception 'Transaction not found' using errcode='P0002';end if;
 group_id:=record->>'transferGroup';
 update public.transactions set data=data||jsonb_build_object('description',trim(p_description),'category',trim(p_category))
 where user_id=uid and (id=p_id or (group_id is not null and data->>'transferGroup'=group_id));
 update public.finance_workspaces set revision=revision+1 where user_id=uid returning revision into version;
 return version;
end;$$;
revoke all on function public.finance_edit_transaction_v1(text,text,text,bigint) from public,anon,authenticated;
grant execute on function public.finance_edit_transaction_v1(text,text,text,bigint) to authenticated;
notify pgrst,'reload schema';
commit;
