import test from 'node:test';
import assert from 'node:assert/strict';
import {stateDelta,createRelationalStore} from '../src/scripts/relational-store.js';
import {emptyState} from '../src/scripts/finance-state.js';
test('adding a transaction sends only that record, never the existing workspace',()=>{
 const before=emptyState(),after=structuredClone(before);
 after.transactions.push({id:'new',account:'cash',type:'income',amount:100,date:'2026-11-27',category:'Trabajo',description:''});
 const patch=stateDelta(before,after);assert.deepEqual(Object.keys(patch),['transactions']);assert.equal(patch.transactions.upsert.length,1);assert.equal(patch.transactions.delete.length,0);
});
test('computed debt payments and signed image URL changes are not written back',()=>{
 const before=emptyState();before.debts=[{id:'d',_paid:20}];before.goals=[{id:'g',imagePath:'owner/image.jpg',image:'https://example.com/old'}];
 const after=structuredClone(before);after.debts[0]._paid=30;after.goals[0].image='https://example.com/new';assert.deepEqual(stateDelta(before,after),{});
});
test('repository uploads new images privately and writes only Storage references',async()=>{
 const state=emptyState(),calls=[],uploads=[];
 const client={rpc:async(name,args)=>{
   calls.push({name,args});
   if(name==='finance_save_v2')return {data:1,error:null};
   return {data:{state:{...state,goals:[{id:'g',name:'Meta',cost:100,imagePath:'owner/abc.jpg'}]},revision:1,ledger:{}},error:null};
  },storage:{from:bucket=>({
   upload:async(path,blob,options)=>{uploads.push({bucket,path,size:blob.size,options});return {error:null};},
   createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'https://example.com/'+path}))})
  })}};
 const repo=createRelationalStore(client,{id:'owner'},{state,ledger:{},revision:0});await repo.initialize();
 const next=structuredClone(state);next.goals=[{id:'g',name:'Meta',cost:100,image:'data:image/jpeg;base64,AA=='}];
 await repo.persist(next,0);
 assert.equal(uploads[0].bucket,'goal-images');assert.match(uploads[0].path,/^owner\//);assert.equal(uploads[0].options.upsert,false);
 const goal=calls.find(call=>call.name==='finance_save_v2').args.p_changes.goals.upsert[0];assert.equal(goal.image,undefined);assert.match(goal.imagePath,/^owner\//);
 assert.equal(repo.revision,1);
});
test('a Storage outage preserves image references and does not block the financial workspace',async()=>{
 const state=emptyState();state.goals=[{id:'g',name:'Meta',cost:100,imagePath:'owner/abc.jpg'}];
 const client={storage:{from:()=>({createSignedUrls:async()=>({data:null,error:new Error('offline')})})}};
 const repo=createRelationalStore(client,{id:'owner'},{state,revision:0,ledger:{}});
 const loaded=await repo.initialize();assert.equal(loaded.goals[0].imagePath,'owner/abc.jpg');assert.equal(loaded.goals[0].image,'');assert.equal(loaded.accounts[0].id,'cash');
});
