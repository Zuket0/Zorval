import {normalizeState} from './finance-state.js';
import {downloadBackup} from './cloud-persistence.js';

export function setupLocalImport({getState,replaceState,exportState,applyPending}){
  const $=id=>document.getElementById(id);
  let pending=null;
  const open=value=>{
    if(value?.format==='zorval-pending-v2'&&applyPending){pending=value;$('import-error').textContent='';$('import-summary').textContent='Se aplicarán los cambios pendientes del respaldo a tu cuenta actual.';$('import-dialog').showModal();return;}
    try{pending=normalizeState(value);$('import-error').textContent='';$('import-summary').textContent=`${pending.accounts.length} cuentas y ${pending.transactions.length} transacciones. Se reemplazarán los datos de esta cuenta.`;$('import-dialog').showModal();}
    catch{$('import-error').textContent='No se pudo leer un respaldo válido de Zorval.';}
  };
  $('backup-workspace').addEventListener('click',async()=>{try{downloadBackup(exportState?await exportState():getState());}catch{$('import-error').textContent='No se pudo descargar el respaldo completo. Revisa la conexión.';}});
  $('import-backup').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{if(file.size>64*1024*1024)throw new Error('File too large');open(JSON.parse(await file.text()));}
    catch{$('import-error').textContent='Elige un respaldo JSON de Zorval de hasta 64 MB.';}finally{event.target.value='';}
  });
  $('import-local-data').addEventListener('click',()=>{
    try{const raw=localStorage.getItem('claro-finanzas-v1');if(!raw){$('import-error').textContent='No hay datos locales guardados en este navegador y dirección.';return;}open(JSON.parse(raw));}
    catch{$('import-error').textContent='No se pudieron recuperar los datos locales.';}
  });
  $('cancel-import').addEventListener('click',()=>$('import-dialog').close());
  $('confirm-import').addEventListener('click',async()=>{if(!pending)return;try{const ok=await (pending.format==='zorval-pending-v2'?applyPending(pending):replaceState(pending));if(ok!==false)$('import-dialog').close();}catch{$('import-error').textContent='No se pudo importar el respaldo.';}});
  $('import-dialog').addEventListener('close',()=>{pending=null;});
}
