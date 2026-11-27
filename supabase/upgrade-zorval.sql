-- MANUAL UPGRADE: run this file ONCE instead of running 002 and 003 separately.
-- Zorval v2: apply after 202611260001. Entire script is atomic.
begin;
lock table public.finance_workspaces in access exclusive mode;
create table public.finance_workspace_backups (
 user_id uuid primary key, snapshot jsonb not null, revision bigint not null,
 checksum text not null, backed_up_at timestamptz not null default now()
);
alter table public.finance_workspace_backups enable row level security;
alter table public.finance_workspace_backups force row level security;
revoke all on public.finance_workspace_backups from public,anon,authenticated;
insert into public.finance_workspace_backups(user_id,snapshot,revision,checksum)
 select user_id,state,revision,md5(state::text) from public.finance_workspaces;
create table public.relational_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active boolean not null default false, migrated_at timestamptz not null default now()
);
create table public.accounts (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,name text generated always as (data->>'name') stored,kind text generated always as (data->>'kind') stored,bank text generated always as (data->>'bank') stored,initial bigint generated always as ((data->>'initial')::bigint) stored,check(kind in ('cash','bank')),check(initial between 0 and 9007199254740991),primary key(user_id,id));
create table public.debts (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,person text generated always as (data->>'person') stored,kind text generated always as (data->>'kind') stored,amount bigint generated always as ((data->>'amount')::bigint) stored,movement_date date not null,check(kind in ('payable','receivable')),check(amount between 1 and 9007199254740991),primary key(user_id,id));
create table public.transactions (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,account_id text generated always as (data->>'account') stored,type text generated always as (data->>'type') stored,amount bigint generated always as ((data->>'amount')::bigint) stored,category text generated always as (data->>'category') stored,description text generated always as (data->>'description') stored,created bigint generated always as ((data->>'created')::bigint) stored,movement_date date not null,sort_key numeric not null default 0,allocations_present boolean not null default false,check(type in ('income','expense')),check(amount between 1 and 9007199254740991),foreign key(user_id,account_id) references public.accounts(user_id,id) deferrable initially deferred,primary key(user_id,id));
create table public.fixed_movements (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,name text generated always as (data->>'name') stored,type text generated always as (data->>'type') stored,category text generated always as (data->>'category') stored,check(type in ('income','expense')),primary key(user_id,id));
create table public.goals (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,name text generated always as (data->>'name') stored,cost bigint generated always as ((data->>'cost')::bigint) stored,store_url text generated always as (data->>'url') stored,image_path text,legacy_image text,check(cost between 1 and 9007199254740991),check(store_url is null or store_url='' or store_url ~* '^https?://'),check(image_path is null or image_path ~ ('^'||user_id::text||'/[a-f0-9-]+[.](jpg|jpeg|png|webp)$')),primary key(user_id,id));
create table public.simulation_movements (user_id uuid not null references auth.users(id) on delete cascade, data jsonb not null check(jsonb_typeof(data)='object'), id text generated always as(data->>'id') stored, position integer not null default 0,type text generated always as (data->>'type') stored,amount bigint generated always as ((data->>'amount')::bigint) stored,check(type in ('income','expense')),check(amount between 1 and 9007199254740991),primary key(user_id,id));

