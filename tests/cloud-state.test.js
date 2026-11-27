import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,validState,normalizeState} from '../src/scripts/finance-state.js';
import {createSyncController} from '../src/scripts/sync-controller.js';

test('imports reject transactions from unknown accounts and duplicated IDs',()=>{
  const state=emptyState();
  state.transactions=[{id:'t',account:'foreign',type:'income',amount:100,date:'2026-11-26',category:'Trabajo',description:'Test'}];
  assert.equal(validState(state),false);
  state.transactions[0].account='cash';assert.equal(validState(state),true);
  state.transactions.push({...state.transactions[0]});assert.equal(validState(state),false);
});
test('normalization preserves money in cents and excludes identity metadata',()=>{
  const state=emptyState();state.accounts[0].initial=12345;state.user_id='another-user';
  const next=normalizeState(state);assert.equal(next.accounts[0].initial,12345);assert.equal(next.user_id,undefined);
  next.accounts[0].initial=0;assert.equal(state.accounts[0].initial,12345);
});
test('writes are serialized and coalesced without mutating queued snapshots',async()=>{
  const calls=[];let release;
  const gate=new Promise(resolve=>release=resolve);
  const sync=createSyncController({revision:4,persist:async(snapshot,revision)=>{calls.push([snapshot,revision]);if(calls.length===1)await gate;return revision+1;}});
  const state={value:1};sync.enqueue(state);state.value=2;sync.enqueue(state);state.value=3;sync.enqueue(state);
  assert.equal(sync.dirty,true);release();await sync.flush();
  assert.deepEqual(calls,[[{value:1},4],[{value:3},5]]);assert.equal(sync.revision,6);assert.equal(sync.dirty,false);
});
test('failed writes remain pending and retry uses the last confirmed revision',async()=>{
  let fail=true,received;
  const sync=createSyncController({revision:7,persist:async(snapshot,revision)=>{if(fail)throw new Error('offline');received={snapshot,revision};return 8;}});
  sync.enqueue({value:1});await assert.rejects(sync.flush());assert.equal(sync.dirty,true);assert.equal(sync.revision,7);
  sync.enqueue({value:2});fail=false;sync.retry();await sync.flush();
  assert.deepEqual(received,{snapshot:{value:2},revision:7});assert.equal(sync.dirty,false);
});
