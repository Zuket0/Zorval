import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {emptyState} from '../src/scripts/finance-state.js';

test('migration enforces anonymous denial, tenant isolation and atomic revisions in PostgreSQL',async t=>{
  const db=new PGlite();t.after(()=>db.close());
  const alice='11111111-1111-4111-8111-111111111111';
  const bob='22222222-2222-4222-8222-222222222222';
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users(id) values ('${alice}'),('${bob}');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/202611260001_finance_workspaces.sql',import.meta.url),'utf8'));
  const denied=promise=>assert.rejects(promise,error=>error.code==='42501');
  async function identity(role,id=''){
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    await db.exec(`set role ${role}`);
    assert.equal((await db.query('select current_user as role')).rows[0].role,role);
  }
  await identity('anon');
  await denied(db.query('select * from public.finance_workspaces'));
  await denied(db.query('insert into public.finance_workspaces(user_id) values ($1)',[alice]));
  await denied(db.query('update public.finance_workspaces set revision=revision+1'));
  await denied(db.query('delete from public.finance_workspaces'));
  await denied(db.query('select public.save_finance_workspace($1,0)',[JSON.stringify(emptyState())]));

  await identity('authenticated',alice);
  await db.query('insert into public.finance_workspaces(user_id) values ($1)',[alice]);
  await denied(db.query('insert into public.finance_workspaces(user_id) values ($1)',[bob]));
  await identity('authenticated',bob);
  await db.query('insert into public.finance_workspaces(user_id) values ($1)',[bob]);
  assert.deepEqual((await db.query('select user_id from public.finance_workspaces')).rows,[{user_id:bob}]);
  await identity('authenticated',alice);
  assert.deepEqual((await db.query('select user_id from public.finance_workspaces')).rows,[{user_id:alice}]);
  assert.deepEqual((await db.query('select user_id from public.finance_workspaces where user_id=$1',[bob])).rows,[]);
  const otherUpdate=await db.query('update public.finance_workspaces set revision=revision+1 where user_id=$1',[bob]);
  assert.equal(otherUpdate.affectedRows,0);
  await denied(db.query('update public.finance_workspaces set user_id=$1 where user_id=$2',[bob,alice]));
  await denied(db.query('delete from public.finance_workspaces where user_id=$1',[alice]));

  const state=emptyState();state.accounts[0].initial=12345;
  const saved=await db.query('select public.save_finance_workspace($1,0) as revision',[JSON.stringify(state)]);
  assert.equal(Number(saved.rows[0].revision),1);
  await assert.rejects(db.query('select public.save_finance_workspace($1,0)',[JSON.stringify(emptyState())]),error=>error.code==='40001');
  await assert.rejects(db.query('select public.save_finance_workspace($1,1)',[JSON.stringify({accounts:[]})]),error=>error.code==='23514');
  const stored=(await db.query('select state,revision from public.finance_workspaces')).rows[0];
  assert.equal(Number(stored.revision),1);assert.equal(stored.state.accounts[0].initial,12345);
  await assert.rejects(db.query('update public.finance_workspaces set revision=revision+2'),error=>error.code==='23514');
  await identity('authenticated',bob);
  assert.equal((await db.query('select state from public.finance_workspaces')).rows[0].state.accounts[0].initial,0);
});
