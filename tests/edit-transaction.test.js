import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {emptyState} from '../src/scripts/finance-state.js';
import {createRelationalStore} from '../src/scripts/relational-store.js';

test('editing transaction labels preserves ledger, ordering, bank metadata, allocations and other users',async t=>{
 const db=new PGlite();t.after(()=>db.close());const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222';
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to anon,authenticated;insert into auth.users values('${alice}'),('${bob}');`);
 const sql=name=>readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');await db.exec(await sql('202611260001_finance_workspaces.sql'));
 const state=emptyState();state.accounts.push({id:'bank',name:'Interbank',kind:'bank',bank:'interbank',initial:10000});
 state.debts=[{id:'debt',person:'Ana',kind:'receivable',amount:1000,date:'2026-11-27',description:'Préstamo',created:1}];
 const tx={id:'automatic',account:'bank',type:'expense',amount:350,date:'2026-11-28',description:'MASS',category:'Otros gastos',created:1795880580000,notificationSource:'interbank',notificationEvent:'event-original'};
 state.transactions=[tx,{id:'payment',account:'bank',type:'income',amount:500,date:'2026-11-28',description:'Cobro',category:'Cobro de deuda',created:2,debtAllocations:[{debtId:'debt',amount:500}]},{id:'out',account:'cash',type:'expense',amount:100,date:'2026-11-28',description:'Traslado',category:'Traslado',created:3,transferGroup:'group',transferTo:'bank',transferLeg:'source'},{id:'in',account:'bank',type:'income',amount:100,date:'2026-11-28',description:'Traslado',category:'Traslado',created:3,transferGroup:'group',transferFrom:'cash',transferLeg:'destination'}];
 await db.query('insert into public.finance_workspaces(user_id,state) values($1,$2),($3,$4)',[alice,JSON.stringify(state),bob,JSON.stringify({...emptyState(),transactions:[{...tx,id:'bob-only',account:'cash'}]})]);
 await db.exec(await sql('202611270002_relational_finance.sql'));const editSQL=await sql('202611280009_edit_transaction_metadata.sql');await db.exec(editSQL);await db.exec(editSQL);
 async function identity(id,role='authenticated'){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+role);}
 await identity(alice);let boot=(await db.query('select public.finance_bootstrap_v2() result')).rows[0].result;
 const before=(await db.query('select data,position,sort_key from public.transactions where id=$1',['automatic'])).rows[0];
 const edit=(id,description,category,revision)=>db.query('select public.finance_edit_transaction_v1($1,$2,$3,$4) version',[id,description,category,revision]);
 let version=(await edit('automatic','Compras para casa','Hogar',boot.revision)).rows[0].version;
 const after=(await db.query('select data,position,sort_key from public.transactions where id=$1',['automatic'])).rows[0];assert.deepEqual(after,{...before,data:{...before.data,description:'Compras para casa',category:'Hogar'}});
 await assert.rejects(edit('automatic','Otro','Hogar',boot.revision),e=>e.code==='40001');await assert.rejects(edit('bob-only','Otro','Hogar',version),e=>e.code==='P0002');
 version=(await edit('payment','Pan que me debían','Devolución',version)).rows[0].version;
 assert.equal((await db.query('select amount from public.debt_payments')).rows[0].amount,500);
 version=(await edit('out','Entre mis cuentas','Traslado',version)).rows[0].version;const legs=(await db.query("select description from public.transactions where data->>'transferGroup'='group'")).rows;assert.equal(legs.length,2);assert.ok(legs.every(t=>t.description==='Entre mis cuentas'));
 const refreshed=(await db.query('select public.finance_bootstrap_v2() result')).rows[0].result;assert.deepEqual(refreshed.ledger.netByAccount,boot.ledger.netByAccount);
 await identity(bob);assert.equal((await db.query('select description from public.transactions')).rows[0].description,'MASS');await identity('', 'anon');await assert.rejects(edit('automatic','Otro','Hogar',version),e=>e.code==='42501');
});

test('repository sends only id and edited labels with the expected revision',async()=>{
 const calls=[];const client={rpc:async(name,args)=>{calls.push({name,args});return {data:name==='finance_bootstrap_v2'?{state:emptyState(),ledger:{},revision:2}:2,error:null};}};
 const repo=createRelationalStore(client,{id:'owner'},{state:emptyState(),ledger:{},revision:1});
 await repo.command({transactionMetadata:[{id:'tx',description:'Pan',category:'Alimentación',amount:999999}]},1);
 assert.deepEqual(calls[0],{name:'finance_edit_transaction_v1',args:{p_id:'tx',p_description:'Pan',p_category:'Alimentación',p_revision:1}});assert.equal(repo.revision,2);
});
