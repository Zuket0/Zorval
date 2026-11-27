import test from 'node:test';
import assert from 'node:assert/strict';
import {removeDebt,groupDebts} from '../src/scripts/debts.js';
const debts=[
  {id:'a',person:'Ana',kind:'receivable',amount:2000,description:'Error',date:'2026-11-26',created:1},
  {id:'b',person:'Ana',kind:'receivable',amount:4000,description:'Otra deuda',date:'2026-11-26',created:2},
  {id:'c',person:'Luis',kind:'payable',amount:3000,description:'Préstamo',date:'2026-11-26',created:3}
];
test('removes only the selected debt and recalculates the remaining person total',()=>{
  const result=removeDebt(debts,[],'a');
  assert.deepEqual(result.map(d=>d.id),['b','c']);
  assert.equal(groupDebts(result,[]).find(g=>g.person==='Ana').pending,4000);
  assert.equal(debts.length,3);
});
test('supports debts payable and removes the person when their last debt is deleted',()=>{
  assert.equal(groupDebts(removeDebt(debts,[],'c'),[]).some(g=>g.person==='Luis'),false);
});
test('blocks removal of a debt with partial or full payments without changing the ledger',()=>{
  for(const amount of [1000,2000]){
    const transactions=[{id:'payment',account:'cash',amount,debtAllocations:[{debtId:'a',amount}]}];
    const before=structuredClone(transactions);
    assert.throws(()=>removeDebt(debts,transactions,'a'),/pagos registrados/);
    assert.deepEqual(transactions,before);
  }
});
test('unrelated payments do not prevent correcting another debt',()=>{
  const transactions=[{debtAllocations:[{debtId:'b',amount:500}]}];
  assert.equal(removeDebt(debts,transactions,'a').length,2);
  assert.throws(()=>removeDebt(debts,transactions,'missing'),/ya no existe/);
});
