import {normalizeState} from './finance-state.js';
const collections=['accounts','transactions','debts','fixedMovements','goals','simulation'];
export function recordForWire(record,index,key){
 const value=structuredClone(record);delete value._paid;
 if(key==='goals'&&value.imagePath&&/^https:/.test(value.image||''))delete value.image;
 return {...value,_position:index};
}
export function stateDelta(before,after){
 const changes={};
 for(const key of collections){
  const old=new Map((before[key]||[]).map((item,i)=>[item.id,recordForWire(item,i,key)]));
  const current=new Map((after[key]||[]).map((item,i)=>[item.id,recordForWire(item,i,key)]));
  const upsert=[...current].filter(([id,value])=>JSON.stringify(value)!==JSON.stringify(old.get(id))).map(([,value])=>value);
  const deleted=[...old.keys()].filter(id=>!current.has(id));
  if(upsert.length||deleted.length)changes[key]={upsert,delete:deleted};
 }
 return changes;
}
function imageBlob(value){
 const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
 if(!match)throw new Error('Invalid image');
 const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));
 return {blob:new Blob([bytes],{type:'image/'+match[1]}),extension:match[1]==='jpeg'?'jpg':match[1]};
}
function dataUrl(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}

export function createRelationalStore(client,user,initial){
 let baseline=normalizeState(initial.state),ledger=initial.ledger,revision=initial.revision;
 let receive=()=>{},imageLinks=new Map(),uploadCache=new Map();
 const rpc=async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw error;return data;};
 async function signedImages(state){
  const paths=[...new Set(state.goals.map(goal=>goal.imagePath).filter(Boolean))];
  const missing=paths.filter(path=>!imageLinks.has(path)||imageLinks.get(path).expires<Date.now());
  if(missing.length){
   // A temporary image outage must not block access to accounts or turn a successful
   // financial write into an apparent failure. Keep paths and retry on refresh.
   try{
    const {data,error}=await client.storage.from('goal-images').createSignedUrls(missing,3600);
    if(!error)for(const item of data||[])if(!item.error&&item.signedUrl)imageLinks.set(item.path,{url:item.signedUrl,expires:Date.now()+1800000});
   }catch{}
  }
  for(const goal of state.goals)if(goal.imagePath)goal.image=imageLinks.get(goal.imagePath)?.url||'';
  return state;
 }
 async function prepareChanges(changes){
  const copy=structuredClone(changes);
  for(const goal of copy.goals?.upsert||[]){
   if(/^data:image\//.test(goal.image||'')){
    const key=goal.id+'\n'+goal.image;
    if(!uploadCache.has(key)){
     const {blob,extension}=imageBlob(goal.image),path=`${user.id}/${crypto.randomUUID()}.${extension}`;
     const {error}=await client.storage.from('goal-images').upload(path,blob,{contentType:blob.type,upsert:false});if(error)throw error;
     uploadCache.set(key,path);
    }
    goal.imagePath=uploadCache.get(key);delete goal.image;
   }
  }
  return copy;
 }
 async function reload(){
  const boot=await rpc('finance_bootstrap_v2');
  revision=boot.revision;ledger=boot.ledger;baseline=await signedImages(normalizeState(boot.state));
  uploadCache.clear();receive(structuredClone(baseline));return revision;
 }
 async function commit(changes,expected){
  const prepared=await prepareChanges(changes);
  await rpc('finance_save_v2',{p_changes:prepared,p_revision:expected});
  return reload();
 }
 let accountHistoryCache;
 function historyPage(page,size,search,type){
  return rpc('finance_history_v2',{p_page:page,p_size:size,p_search:search,p_type:type});
 }
 async function history(page,size,search,type,account){
  if(!account)return historyPage(page,size,search,type);
  // Use the existing history endpoint to preserve ordering, transfer rows and debt allocations.
  const key=JSON.stringify([revision,search,type,account]);
  if(accountHistoryCache?.key!==key){
   const request=(async()=>{
    const matches=[];
    let scanPage=1;
    while(true){
     const result=await historyPage(scanPage,100,search,type);
     matches.push(...result.rows.filter(row=>row.account===account||row.transferTo===account));
     if(result.page<scanPage||scanPage*100>=result.total||!result.rows.length)break;
     scanPage++;
    }
    return matches;
   })();
   accountHistoryCache={key,request};
   request.catch(()=>{if(accountHistoryCache?.request===request)accountHistoryCache=null;});
  }
  const rows=await accountHistoryCache.request;
  const selected=Math.min(page,Math.max(1,Math.ceil(rows.length/size)));
  return {rows:rows.slice((selected-1)*size,selected*size),total:rows.length,page:selected};
 }
 return {
  get ledger(){return ledger;},get revision(){return revision;},
  async initialize(){baseline=await signedImages(baseline);return structuredClone(baseline);},
  onRefresh(callback){receive=callback;},
  async remoteRevision(){
   const {data,error}=await client.from('finance_workspaces').select('revision').eq('user_id',user.id).single();
   if(error)throw error;
   if(!Number.isSafeInteger(data?.revision)||data.revision<0)throw new Error('Invalid workspace revision');
   return data.revision;
  },
  async refresh(canApply=()=>true){
   const boot=await rpc('finance_bootstrap_v2');
   const next=await signedImages(normalizeState(boot.state));
   // A local edit may have started while the network request was in flight.
   if(!canApply()||boot.revision<revision)return null;
   revision=boot.revision;ledger=boot.ledger;baseline=next;uploadCache.clear();
   receive(structuredClone(baseline));return revision;
  },
  async persist(snapshot,expected){const patch=stateDelta(baseline,snapshot);if(!Object.keys(patch).length)return expected;return commit(patch,expected);},
  async command(changes,expected){
   if(changes.transactionMetadata){
    if(Object.keys(changes).length!==1||changes.transactionMetadata.length!==1)throw new Error('Invalid metadata edit');
    const {id,description,category,financialClass}=changes.transactionMetadata[0];
    await rpc(financialClass===undefined?'finance_edit_transaction_v1':'finance_edit_transaction_v2',{p_id:id,p_description:description,p_category:category,p_revision:expected,...(financialClass===undefined?{}:{p_financial_class:financialClass})});return reload();
   }
   return commit(changes,expected);
  },
  async replace(state,expected){
   const prepared=await prepareChanges(Object.fromEntries(collections.map(key=>[key,{upsert:(state[key]||[]).map((value,index)=>recordForWire(value,index,key))}])));
   const snapshot=Object.fromEntries(collections.map(key=>[key,(prepared[key]?.upsert||[]).map(({_position,...value})=>value)]));snapshot.transactionOrder=state.transactionOrder||[];
   await rpc('finance_replace_v2',{p_state:snapshot,p_revision:expected});return reload();
  },
  history,
  report(year,month){return rpc('finance_report_v2',{p_year:Number(year),p_month:month==='all'?null:Number(month)});},
  async export(images=true){
   const state=normalizeState(await rpc('finance_export_v2'));
   if(images)for(const goal of state.goals)if(goal.imagePath){const {data,error}=await client.storage.from('goal-images').download(goal.imagePath);if(error)throw error;goal.image=await dataUrl(data);delete goal.imagePath;}
   return state;
  },
  pending(snapshot){return {format:'zorval-pending-v2',revision,changes:stateDelta(baseline,snapshot)};},
  async refreshImages(state){await signedImages(state);}
 };
}