create index transactions_history_idx on public.transactions(user_id,movement_date desc,sort_key desc,id);
create index transactions_account_idx on public.transactions(user_id,account_id);
create index transactions_report_idx on public.transactions(user_id,type,movement_date);
create table public.debt_payments (
 user_id uuid not null,transaction_id text not null,debt_id text not null,amount bigint not null check(amount between 1 and 9007199254740991),position integer not null,data jsonb not null,
 primary key(user_id,transaction_id,debt_id),
 foreign key(user_id,transaction_id) references public.transactions(user_id,id) on delete cascade,
 foreign key(user_id,debt_id) references public.debts(user_id,id) deferrable initially deferred
);
alter table public.debt_payments add constraint payment_data_amount check(jsonb_typeof(data->'amount')='number');
create index debt_payments_debt_idx on public.debt_payments(user_id,debt_id);
create table public.fixed_movement_parts (
 user_id uuid not null,movement_id text not null,position integer not null check(position between 0 and 1),amount bigint not null check(amount between 1 and 9007199254740991),data jsonb not null,
 primary key(user_id,movement_id,position),foreign key(user_id,movement_id) references public.fixed_movements(user_id,id) on delete cascade
);
alter table public.accounts alter column name set not null;
alter table public.accounts alter column kind set not null;
alter table public.accounts alter column initial set not null;
alter table public.debts alter column person set not null;
alter table public.debts alter column kind set not null;
alter table public.debts alter column amount set not null;
alter table public.transactions alter column account_id set not null;
alter table public.transactions alter column type set not null;
alter table public.transactions alter column amount set not null;
alter table public.transactions alter column category set not null;
alter table public.transactions alter column description set not null;
alter table public.fixed_movements alter column name set not null;
alter table public.fixed_movements alter column type set not null;
alter table public.fixed_movements alter column category set not null;
alter table public.goals alter column name set not null;
alter table public.goals alter column cost set not null;
alter table public.goals alter column store_url set not null;
alter table public.simulation_movements alter column type set not null;
alter table public.simulation_movements alter column amount set not null;
alter table public.accounts add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.accounts add constraint name_type check(jsonb_typeof(data->'name')='string');
alter table public.accounts add constraint name_not_blank check(length(trim(name))>0);
alter table public.accounts add constraint kind_type check(jsonb_typeof(data->'kind')='string');
alter table public.accounts add constraint initial_type check(jsonb_typeof(data->'initial')='number');
alter table public.debts add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.debts add constraint person_type check(jsonb_typeof(data->'person')='string');
alter table public.debts add constraint person_not_blank check(length(trim(person))>0);
alter table public.debts add constraint kind_type check(jsonb_typeof(data->'kind')='string');
alter table public.debts add constraint amount_type check(jsonb_typeof(data->'amount')='number');
alter table public.transactions add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.transactions add constraint account_id_type check(jsonb_typeof(data->'account')='string');
alter table public.transactions add constraint type_type check(jsonb_typeof(data->'type')='string');
alter table public.transactions add constraint amount_type check(jsonb_typeof(data->'amount')='number');
alter table public.transactions add constraint category_type check(jsonb_typeof(data->'category')='string');
alter table public.transactions add constraint description_type check(jsonb_typeof(data->'description')='string');
alter table public.fixed_movements add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.fixed_movements add constraint name_type check(jsonb_typeof(data->'name')='string');
alter table public.fixed_movements add constraint name_not_blank check(length(trim(name))>0);
alter table public.fixed_movements add constraint type_type check(jsonb_typeof(data->'type')='string');
alter table public.fixed_movements add constraint category_type check(jsonb_typeof(data->'category')='string');
alter table public.goals add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.goals add constraint name_type check(jsonb_typeof(data->'name')='string');
alter table public.goals add constraint name_not_blank check(length(trim(name))>0);
alter table public.goals add constraint cost_type check(jsonb_typeof(data->'cost')='number');
alter table public.simulation_movements add constraint record_id_type check(jsonb_typeof(data->'id')='string');
alter table public.simulation_movements add constraint type_type check(jsonb_typeof(data->'type')='string');
alter table public.simulation_movements add constraint amount_type check(jsonb_typeof(data->'amount')='number');

alter table public.relational_workspaces enable row level security;
alter table public.relational_workspaces force row level security;
revoke all on public.relational_workspaces from public,anon,authenticated;
grant select on public.relational_workspaces to authenticated;
create policy own_rows on public.relational_workspaces for select to authenticated using ((select auth.uid())=user_id);

alter table public.accounts enable row level security;
alter table public.accounts force row level security;
revoke all on public.accounts from public,anon,authenticated;
grant select on public.accounts to authenticated;
create policy own_rows on public.accounts for select to authenticated using ((select auth.uid())=user_id);

alter table public.debts enable row level security;
alter table public.debts force row level security;
revoke all on public.debts from public,anon,authenticated;
grant select on public.debts to authenticated;
create policy own_rows on public.debts for select to authenticated using ((select auth.uid())=user_id);

alter table public.transactions enable row level security;
alter table public.transactions force row level security;
revoke all on public.transactions from public,anon,authenticated;
grant select on public.transactions to authenticated;
create policy own_rows on public.transactions for select to authenticated using ((select auth.uid())=user_id);

