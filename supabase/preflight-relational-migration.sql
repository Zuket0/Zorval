-- Read-only: run BEFORE upgrade-zorval.sql in the Supabase SQL Editor.
select count(*) as users_to_migrate,
 coalesce(sum(pg_column_size(state)),0) as current_workspace_storage_bytes,
 coalesce(sum(octet_length(state::text)),0) as logical_snapshot_bytes,
 pg_database_size(current_database()) as current_database_bytes
from public.finance_workspaces;

select user_id,revision,
 jsonb_array_length(state->'accounts') accounts,
 jsonb_array_length(state->'transactions') transactions,
 jsonb_array_length(state->'debts') debts,
 jsonb_array_length(state->'goals') goals,
 (select count(*) from jsonb_array_elements(state->'goals') g where g->>'image' like 'data:image/%') embedded_images
from public.finance_workspaces order by user_id;
