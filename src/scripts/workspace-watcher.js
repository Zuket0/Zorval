// Check one indexed revision value; fetch the workspace only when another client changed it.
export function createWorkspaceWatcher({readRevision,getRevision,refresh,canRefresh=()=>true,visible=()=>true,online=()=>true,interval=5000,setTimer=setTimeout,clearTimer=clearTimeout}){
  let stopped=true,timer=null,running=null,delay=interval,wakeAgain=false;
  function schedule(wait){
    if(stopped||!visible()||!online())return;
    if(timer!==null)clearTimer(timer);
    timer=setTimer(()=>{timer=null;void check();},wait);
  }
  function check(){
    if(stopped)return Promise.resolve(false);
    if(running)return running;
    running=(async()=>{
      if(!visible()||!online()||!canRefresh())return false;
      try{
        const revision=await readRevision();
        if(!stopped&&visible()&&online()&&canRefresh()&&revision>getRevision())await refresh();
        delay=interval;return true;
      }catch{delay=Math.min(delay*2,60000);return false;}
    })().finally(()=>{running=null;const wait=wakeAgain?0:delay;wakeAgain=false;schedule(wait);});
    return running;
  }
  return {
    start(){if(!stopped)return;stopped=false;delay=interval;schedule(0);},
    wake(){if(stopped)return;if(timer!==null){clearTimer(timer);timer=null;}if(running)wakeAgain=true;else schedule(0);},
    stop(){stopped=true;wakeAgain=false;if(timer!==null){clearTimer(timer);timer=null;}},
    check
  };
}
