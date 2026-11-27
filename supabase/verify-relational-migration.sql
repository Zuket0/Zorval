-- Read-only verification for the Supabase SQL Editor (administrator).
select w.user_id,w.active,w.migrated_at,
 (select count(*) from public.accounts a where a.user_id=w.user_id) accounts,
 (select count(*) from public.transactions t where t.user_id=w.user_id) transactions,
 (select count(*) from public.debts d where d.user_id=w.user_id) debts,
 (select count(*) from public.debt_payments p where p.user_id=w.user_id) debt_payments,
 (select count(*) from public.goals g where g.user_id=w.user_id) goals,
 (select count(*) from public.goals g where g.user_id=w.user_id and g.legacy_image like 'data:image/%') images_pending,
 (select coalesce(sum(initial),0) from public.accounts a where a.user_id=w.user_id)
  +(select coalesce(sum(case when type='income' then amount else -amount end),0) from public.transactions t where t.user_id=w.user_id) balance_cents,
 b.checksum=md5(b.snapshot::text) backup_checksum_ok
from public.relational_workspaces w left join public.finance_workspace_backups b using(user_id)
order by w.user_id;

select schemaname,tablename,policyname,roles,cmd from pg_policies
where schemaname='public' and tablename in ('accounts','transactions','debts','debt_payments','fixed_movements','fixed_movement_parts','goals','simulation_movements')
order by tablename;