alter table public.fixed_movements enable row level security;
alter table public.fixed_movements force row level security;
revoke all on public.fixed_movements from public,anon,authenticated;
grant select on public.fixed_movements to authenticated;
create policy own_rows on public.fixed_movements for select to authenticated using ((select auth.uid())=user_id);

alter table public.goals enable row level security;
alter table public.goals force row level security;
revoke all on public.goals from public,anon,authenticated;
grant select on public.goals to authenticated;
create policy own_rows on public.goals for select to authenticated using ((select auth.uid())=user_id);

alter table public.simulation_movements enable row level security;
alter table public.simulation_movements force row level security;
revoke all on public.simulation_movements from public,anon,authenticated;
grant select on public.simulation_movements to authenticated;
create policy own_rows on public.simulation_movements for select to authenticated using ((select auth.uid())=user_id);

alter table public.debt_payments enable row level security;
alter table public.debt_payments force row level security;
revoke all on public.debt_payments from public,anon,authenticated;
grant select on public.debt_payments to authenticated;
create policy own_rows on public.debt_payments for select to authenticated using ((select auth.uid())=user_id);

alter table public.fixed_movement_parts enable row level security;
alter table public.fixed_movement_parts force row level security;
revoke all on public.fixed_movement_parts from public,anon,authenticated;
grant select on public.fixed_movement_parts to authenticated;
create policy own_rows on public.fixed_movement_parts for select to authenticated using ((select auth.uid())=user_id);

alter table public.fixed_movement_parts add constraint part_data_amount check(jsonb_typeof(data->'amount')='number');
alter table public.debts add constraint debt_description check(coalesce(jsonb_typeof(data->'description')='string',false));
alter table public.simulation_movements add constraint simulation_description check(coalesce(jsonb_typeof(data->'description')='string' and length(trim(data->>'description'))>0,false));
-- Individual records retain original optional properties in data, with typed indexed columns.
-- Writes are only exposed via authenticated RPCs, never direct table grants.
create function public._finance_apply(uid uuid,changes jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare e jsonb;p jsonb;n integer;
begin
 if jsonb_typeof(changes)<>'object' then raise exception 'Invalid changes'; end if;
delete from public.transactions where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'transactions'->'delete','[]')));
delete from public.debts where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'debts'->'delete','[]')));
delete from public.fixed_movements where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'fixedMovements'->'delete','[]')));
delete from public.goals where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'goals'->'delete','[]')));
delete from public.simulation_movements where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'simulation'->'delete','[]')));
delete from public.accounts where user_id=uid and id in(select jsonb_array_elements_text(coalesce(changes->'accounts'->'delete','[]')));

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'accounts'->'upsert','[]'))) then raise exception 'Duplicate IDs: accounts'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'accounts'->'upsert','[]')) loop
insert into public.accounts(user_id,data,position) values(uid,e-'_position',coalesce((e->>'_position')::integer,0)) on conflict(user_id,id) do update set data=excluded.data,position=excluded.position;
end loop;

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'debts'->'upsert','[]'))) then raise exception 'Duplicate IDs: debts'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'debts'->'upsert','[]')) loop
insert into public.debts(user_id,data,position,movement_date) values(uid,e-'_position',coalesce((e->>'_position')::integer,0),(e->>'date')::date) on conflict(user_id,id) do update set data=excluded.data,position=excluded.position,movement_date=excluded.movement_date;
end loop;

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'fixedMovements'->'upsert','[]'))) then raise exception 'Duplicate IDs: fixedMovements'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'fixedMovements'->'upsert','[]')) loop
insert into public.fixed_movements(user_id,data,position) values(uid,e-array['_position','parts'],coalesce((e->>'_position')::integer,0)) on conflict(user_id,id) do update set data=excluded.data,position=excluded.position;

   if coalesce(jsonb_array_length(e->'parts'),0) not between 1 and 2 then raise exception 'Invalid monthly parts'; end if;
   delete from public.fixed_movement_parts where user_id=uid and movement_id=e->>'id';n:=0;
   for p in select value from jsonb_array_elements(e->'parts') loop
    insert into public.fixed_movement_parts values(uid,e->>'id',n,(p->>'amount')::bigint,p);n:=n+1;
   end loop;
