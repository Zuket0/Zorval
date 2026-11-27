import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {emptyState} from '../src/scripts/finance-state.js';
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222';
const sql=name=>readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
async function fixture(t,state){
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role anon nologin;create role authenticated nologin;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to anon,authenticated;insert into auth.users values('${alice}'),('${bob}');`);
 await db.exec(await sql('202611260001_finance_workspaces.sql'));
 await db.query('insert into public.finance_workspaces(user_id,state) values($1,$2),($3,$4)',[alice,JSON.stringify(state),bob,JSON.stringify(emptyState())]);
 return db;
}
async function identity(db,id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role);}
function sample(){
 const state=emptyState();state.accounts[0].initial=123456;state.accounts.push({id:'bank custom',name:'Mi banco',kind:'bank',bank:'bcp',initial:5000});
 state.debts=[{id:'debt1',person:'Ana',kind:'receivable',amount:10000,date:'2026-01-01',description:'Préstamo',created:1}];
 state.transactions=Array.from({length:1000},(_,i)=>({id:'tx'+i,account:'cash',type:'income',amount:100,date:'2026-11-26',category:'Trabajo',description:'Ingreso '+i,created:i}));
 state.transactions.push({id:'payment',account:'bank custom',type:'income',amount:2000,date:'2026-11-27',category:'Cobro de deuda',description:'Ana',created:1001,debtAllocations:[{debtId:'debt1',amount:2000}]});
 state.fixedMovements=[{id:'fixed',name:'Sueldo',type:'income',category:'Trabajo',parts:[{amount:50000},{amount:50000}]}];
 state.goals=[{id:'goal',name:'Monitor',cost:100000,url:'https://example.com',image:'data:image/jpeg;base64,AA=='}];
 state.simulation=[{id:'sim',type:'expense',amount:20000,description:'Compra'}];
 state.transactionOrder=['tx1','tx2'];return state;
}
test('migrates 1000+ transactions losslessly, backs up all users and paginates on the server',async t=>{
 const state=sample(),db=await fixture(t,state);await db.exec(await sql('202611270002_relational_finance.sql'));
 const backup=(await db.query('select snapshot from public.finance_workspace_backups where user_id=$1',[alice])).rows[0].snapshot;assert.deepEqual(backup,state);
 await identity(db,alice);const bootstrap=(await db.query('select public.finance_bootstrap_v2() result')).rows[0].result;
 assert.equal(bootstrap.state.transactions.length,0);assert.equal(bootstrap.ledger.transactionCount,1001);assert.equal(bootstrap.ledger.netByAccount.cash,100000);assert.equal(bootstrap.state.debts[0]._paid,2000);
 const exported=(await db.query('select public.finance_export_v2() result')).rows[0].result;
 for(const key of ['accounts','transactions','debts','fixedMovements','goals','simulation'])assert.deepEqual(exported[key],state[key]);
 const page=(await db.query("select public.finance_history_v2(1,15,'','all') result")).rows[0].result;
 assert.equal(page.rows.length,15);assert.equal(page.total,1001);assert.equal(page.rows[0].id,'payment');assert.equal(page.rows[1].id,'tx999');
 const filtered=(await db.query("select public.finance_history_v2(1,15,'Mi banco','income') result")).rows[0].result;assert.equal(filtered.total,1);
 const report=(await db.query('select public.finance_report_v2(2026,11) result')).rows[0].result;assert.equal(report.summary.income,102000);assert.equal(report.summary.count,1001);
 await assert.rejects(db.query('select snapshot from public.finance_workspace_backups'),e=>e.code==='42501');
 await identity(db,bob);assert.equal((await db.query('select count(*) n from public.transactions')).rows[0].n,0);
 await db.query('select public.finance_bootstrap_v2()');
 await assert.rejects(db.query('select public._finance_import($1,$2)',[alice,JSON.stringify(emptyState())]),e=>e.code==='42501');
 await assert.rejects(db.query('insert into public.accounts(user_id,data) values($1,$2)',[bob,JSON.stringify({id:'x'})]),e=>e.code==='42501');
 await identity(db,'','anon');await assert.rejects(db.query('select public.finance_bootstrap_v2()'),e=>e.code==='42501');
});
test('delta writes are atomic, enforce owned references and reject stale revisions',async t=>{
 const db=await fixture(t,sample());await db.exec(await sql('202611270002_relational_finance.sql'));await identity(db,alice);await db.query('select public.finance_bootstrap_v2()');
 const changes={transactions:{upsert:[{id:'new',account:'cash',type:'expense',amount:300,date:'2026-11-27',category:'Comida',description:'Almuerzo',created:2000}],delete:[]}};
 assert.equal(Number((await db.query('select public.finance_save_v2($1,0) v',[JSON.stringify(changes)])).rows[0].v),1);
 await assert.rejects(db.query('select public.finance_save_v2($1,0)',[JSON.stringify(changes)]),e=>e.code==='40001');
 await assert.rejects(db.query('select public.finance_save_v2($1,1)',[JSON.stringify({debts:{delete:['debt1']}})]));
 assert.equal((await db.query("select count(*) n from public.debts where id='debt1'")).rows[0].n,1);
 await assert.rejects(db.query('select public.finance_save_v2($1,1)',[JSON.stringify({reorder:[{id:'new',target:'tx1'}]})]));
 await db.query('select public.finance_save_v2($1,1)',[JSON.stringify({transactions:{delete:['payment']}})]);
 assert.equal((await db.query('select count(*) n from public.debt_payments')).rows[0].n,0);
 await db.query('select public.finance_save_v2($1,2)',[JSON.stringify({debts:{delete:['debt1']}})]);
 await assert.rejects(db.query('select public.save_finance_workspace($1,3)',[JSON.stringify(emptyState())]),e=>e.code==='40001');
});
test('an invalid source aborts the migration and leaves the original workspace untouched',async t=>{
 const state=sample();state.transactions[0].account='missing';const db=await fixture(t,state);
 await assert.rejects(db.exec(await sql('202611270002_relational_finance.sql')));await db.exec('rollback');
 assert.equal((await db.query("select to_regclass('public.accounts') value")).rows[0].value,null);
 assert.deepEqual((await db.query('select state from public.finance_workspaces where user_id=$1',[alice])).rows[0].state,state);
});
test('the single manual upgrade includes Storage and commits as one transaction',async t=>{
 const db=await fixture(t,sample());
 await db.exec(`create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;create function storage.foldername(text) returns text[] language sql immutable as $$select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1]$$;`);
 await db.exec(await readFile(new URL('../supabase/upgrade-zorval.sql',import.meta.url),'utf8'));
 assert.equal((await db.query("select public from storage.buckets where id='goal-images'")).rows[0].public,false);
 assert.equal(Number((await db.query('select count(*) n from public.transactions')).rows[0].n),1001);
});
test('old-client writes remain synchronized before activation and complete imports preserve payments',async t=>{
 const state=sample(),db=await fixture(t,state);await db.exec(await sql('202611270002_relational_finance.sql'));
 await identity(db,alice);state.goals[0].cost=200000;
 await db.query('select public.save_finance_workspace($1,0)',[JSON.stringify(state)]);
 assert.equal(Number((await db.query('select cost from public.goals')).rows[0].cost),200000);
 await db.query('select public.finance_bootstrap_v2()');state.accounts[0].initial=999999;
 await db.query('select public.finance_replace_v2($1,1)',[JSON.stringify(state)]);
 const output=(await db.query('select public.finance_export_v2() result')).rows[0].result;
 assert.deepEqual(output.transactions,state.transactions);assert.deepEqual(output.goals,state.goals);
 assert.equal(output.accounts[0].initial,999999);assert.equal((await db.query('select count(*) n from public.debt_payments')).rows[0].n,1);
});
