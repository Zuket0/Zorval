import {createSyncController} from './sync-controller.js';
import {normalizeState} from './finance-state.js';

export function setupCloudPersistence({context,getState,toast}){
  const $=id=>document.getElementById(id);
  const notice=$('sync-notice');
  let conflict=false;
  const sync=createSyncController({
    revision:context.revision,
    async persist(snapshot,revision){
      const {data,error}=await context.client.rpc('save_finance_workspace',{p_state:snapshot,p_revision:revision});
      if(error)throw error;
      if(!Number.isSafeInteger(data)||data<=revision)throw new Error('Invalid revision');
      return data;
    },
    onStatus(status){
      notice.hidden=false;notice.dataset.status=status;
      $('sync-message').textContent={saving:'Guardando…',saved:'Guardado en tu cuenta',error:'Cambios pendientes de guardar'}[status];
      $('retry-sync').hidden=status!=='error'||conflict;
      $('download-pending').hidden=status!=='error';$('reload-cloud').hidden=status!=='error';
    },
    onFailure(error){
      conflict=error?.code==='40001';
      $('retry-sync').hidden=conflict;
      $('sync-message').textContent=conflict?'Hay cambios de otra sesión. Descarga un respaldo antes de recargar.':'No se pudo guardar en tu cuenta. Reintenta o descarga un respaldo.';
    }
  });
  $('retry-sync').addEventListener('click',()=>{if(!conflict)sync.retry();});
  $('download-pending').addEventListener('click',()=>downloadBackup(getState()));
  $('reload-cloud').addEventListener('click',()=>location.reload());
  $('logout').addEventListener('click',async()=>{
    $('logout').disabled=true;
    try{await sync.flush();const {error}=await context.client.auth.signOut({scope:"local"});if(error)throw error;location.replace(location.pathname);}
    catch{toast('No se cerró la sesión. Revisa la conexión y guarda los cambios pendientes.');}
    finally{$('logout').disabled=false;}
  });
  window.addEventListener('beforeunload',event=>{if(sync.dirty){event.preventDefault();event.returnValue='';}});
  return {save(){try{sync.enqueue(normalizeState(getState()));return true;}catch{toast('No se pudieron preparar los datos para guardar.');return false;}}};
}
export function downloadBackup(state){
  const url=URL.createObjectURL(new Blob([JSON.stringify(normalizeState(state),null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='zorval-respaldo.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
