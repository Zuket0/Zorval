import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceWatcher} from '../src/scripts/workspace-watcher.js';
import {createRelationalStore} from '../src/scripts/relational-store.js';
import {setupCloudPersistence} from '../src/scripts/cloud-persistence.js';
import {emptyState} from '../src/scripts/finance-state.js';

function fixture(options={}){
  let revision=1,remote=1,reads=0,refreshes=0,next=0;const timers=new Map();
  const watcher=createWorkspaceWatcher({readRevision:async()=>{reads++;return remote;},getRevision:()=>revision,refresh:async()=>{refreshes++;revision=remote;},setTimer:(fn,delay)=>{const id=++next;timers.set(id,{fn,delay});return id;},clearTimer:id=>timers.delete(id),...options});
  return {watcher,timers,get reads(){return reads;},get refreshes(){return refreshes;},remote(value){remote=value;}};
}

test('checks only the revision until an external write changes it',async()=>{
  const f=fixture();f.watcher.start();await f.watcher.check();assert.equal(f.reads,1);assert.equal(f.refreshes,0);
  f.remote(2);await f.watcher.check();assert.equal(f.refreshes,1);await f.watcher.check();assert.equal(f.refreshes,1);
  assert.equal([...f.timers.values()][0].delay,5000);f.watcher.stop();assert.equal(f.timers.size,0);
});

test('waits for editing and pauses checks while hidden or offline',async()=>{
  let visible=true,online=true,editing=true;
  const f=fixture({visible:()=>visible,online:()=>online,canRefresh:()=>!editing});f.watcher.start();f.remote(2);
  await f.watcher.check();assert.equal(f.reads,0);
  editing=false;visible=false;f.watcher.wake();await f.watcher.check();assert.equal(f.reads,0);assert.equal(f.timers.size,0);
  visible=true;online=false;await f.watcher.check();assert.equal(f.reads,0);
  online=true;f.watcher.wake();await f.watcher.check();assert.equal(f.refreshes,1);f.watcher.stop();
});

test('coalesces network checks, stops on sign-out and backs off after errors',async()=>{
  let resolve;const f=fixture({readRevision:()=>new Promise(done=>resolve=done)});f.watcher.start();
  const first=f.watcher.check();assert.equal(f.watcher.check(),first);f.watcher.stop();resolve(2);await first;assert.equal(f.refreshes,0);assert.equal(f.timers.size,0);
  const offline=fixture({readRevision:async()=>{throw new Error('offline');}});offline.watcher.start();await offline.watcher.check();assert.equal([...offline.timers.values()][0].delay,10000);await offline.watcher.check();assert.equal([...offline.timers.values()][0].delay,20000);offline.watcher.stop();
});

test('repository checks only the current owner revision and applies balances with refreshed state',async()=>{
  const queries=[];let boot={state:emptyState(),ledger:{netByAccount:{cash:100}},revision:2},received;
  const client={from:table=>({select:columns=>({eq:(key,value)=>({single:async()=>{queries.push({table,columns,key,value});return {data:{revision:2},error:null};}})})}),rpc:async()=>({data:boot,error:null})};
  const repo=createRelationalStore(client,{id:'alice'},{state:emptyState(),ledger:{},revision:1});repo.onRefresh(value=>received=value);
  assert.equal(await repo.remoteRevision(),2);assert.deepEqual(queries,[{table:'finance_workspaces',columns:'revision',key:'user_id',value:'alice'}]);
  assert.equal(await repo.refresh(()=>false),null);assert.equal(repo.revision,1);assert.equal(received,undefined);
  assert.equal(await repo.refresh(),2);assert.equal(repo.ledger.netByAccount.cash,100);assert.deepEqual(received.accounts,emptyState().accounts);
  boot={...boot,revision:1};assert.equal(await repo.refresh(),null);assert.equal(repo.revision,2);
});

test('a local save completed during refresh still prevents an older snapshot replacing it',async t=>{
  const elements=new Map();
  const previous=new Map(['document','window'].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
  t.after(()=>{for(const [name,descriptor] of previous)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
  Object.defineProperty(globalThis,'document',{configurable:true,value:{getElementById(id){if(!elements.has(id))elements.set(id,{dataset:{},addEventListener(){},focus(){}});return elements.get(id);},querySelectorAll:()=>[]}});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{addEventListener(){}}});
  let finishRead,applied=0,reads=0,fail=false;
  const repo={onRefresh(){},async persist(){if(fail)throw new Error('offline');return 3;},async refresh(guard){reads++;await new Promise(resolve=>finishRead=resolve);if(!guard())return null;applied++;return 2;}};
  const persistence=setupCloudPersistence({context:{revision:1,relational:repo},getState:emptyState,toast(){}});
  const pending=persistence.refresh();persistence.save();await new Promise(setImmediate);
  assert.equal(persistence.busy,false);finishRead();assert.equal(await pending,false);assert.equal(applied,0);
  fail=true;persistence.save();await new Promise(setImmediate);assert.equal(persistence.busy,true);assert.equal(await persistence.refresh(),false);assert.equal(reads,1);
});