end loop;

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'goals'->'upsert','[]'))) then raise exception 'Duplicate IDs: goals'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'goals'->'upsert','[]')) loop
insert into public.goals(user_id,data,position,image_path,legacy_image) values(uid,e-array['_position','image','imagePath'],coalesce((e->>'_position')::integer,0),nullif(e->>'imagePath',''),case when e?'image' then e->>'image' else null end) on conflict(user_id,id) do update set data=excluded.data,position=excluded.position,image_path=excluded.image_path,legacy_image=excluded.legacy_image;
end loop;

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'simulation'->'upsert','[]'))) then raise exception 'Duplicate IDs: simulation'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'simulation'->'upsert','[]')) loop
insert into public.simulation_movements(user_id,data,position) values(uid,e-'_position',coalesce((e->>'_position')::integer,0)) on conflict(user_id,id) do update set data=excluded.data,position=excluded.position;
end loop;

 if (select count(*)<>count(distinct value->>'id') from jsonb_array_elements(coalesce(changes->'transactions'->'upsert','[]'))) then raise exception 'Duplicate IDs: transactions'; end if;
 for e in select value from jsonb_array_elements(coalesce(changes->'transactions'->'upsert','[]')) loop
insert into public.transactions(user_id,data,position,movement_date,allocations_present) values(uid,e-array['_position','debtAllocations'],coalesce((e->>'_position')::integer,0),(e->>'date')::date,e?'debtAllocations') on conflict(user_id,id) do update set data=excluded.data,position=excluded.position,movement_date=excluded.movement_date,allocations_present=excluded.allocations_present;

   update public.transactions set sort_key=coalesce((select max(sort_key) from public.transactions where user_id=uid and movement_date=(e->>'date')::date),0)+1024 where user_id=uid and id=e->>'id' and sort_key=0;
   delete from public.debt_payments where user_id=uid and transaction_id=e->>'id';n:=0;
   for p in select value from jsonb_array_elements(coalesce(e->'debtAllocations','[]')) loop
    insert into public.debt_payments values(uid,e->>'id',p->>'debtId',(p->>'amount')::bigint,n,p);n:=n+1;
   end loop;
end loop;

 if exists(select 1 from public.debts d join public.debt_payments p on (p.user_id,p.debt_id)=(d.user_id,d.id) where d.user_id=uid group by d.id,d.amount having sum(p.amount)>d.amount) then raise exception 'Payment exceeds debt'; end if;
 if exists(select 1 from public.transactions t join public.debt_payments p on (p.user_id,p.transaction_id)=(t.user_id,t.id) where t.user_id=uid group by t.id,t.amount having sum(p.amount)<>t.amount) then raise exception 'Payment allocation mismatch'; end if;
 if exists(select 1 from public.debt_payments p join public.debts d on (d.user_id,d.id)=(p.user_id,p.debt_id) join public.transactions t on (t.user_id,t.id)=(p.user_id,p.transaction_id) where p.user_id=uid and ((d.kind='receivable')<>(t.type='income') or t.movement_date<d.movement_date)) then raise exception 'Invalid debt payment'; end if;
end; $$;
revoke all on function public._finance_apply(uuid,jsonb) from public,anon,authenticated;

create function public._finance_transaction(uid uuid,tid text) returns jsonb
language sql stable security invoker set search_path='' as $$
 select t.data || case when allocations_present then jsonb_build_object('debtAllocations',coalesce((select jsonb_agg(p.data order by p.position) from public.debt_payments p where p.user_id=uid and p.transaction_id=t.id),'[]')) else '{}'::jsonb end from public.transactions t where t.user_id=uid and t.id=tid;
$$;
revoke all on function public._finance_transaction(uuid,text) from public,anon,authenticated;

