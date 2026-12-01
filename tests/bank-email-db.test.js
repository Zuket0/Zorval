import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
test('only the server can import mail; retries are idempotent and bind the route owner',async t=>{
 const db=new PGlite();t.after(()=>db.close());const alice='11111111-1111-4111-8111-111111111111';
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to anon,authenticated,service_role;insert into auth.users values('${alice}');create table public.accounts(user_id uuid,id text,primary key(user_id,id));create table public.finance_workspaces(user_id uuid,revision int);insert into public.accounts values('${alice}','ib'),('${alice}','bcp');insert into public.finance_workspaces values('${alice}',1);create table public.test_imports(owner uuid,amount bigint,provider text,account text,category text);`);
 for(const name of ['import_bank_expense_v1','import_bank_transfer_v1'])await db.exec(`create function public.${name}(text,text,text,bigint,timestamptz,date,text,boolean,text) returns jsonb language plpgsql as $$begin insert into public.test_imports values(auth.uid(),$4,$2,$3,$9);return jsonb_build_object('status','created');end$$;`);
 const sql=await readFile(new URL('../supabase/migrations/202611280008_bank_email_receiver.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
 const variants=await readFile(new URL('../supabase/migrations/202611300010_notification_variants.sql',import.meta.url),'utf8');const receiver=variants.slice(variants.indexOf('create or replace function public.receive_bank_email_v1'));await db.exec(receiver);await db.exec(receiver);
 const yapeUpgrade=await readFile(new URL('../supabase/migrations/202612010012_yape_transport_email.sql',import.meta.url),'utf8');await db.exec(yapeUpgrade);await db.exec(yapeUpgrade);
 await db.query('insert into public.bank_email_routes values($1,$2,$3,$4,$5,$6,true)',['route@resend.app',alice,'owner@hotmail.com','Juan Carlos Chavez Espinoza','ib','bcp']);
 const receipt={provider:'interbank',kind:'plin',operation:'50242111',amount:300,date:'2026-11-28',occurredAt:'2026-11-28T15:37:00Z',recipient:'Luis A Aquijes S',transfer:false};
 const invoke=route=>db.query('select public.receive_bank_email_v1($1,$2,$3,$4) result',[route,'message-id','a'.repeat(64),JSON.stringify(receipt)]);
 await db.exec('set role authenticated');await assert.rejects(invoke('route@resend.app'),e=>e.code==='42501');await assert.rejects(db.query('select * from public.bank_email_routes'),e=>e.code==='42501');
 await db.exec('reset role;set role service_role');assert.equal((await invoke('route@resend.app')).rows[0].result.status,'created');assert.equal((await invoke('route@resend.app')).rows[0].result.status,'duplicate');await assert.rejects(invoke('unknown@resend.app'),e=>e.code==='42501');
 await db.exec('reset role');const rows=(await db.query('select * from public.test_imports')).rows;assert.equal(rows.length,1);assert.equal(rows[0].owner,alice);assert.equal(rows[0].amount,300);
 const yape={provider:'yape',kind:'transport_topup',operation:'01559259',amount:500,date:'2026-12-01',occurredAt:'2026-12-01T22:04:00Z',recipient:'Metropolitano',destination:'Transporte',transfer:true};
 const receive=()=>db.query('select public.receive_bank_email_v1($1,$2,$3,$4) result',['route@resend.app','yape-mail','b'.repeat(64),JSON.stringify(yape)]);
 await db.exec('set role authenticated');await assert.rejects(receive(),e=>e.code==='42501');await db.exec('reset role;set role service_role');
 assert.equal((await receive()).rows[0].result.status,'created');assert.equal((await receive()).rows[0].result.status,'duplicate');
 await db.exec('reset role');const imported=(await db.query("select * from public.test_imports where provider='yape'")).rows;
 assert.equal(imported.length,1);assert.equal(imported[0].account,'bcp');assert.equal(imported[0].category,'Transporte');assert.equal(imported[0].amount,500);

 const ownRoute='zorval-62f174ae1cab854aa4e66555@estutalo.resend.app';
 await db.query('insert into public.bank_email_routes values($1,$2,$3,$4,$5,$6,true)',[ownRoute,alice,'owner@hotmail.com','Juan Carlos Chavez Espinoza','ib','bcp']);
 await db.exec(yapeUpgrade);await db.exec(yapeUpgrade);
 const suppressed=(await db.query("select event_id from public.bank_email_deliveries where operation='01559258'")).rows;
 assert.equal(suppressed.length,1);
 await db.exec('set role service_role');
 const skipped=await db.query('select public.receive_bank_email_v1($1,$2,$3,$4) result',[ownRoute,'forwarded-old',suppressed[0].event_id,JSON.stringify({...yape,operation:'01559258'})]);
 assert.equal(skipped.rows[0].result.status,'duplicate');
 await db.exec('reset role');assert.equal((await db.query('select count(*) n from public.test_imports')).rows[0].n,2);

});
