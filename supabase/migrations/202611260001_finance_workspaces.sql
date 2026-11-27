-- Run once in the SQL Editor of the Zorval Supabase project.
begin;

create table public.finance_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{"accounts":[{"id":"cash","name":"Efectivo","kind":"cash","initial":0}],"transactions":[],"fixedMovements":[],"debts":[],"simulation":[],"goals":[],"transactionOrder":[]}'::jsonb,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  constraint workspace_shape check (
    jsonb_typeof(state) = 'object'
    and state ?& array['accounts','transactions','fixedMovements','debts','simulation','goals','transactionOrder']
    and jsonb_typeof(state->'accounts') = 'array'
    and jsonb_typeof(state->'transactions') = 'array'
    and jsonb_typeof(state->'fixedMovements') = 'array'
    and jsonb_typeof(state->'debts') = 'array'
    and jsonb_typeof(state->'simulation') = 'array'
    and jsonb_typeof(state->'goals') = 'array'
    and jsonb_typeof(state->'transactionOrder') = 'array'
    and octet_length(state::text) <= 8388608
  )
);

alter table public.finance_workspaces enable row level security;
alter table public.finance_workspaces force row level security;
revoke all on public.finance_workspaces from public, anon, authenticated;
grant select on public.finance_workspaces to authenticated;
grant insert (user_id) on public.finance_workspaces to authenticated;
grant update (state, revision, updated_at) on public.finance_workspaces to authenticated;

create policy workspace_read_own on public.finance_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
create policy workspace_create_own on public.finance_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy workspace_update_own on public.finance_workspaces
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.check_workspace_revision()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.revision <> old.revision + 1 then
    raise exception 'Invalid workspace revision' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_workspace_revision() from public, anon, authenticated;
create trigger workspace_revision before update on public.finance_workspaces
  for each row execute function public.check_workspace_revision();

create function public.save_finance_workspace(p_state jsonb, p_revision bigint)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare next_revision bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  update public.finance_workspaces
    set state = p_state, revision = revision + 1
    where user_id = auth.uid() and revision = p_revision
    returning revision into next_revision;
  if not found then
    raise exception 'Workspace changed in another session' using errcode = '40001';
  end if;
  return next_revision;
end;
$$;
revoke all on function public.save_finance_workspace(jsonb,bigint) from public, anon, authenticated;
grant execute on function public.save_finance_workspace(jsonb,bigint) to authenticated;

comment on table public.finance_workspaces is 'One private financial workspace per Auth user. Atomic JSONB snapshot with optimistic concurrency.';
commit;