create function public._finance_state(uid uuid,include_transactions boolean default true) returns jsonb
language sql stable security invoker set search_path='' as $$
select jsonb_build_object(
 'accounts',coalesce((select jsonb_agg(data order by position,id) from public.accounts where user_id=uid),'[]'),
 'transactions',case when include_transactions then coalesce((select jsonb_agg(public._finance_transaction(uid,id) order by position,id) from public.transactions where user_id=uid),'[]') else '[]'::jsonb end,
 'debts',coalesce((select jsonb_agg(data order by position,id) from public.debts where user_id=uid),'[]'),
 'fixedMovements',coalesce((select jsonb_agg(f.data||jsonb_build_object('parts',(select jsonb_agg(p.data order by p.position) from public.fixed_movement_parts p where p.user_id=uid and p.movement_id=f.id)) order by f.position,f.id) from public.fixed_movements f where user_id=uid),'[]'),
 'goals',coalesce((select jsonb_agg(data||case when legacy_image is null then '{}'::jsonb else jsonb_build_object('image',legacy_image) end||case when image_path is null then '{}'::jsonb else jsonb_build_object('imagePath',image_path) end order by position,id) from public.goals where user_id=uid),'[]'),
 'simulation',coalesce((select jsonb_agg(data order by position,id) from public.simulation_movements where user_id=uid),'[]'),
 'transactionOrder',case when include_transactions then coalesce((select jsonb_agg(id order by movement_date desc,sort_key desc,id) from public.transactions where user_id=uid),'[]') else '[]'::jsonb end);
$$;
revoke all on function public._finance_state(uuid,boolean) from public,anon,authenticated;

create function public._finance_import(uid uuid,snapshot jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare changes jsonb:='{}';key text;tab text;ids jsonb;
begin
 for key,tab in select * from (values ('accounts','accounts'),('transactions','transactions'),('debts','debts'),('fixedMovements','fixed_movements'),('goals','goals'),('simulation','simulation_movements')) as mapping(k,t) loop
  execute format('select coalesce(jsonb_agg(id),''[]'') from public.%I where user_id=$1 and not exists(select 1 from jsonb_array_elements($2) x where x->>''id''=id)',tab) into ids using uid,coalesce(snapshot->key,'[]');
  changes:=changes||jsonb_build_object(key,jsonb_build_object('delete',ids,'upsert',coalesce((select jsonb_agg(value||jsonb_build_object('_position',ordinality-1)) from jsonb_array_elements(coalesce(snapshot->key,'[]')) with ordinality),'[]')));
 end loop;
 perform public._finance_apply(uid,changes);
 with ranked as (
  select t.id,row_number() over(partition by t.movement_date order by case when o.ordinality is null then 0 else 1 end,o.ordinality asc nulls last,t.created desc nulls last,t.position,t.id) as rn
  from public.transactions t left join jsonb_array_elements_text(coalesce(snapshot->'transactionOrder','[]')) with ordinality o on o.value=t.id where t.user_id=uid
 ) update public.transactions t set sort_key=-ranked.rn*1024 from ranked where t.user_id=uid and t.id=ranked.id;
end; $$;
revoke all on function public._finance_import(uuid,jsonb) from public,anon,authenticated;

do $$
declare w record;key text;rebuilt jsonb;e jsonb;actual jsonb;by_id jsonb;
begin
 for w in select * from public.finance_workspaces loop
  insert into public.relational_workspaces(user_id) values(w.user_id);
  perform public._finance_import(w.user_id,w.state);rebuilt:=public._finance_state(w.user_id,true);
  foreach key in array array['accounts','transactions','debts','fixedMovements','goals','simulation'] loop
   if jsonb_array_length(coalesce(w.state->key,'[]'))<>jsonb_array_length(rebuilt->key) then raise exception 'Migration count mismatch: %',key; end if;
   select jsonb_object_agg(value->>'id',value) into by_id from jsonb_array_elements(rebuilt->key);
   for e in select value from jsonb_array_elements(coalesce(w.state->key,'[]')) loop
    actual:=by_id->(e->>'id');
    if actual is distinct from e then raise exception 'Migration content mismatch: % record %',key,e->>'id'; end if;
   end loop;
  end loop;
 end loop;
end; $$;

create function public._finance_legacy_bridge() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  insert into public.relational_workspaces(user_id) values(new.user_id) on conflict do nothing;
  perform public._finance_import(new.user_id,new.state);
 elsif new.state is distinct from old.state then
  if exists(select 1 from public.relational_workspaces where user_id=new.user_id and active) then raise exception 'Refresh Zorval: relational storage is active' using errcode='40001';end if;
  perform public._finance_import(new.user_id,new.state);
 end if;return new;
end; $$;
revoke all on function public._finance_legacy_bridge() from public,anon,authenticated;
create trigger finance_legacy_bridge after insert or update of state on public.finance_workspaces for each row execute function public._finance_legacy_bridge();

create function public.finance_bootstrap_v2() returns jsonb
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
 'monthly',coalesce((select jsonb_agg(jsonb_build_object('month',period_month,'type',type,'amount',amount)) from (select to_char(movement_date,'YYYY-MM') as period_month,type,sum(amount) amount from public.transactions where user_id=uid group by 1,2) m),'[]'),
 'transactionCount',(select count(*) from public.transactions where user_id=uid)));
