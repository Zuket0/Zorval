import {normalizeState} from './finance-state.js';
import {downloadBackup} from './cloud-persistence.js';

export function setupLocalImport({getState,replaceState}){
  const $=id=>document.getElementById(id);
  let pending=null;
  const open=value=>{
    try{pending=normalizeState(value);$('import-error').textContent='';$('import-summary').textContent=`${pending.accounts.length} cuentas y ${pending.transactions.length} transacciones. Se reemplazarán los datos de esta cuenta.`;$('import-dialog').showModal();}
    catch{$('import-error').textContent='No se pudo leer un respaldo válido de Zorval.';}
  };
  $('backup-workspace').addEventListener('click',()=>downloadBackup(getState()));
  $('import-backup').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{if(file.size>8*1024*1024)throw new Error('File too large');open(JSON.parse(await file.text()));}
    catch{$('import-error').textContent='Elige un respaldo JSON de Zorval de hasta 8 MB.';}finally{event.target.value='';}
  });
  $('import-local-data').addEventListener('click',()=>{
    try{const raw=localStorage.getItem('claro-finanzas-v1');if(!raw){$('import-error').textContent='No hay datos locales guardados en este navegador y dirección.';return;}open(JSON.parse(raw));}
    catch{$('import-error').textContent='No se pudieron recuperar los datos locales.';}
  });
  $('cancel-import').addEventListener('click',()=>$('import-dialog').close());
  $('confirm-import').addEventListener('click',()=>{if(!pending)return;replaceState(pending);$('import-dialog').close();});
  $('import-dialog').addEventListener('close',()=>{pending=null;});
}
