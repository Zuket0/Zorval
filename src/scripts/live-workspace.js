import {createWorkspaceWatcher} from './workspace-watcher.js';

export function setupLiveWorkspace({context,persistence,canRefresh}){
  if(!context?.relational)return;
  let signedIn=true;
  const watcher=createWorkspaceWatcher({
    readRevision:()=>context.relational.remoteRevision(),
    getRevision:()=>context.relational.revision,
    refresh:()=>persistence.refresh(()=>signedIn&&!document.hidden&&document.body.hasAttribute('data-auth-ready')&&canRefresh()),
    canRefresh,
    visible:()=>signedIn&&!document.hidden&&document.body.hasAttribute('data-auth-ready'),
    online:()=>navigator.onLine!==false
  });
  const wake=()=>watcher.wake();
  document.addEventListener('visibilitychange',wake);
  document.addEventListener('focusout',wake);
  document.addEventListener('close',wake,true);
  window.addEventListener('focus',wake);
  window.addEventListener('online',wake);
  window.addEventListener('offline',wake);
  window.addEventListener('pagehide',()=>watcher.stop());
  window.addEventListener('pageshow',()=>{if(signedIn)watcher.start();});
  context.client.auth.onAuthStateChange((_event,session)=>{
    if(!session||session.user.id!==context.user.id){signedIn=false;watcher.stop();}
  });
  // Auth reveals the app after the dynamic import of app.js completes.
  setTimeout(()=>{if(signedIn)watcher.start();},0);
}