end; $$;

create function public.finance_history_v2(p_page integer default 1,p_size integer default 15,p_search text default '',p_type text default 'all') returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();total bigint;result jsonb;offset_rows integer;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_page<1 or p_size not between 1 and 100 or p_type not in ('all','income','expense') then raise exception 'Invalid pagination';end if;
 select count(*) into total from public.transactions t join public.accounts a on (a.user_id,a.id)=(t.user_id,t.account_id) where t.user_id=uid and (p_type='all' or t.type=p_type) and strpos(lower(concat_ws(' ',t.description,t.category,a.name)),lower(p_search))>0;
 offset_rows:=(least(p_page,greatest(1,ceil(total::numeric/p_size)::integer))-1)*p_size;
 select coalesce(jsonb_agg(public._finance_transaction(uid,id) order by movement_date desc,sort_key desc,id),'[]') into result from (select t.* from public.transactions t join public.accounts a on (a.user_id,a.id)=(t.user_id,t.account_id) where t.user_id=uid and (p_type='all' or t.type=p_type) and strpos(lower(concat_ws(' ',t.description,t.category,a.name)),lower(p_search))>0 order by t.movement_date desc,t.sort_key desc,t.id limit p_size offset offset_rows) page;
 return jsonb_build_object('rows',result,'total',total,'page',offset_rows/p_size+1);
end; $$;

