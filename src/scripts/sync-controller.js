export function createSyncController({revision, persist, onStatus=()=>{}, onFailure=()=>{}}) {
  let pending=null, running=null, failed=false;
  async function drain(){
    onStatus('saving');
    while(pending){
      const snapshot=pending;pending=null;
      try{revision=await persist(snapshot,revision);}
      catch(error){pending??=snapshot;failed=true;onStatus('error');onFailure(error);return;}
    }
    onStatus('saved');
  }
  function start(){
    if(running||failed||!pending)return;
    running=drain().finally(()=>{running=null;if(pending&&!failed)start();});
  }
  return {
    enqueue(snapshot){pending=structuredClone(snapshot);start();},
    retry(){failed=false;start();},
    async flush(){if(failed)throw new Error('Hay cambios sin guardar.');start();while(running)await running;if(failed)throw new Error('Hay cambios sin guardar.');},
    get dirty(){return !!pending||!!running;},
    get revision(){return revision;},
    setRevision(value){if(running||pending||failed)throw new Error('Guardado pendiente.');revision=value;}
  };
}
