import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {emptyState} from '../src/scripts/finance-state.js';
import {groupDebts,allocateDebtPayment} from '../src/scripts/debts.js';
import {periodSummary} from '../src/scripts/dashboard.js';

test('loan receipt and installments preserve balances and exclude principal from reports',async t=>{
 const db=new PGlite();t.after(()=>db.close());const uid='11111111-1111-4111-8111-111111111111';
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to anon,authenticated;insert into auth.users values('${uid}');`);
 const sql=name=>readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
 await db.exec(await sql('202611260001_finance_workspaces.sql'));
 const state=emptyState();state.debts=[{id:'loan',person:'Suegro',kind:'payable',amount:360000,date:'2026-11-01',description:'Pensiones',created:1}];
 const tx=(id,type,amount,category,extra={})=>({id,type,amount,account:'cash',date:'2026-11-30',created:2,description:id,category,...extra});
 state.transactions=[tx('receipt','income',360000,'Otros ingresos'),tx('pension','expense',360000,'Educación'),tx('salary','income',100000,'Trabajo')];
 await db.query('insert into public.finance_workspaces(user_id,state) values($1,$2)',[uid,JSON.stringify(state)]);
 await db.exec(await sql('202611270002_relational_finance.sql'));
 const upgrade=await sql('202611300011_loan_principal.sql');await db.exec(upgrade);await db.exec(upgrade);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');
 const boot=async()=>(await db.query('select public.finance_bootstrap_v2() r')).rows[0].r;
 let before=await boot();
 await db.query("select public.finance_edit_transaction_v2('receipt','Préstamo recibido','Préstamo',$1,'loan_principal')",[before.revision]);
 let after=await boot();assert.deepEqual(after.ledger.netByAccount,before.ledger.netByAccount);
 let group=groupDebts(state.debts,[])[0];const first=tx('abono1','expense',30000,'Pago de deuda',{debtAllocations:allocateDebtPayment(group,30000,'2026-11-30')});
 group=groupDebts(state.debts,[first])[0];assert.equal(group.pending,330000);
 const second=tx('abono2','expense',20000,'Pago de deuda',{debtAllocations:allocateDebtPayment(group,20000,'2026-11-30')});
 await db.query('select public.finance_save_v2($1,$2)',[JSON.stringify({transactions:{upsert:[first,second]}}),after.revision]);
 after=await boot();assert.equal(after.state.debts[0]._paid,50000);assert.equal(after.ledger.netByAccount.cash,50000);
 const report=(await db.query('select public.finance_report_v2(2026,11) r')).rows[0].r;
 assert.equal(report.summary.income,100000);assert.equal(report.summary.expenses,360000);assert.equal(report.monthly[0].expenses,360000);assert.equal(report.yearly[0].income,100000);
 assert.equal(after.ledger.monthly.find(r=>r.type==='expense').amount,360000);
 assert.equal((await db.query('select count(*) n from public.transactions')).rows[0].n,5);
 const local=periodSummary([...state.transactions.map(tx=>tx.id==='receipt'?{...tx,financialClass:'loan_principal'}:tx),first,second],2026,11);
 assert.equal(local.income,100000);assert.equal(local.expenses,360000);
 await assert.rejects(db.query("select public.finance_edit_transaction_v2('receipt','x','x',$1,'invalid')",[after.revision]));
 await assert.rejects(db.query("select public.finance_edit_transaction_v2('receipt','x','x',$1,'ordinary')",[before.revision]),e=>e.code==='40001');
});

test('collections can be partial, settle exactly and reject overpayments',()=>{
 const debts=[{id:'a',person:'Ana',kind:'receivable',amount:10000,date:'2026-11-01',created:1}];
 let group=groupDebts(debts,[])[0];const payments=[{debtAllocations:allocateDebtPayment(group,2500,'2026-11-30')}];
 group=groupDebts(debts,payments)[0];assert.equal(group.pending,7500);
 assert.throws(()=>allocateDebtPayment(group,7501,'2026-11-30'));
 assert.throws(()=>allocateDebtPayment(group,1,'2026-10-31'));
 payments.push({debtAllocations:allocateDebtPayment(group,7500,'2026-11-30')});assert.equal(groupDebts(debts,payments)[0].pending,0);
});