create function public.finance_report_v2(p_year integer,p_month integer default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();summary jsonb;categories jsonb;monthly jsonb;yearly jsonb;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if p_year not between 1 and 9999 or (p_month is not null and p_month not between 1 and 12) then raise exception 'Invalid period';end if;
 select jsonb_build_object('income',coalesce(sum(amount) filter(where type='income'),0),'expenses',coalesce(sum(amount) filter(where type='expense'),0),'net',coalesce(sum(case when type='income' then amount else -amount end),0),'count',count(*)) into summary from public.transactions where user_id=uid and movement_date>=make_date(p_year,coalesce(p_month,1),1) and movement_date<(make_date(p_year,coalesce(p_month,1),1)+case when p_month is null then interval '1 year' else interval '1 month' end);
 select coalesce(jsonb_agg(jsonb_build_object('name',category,'amount',amount) order by amount desc,category),'[]') into categories from (select category,sum(amount) amount from public.transactions where user_id=uid and type='expense' and extract(year from movement_date)=p_year and (p_month is null or extract(month from movement_date)=p_month) group by category) c;
 select coalesce(jsonb_agg(jsonb_build_object('month',period_month,'income',income,'expenses',expenses) order by period_month),'[]') into monthly from (select extract(month from movement_date)::integer as period_month,coalesce(sum(amount) filter(where type='income'),0) income,coalesce(sum(amount) filter(where type='expense'),0) expenses from public.transactions where user_id=uid and movement_date>=make_date(p_year,1,1) and movement_date<make_date(p_year,1,1)+interval '1 year' group by 1) m;
 select coalesce(jsonb_agg(jsonb_build_object('year',period_year,'income',income,'expenses',expenses) order by period_year),'[]') into yearly from (select extract(year from movement_date)::integer as period_year,coalesce(sum(amount) filter(where type='income'),0) income,coalesce(sum(amount) filter(where type='expense'),0) expenses from public.transactions where user_id=uid group by 1) y;
 return jsonb_build_object('summary',summary||jsonb_build_object('categories',categories),'monthly',monthly,'yearly',yearly);
end; $$;

create function public.finance_save_v2(p_changes jsonb,p_revision bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();version bigint;c jsonb;source_date date;dest_date date;ids text[];source text;target text;idx integer;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 select revision into version from public.finance_workspaces where user_id=uid for update;
 if not found or version<>p_revision or p_revision is null then raise exception 'Workspace changed in another session' using errcode='40001';end if;
 if not exists(select 1 from public.relational_workspaces where user_id=uid and active) then raise exception 'Activate relational storage first';end if;
 perform public._finance_apply(uid,p_changes);
 for c in select value from jsonb_array_elements(coalesce(p_changes->'reorder','[]')) loop
  source:=c->>'id';target:=c->>'target';
  select movement_date into source_date from public.transactions where user_id=uid and id=source;
  select movement_date into dest_date from public.transactions where user_id=uid and id=target;
  if source_date is null or dest_date is distinct from source_date then raise exception 'Reorder requires the same date';end if;
  select array_agg(id order by sort_key desc,id) into ids from public.transactions where user_id=uid and movement_date=source_date and id<>source;
  idx:=array_position(ids,target);if idx is null then raise exception 'Invalid reorder target';end if;
  if coalesce((c->>'after')::boolean,false) then idx:=idx+1;end if;
  ids:=coalesce(ids[1:idx-1],'{}')||array[source]||coalesce(ids[idx:cardinality(ids)],'{}');
  update public.transactions t set sort_key=-n.ordinality*1024 from unnest(ids) with ordinality n(id,ordinality) where t.user_id=uid and t.id=n.id;
 end loop;
 update public.finance_workspaces set revision=revision+1 where user_id=uid returning revision into version;return version;
end; $$;

create function public.finance_replace_v2(p_state jsonb,p_revision bigint) returns bigint
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();v bigint;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 select revision into v from public.finance_workspaces where user_id=uid for update;
 if not found or v<>p_revision or p_revision is null then raise exception 'Workspace changed in another session' using errcode='40001';end if;
 if not exists(select 1 from public.relational_workspaces where user_id=uid and active) then raise exception 'Activate relational storage first';end if;
 perform public._finance_import(uid,p_state);
 update public.finance_workspaces set revision=revision+1 where user_id=uid returning revision into v;return v;
end; $$;

create function public.finance_export_v2() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 return public._finance_state(auth.uid(),true);
end; $$;

create function public.finance_migrate_image_v2(p_user uuid,p_goal text,p_path text,p_checksum text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.finance_workspaces where user_id=p_user for update;
 update public.goals set image_path=p_path,legacy_image=null where user_id=p_user and id=p_goal and legacy_image is not null and md5(legacy_image)=p_checksum;
 if not found then return false;end if;
 update public.finance_workspaces set revision=revision+1 where user_id=p_user;return true;
end; $$;
revoke all on function public.finance_migrate_image_v2(uuid,text,text,text) from public,anon,authenticated;
revoke all on function public.finance_bootstrap_v2() from public,anon,authenticated;
grant execute on function public.finance_bootstrap_v2() to authenticated;
revoke all on function public.finance_history_v2(integer,integer,text,text) from public,anon,authenticated;
grant execute on function public.finance_history_v2(integer,integer,text,text) to authenticated;
revoke all on function public.finance_report_v2(integer,integer) from public,anon,authenticated;
grant execute on function public.finance_report_v2(integer,integer) to authenticated;
revoke all on function public.finance_save_v2(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.finance_save_v2(jsonb,bigint) to authenticated;
revoke all on function public.finance_export_v2() from public,anon,authenticated;
grant execute on function public.finance_export_v2() to authenticated;
revoke all on function public.finance_replace_v2(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.finance_replace_v2(jsonb,bigint) to authenticated;

do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant select on public.goals,public.finance_workspace_backups,public.finance_workspaces to service_role;
  grant execute on function public.finance_migrate_image_v2(uuid,text,text,text) to service_role;
 end if;
end $$;
comment on table public.finance_workspace_backups is 'Pre-v2 snapshot. Keep until independent backups and migration verification are complete.';
notify pgrst, 'reload schema';
comment on column public.transactions.data is 'One transaction only; typed generated columns support relations, indexes and reporting. Never a whole workspace.';
-- Apply after 202611270002. Supabase Storage must be enabled (default).

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('goal-images','goal-images',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy zorval_goal_images_read on storage.objects for select to authenticated
using(bucket_id='goal-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy zorval_goal_images_insert on storage.objects for insert to authenticated
with check(bucket_id='goal-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- No overwrite/delete policy: existing referenced images cannot be accidentally replaced.
-- Unreferenced uploads may be cleaned up by an administrator after a retention period.


commit;
