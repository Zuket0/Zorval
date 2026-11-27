import {createSyncController} from './sync-controller.js';
import {normalizeState} from './finance-state.js';

export function setupCloudPersistence({context,getState,toast,onRefresh=()=>{}}){
  const $=id=>document.getElementById(id);
  const notice=$('sync-notice');
  let conflict=false;
  const repo=context.relational;
  let commandPending=null;
  let generation=0,refreshing=null;
  const idle=()=>!sync.dirty&&!commandPending&&notice.dataset.status!=='error';
  const originalInert=new Map();
  function lock(value){
    if(!repo)return;
    if(value){for(const el of document.querySelectorAll('#main-content,#sidebar,dialog'))if(!originalInert.has(el)){originalInert.set(el,el.inert);el.inert=true;}}
    else{for(const [el,inert] of originalInert)el.inert=inert;originalInert.clear();}
  }
  repo?.onRefresh(onRefresh);
  function status(status){
    lock(status!=='saved');notice.hidden=status!=='error';notice.dataset.status=status;
    if(repo&&status==='error')document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    $('sync-message').textContent=status==='error'?'Cambios pendientes de guardar':'';
    $('retry-sync').hidden=status!=='error'||conflict;
    $('download-pending').hidden=status!=='error';$('reload-cloud').hidden=status!=='error';
  }
  function failure(error){
    conflict=error?.code==='40001';$('retry-sync').hidden=conflict;
    $('sync-message').textContent=conflict?'Hay cambios de otra sesión. Descarga un respaldo antes de recargar.':'No se pudo guardar en tu cuenta. Reintenta o descarga un respaldo.';
    $('download-pending').focus();
  }
  const sync=createSyncController({
    revision:context.revision,
    async persist(snapshot,revision){
      if(repo)return repo.persist(snapshot,revision);
      const {data,error}=await context.client.rpc('save_finance_workspace',{p_state:snapshot,p_revision:revision});
      if(error)throw error;
      if(!Number.isSafeInteger(data)||data<=revision)throw new Error('Invalid revision');
      return data;
    },
    onStatus:status,onFailure:failure
  });
  async function execute(changes,replacement=false){
    generation++;
    try{await sync.flush();status('saving');commandPending={changes,replacement};
      const version=await (replacement?repo.replace(changes,sync.revision):repo.command(changes,sync.revision));
      sync.setRevision(version);commandPending=null;status('saved');return true;
    }catch(error){status('error');failure(error);return false;}
  }
  $('retry-sync').addEventListener('click',()=>{if(!conflict){if(commandPending)void execute(commandPending.changes,commandPending.replacement);else sync.retry();}});
  $('download-pending').addEventListener('click',()=>{
    if(!repo){void downloadBackup(getState());return;}
    const pending=commandPending?{format:'zorval-pending-v2',revision:sync.revision,...commandPending}:repo.pending(getState());
    const url=URL.createObjectURL(new Blob([JSON.stringify(pending)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='zorval-cambios-pendientes.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  $('reload-cloud').addEventListener('click',()=>location.reload());
  $('logout').addEventListener('click',async()=>{
    $('logout').disabled=true;
    try{await sync.flush();const {error}=await context.client.auth.signOut({scope:"local"});if(error)throw error;location.replace(location.pathname);}
    catch{toast('No se cerró la sesión. Revisa la conexión y guarda los cambios pendientes.');}
    finally{$('logout').disabled=false;}
  });
  window.addEventListener('beforeunload',event=>{if(sync.dirty||commandPending){event.preventDefault();event.returnValue='';}});
  async function refresh(canRefresh=()=>true){
    if(refreshing)return refreshing;
    if(!repo||!idle()||!canRefresh())return false;
    const started=generation;
    refreshing=(async()=>{
      try{
        const version=await repo.refresh(()=>generation===started&&idle()&&canRefresh());
        if(version===null)return false;
        sync.setRevision(version);return true;
      }finally{refreshing=null;}
    })();
    return refreshing;
  }
  return {execute,refresh,get busy(){return !idle();},replace:state=>execute(state,true),save(){try{generation++;sync.enqueue(normalizeState(getState()));return true;}catch{toast('No se pudieron preparar los datos para guardar.');return false;}}};
}
export function downloadBackup(state){
  const url=URL.createObjectURL(new Blob([JSON.stringify(normalizeState(state),null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='zorval-respaldo.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
