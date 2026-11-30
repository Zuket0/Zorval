-- Separates loan principal from earned income/spending. Preserves every balance and debt.
begin;
create or replace function public.finance_bootstrap_v2() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();version bigint;result jsonb;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 insert into public.finance_workspaces(user_id) values(uid) on conflict do nothing;
 select revision into version from public.finance_workspaces where user_id=uid for share;
 update public.relational_workspaces set active=true where user_id=uid;
 result:=public._finance_state(uid,false);
 result:=jsonb_set(result,'{debts}',coalesce((select jsonb_agg(d||jsonb_build_object('_paid',coalesce((select sum(amount) from public.debt_payments where user_id=uid and debt_id=d->>'id'),0))) from jsonb_array_elements(result->'debts') d),'[]'));
 return jsonb_build_object('revision',version,'state',result,'ledger',jsonb_build_object(
 'netByAccount',coalesce((select jsonb_object_agg(account_id,net) from (select account_id,sum(case when type='income' then amount else -amount end) net from public.transactions where user_id=uid group by account_id) n),'{}'),
 'monthly',coalesce((select jsonb_agg(jsonb_build_object('month',period_month,'type',type,'amount',amount)) from (select to_char(movement_date,'YYYY-MM') as period_month,type,sum(amount) amount from public.transactions where user_id=uid and not(data ? 'transferGroup') and coalesce(data->>'financialClass','ordinary')<>'loan_principal' and not allocations_present group by 1,2) m),'[]'),
 'transactionCount',(select count(*) from public.transactions where user_id=uid and coalesce(data->>'transferLeg','')<>'destination')));
end; $$;

create or replace function public.finance_report_v2(p_year integer,p_month integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();summary jsonb;categories jsonb;monthly jsonb;yearly jsonb;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_year not between 1 and 9999 or (p_month is not null and p_month not between 1 and 12) then raise exception 'Invalid period';end if;
 select jsonb_build_object('income',coalesce(sum(amount) filter(where type='income'),0),'expenses',coalesce(sum(amount) filter(where type='expense'),0),'net',coalesce(sum(case when type='income' then amount else -amount end),0),'count',count(*)) into summary from public.transactions where user_id=uid and not(data ? 'transferGroup') and coalesce(data->>'financialClass','ordinary')<>'loan_principal' and not allocations_present and movement_date>=make_date(p_year,coalesce(p_month,1),1) and movement_date<(make_date(p_year,coalesce(p_month,1),1)+case when p_month is null then interval '1 year' else interval '1 month' end);
 select coalesce(jsonb_agg(jsonb_build_object('name',category,'amount',amount) order by amount desc,category),'[]') into categories from (select category,sum(amount) amount from public.transactions where user_id=uid and not(data ? 'transferGroup') and coalesce(data->>'financialClass','ordinary')<>'loan_principal' and not allocations_present and type='expense' and extract(year from movement_date)=p_year and (p_month is null or extract(month from movement_date)=p_month) group by category) c;
 select coalesce(jsonb_agg(jsonb_build_object('month',period_month,'income',income,'expenses',expenses) order by period_month),'[]') into monthly from (select extract(month from movement_date)::integer as period_month,coalesce(sum(amount) filter(where type='income'),0) income,coalesce(sum(amount) filter(where type='expense'),0) expenses from public.transactions where user_id=uid and not(data ? 'transferGroup') and coalesce(data->>'financialClass','ordinary')<>'loan_principal' and not allocations_present and movement_date>=make_date(p_year,1,1) and movement_date<make_date(p_year,1,1)+interval '1 year' group by 1) m;
 select coalesce(jsonb_agg(jsonb_build_object('year',period_year,'income',income,'expenses',expenses) order by period_year),'[]') into yearly from (select extract(year from movement_date)::integer as period_year,coalesce(sum(amount) filter(where type='income'),0) income,coalesce(sum(amount) filter(where type='expense'),0) expenses from public.transactions where user_id=uid and not(data ? 'transferGroup') and coalesce(data->>'financialClass','ordinary')<>'loan_principal' and not allocations_present group by 1) y;
 return jsonb_build_object('summary',summary||jsonb_build_object('categories',categories),'monthly',monthly,'yearly',yearly);
end; $$;

create or replace function public.finance_edit_transaction_v2(p_id text,p_description text,p_category text,p_revision bigint,p_financial_class text)
returns bigint language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();version bigint;record jsonb;group_id text;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_id is null or p_description is null or length(trim(p_description))>160 or p_category is null or length(trim(p_category)) not between 1 and 60 then raise exception 'Invalid labels';end if;
 if p_financial_class is null or p_financial_class not in ('ordinary','loan_principal') then raise exception 'Invalid financial class';end if;
 select revision into version from public.finance_workspaces where user_id=uid for update;
 if not found or p_revision is null or version<>p_revision then raise exception 'Workspace changed in another session' using errcode='40001';end if;
 if not exists(select 1 from public.relational_workspaces where user_id=uid and active) then raise exception 'Relational storage required';end if;
 select data into record from public.transactions where user_id=uid and id=p_id for update;
 if not found then raise exception 'Transaction not found' using errcode='P0002';end if;
 group_id:=record->>'transferGroup';
 if (group_id is not null or exists(select 1 from public.debt_payments where user_id=uid and transaction_id=p_id)) and p_financial_class='loan_principal' then raise exception 'Movement already classified';end if;
 update public.transactions set data=data||jsonb_build_object('description',trim(p_description),'category',trim(p_category),'financialClass',p_financial_class)
 where user_id=uid and (id=p_id or (group_id is not null and data->>'transferGroup'=group_id));
 update public.finance_workspaces set revision=revision+1 where user_id=uid returning revision into version;
 return version;
end;$$;
revoke all on function public.finance_edit_transaction_v2(text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.finance_edit_transaction_v2(text,text,text,bigint,text) to authenticated;

notify pgrst,'reload schema';
commit;
