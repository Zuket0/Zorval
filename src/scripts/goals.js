const $=id=>document.getElementById(id);
export function validStoreUrl(value){if(!value)return '';try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.href:null;}catch{return null;}}
export function isValidGoal(goal){return goal && typeof goal.id==='string' && typeof goal.name==='string' && goal.name.trim().length>0 && Number.isSafeInteger(goal.cost) && goal.cost>0 && (goal.url===undefined || (typeof goal.url==='string' && validStoreUrl(goal.url)!==null)) && (goal.image===undefined || goal.image==='' || (typeof goal.image==='string' && ((goal.imagePath && /^https:\/\//.test(goal.image)) || /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(goal.image))));}
export function goalProgress(balance,cost){return {percent:Math.min(100,Math.max(0,balance/cost*100)),remaining:Math.max(0,cost-balance),reached:balance>=cost};}
async function prepareImage(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Elige una imagen JPG, PNG o WebP.');
  if(file.size>10*1024*1024)throw new Error('La imagen debe pesar menos de 10 MB.');
  const url=URL.createObjectURL(file);
  try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth||!image.naturalHeight)throw new Error();const scale=Math.min(1,1000/image.naturalWidth,800/image.naturalHeight);const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.82);}catch(error){throw new Error('No se pudo leer la imagen. Prueba con otra.');}finally{URL.revokeObjectURL(url);}
}
export function setupGoals({state,money,getBalance,save,toast,render,node,icon}){
  let editingId=null,image='',imagePath=null,imageVersion=0,loading=false;
  const showPreview=()=>{$('goal-image-preview').hidden=!image;if(image)$('goal-preview-img').src=image;else $('goal-preview-img').removeAttribute('src');};
  function open(goal=null){
    imageVersion++;loading=false;editingId=goal?.id??null;image=goal?.image||'';imagePath=goal?.imagePath||null;$('goal-form').reset();$('goal-name').setCustomValidity('');$('goal-url').setCustomValidity('');$('goal-image').setCustomValidity('');$('goal-name').value=goal?.name||'';$('goal-cost').value=goal?(goal.cost/100).toFixed(2):'';$('goal-url').value=goal?.url||'';$('goal-dialog-title').textContent=goal?'Editar meta':'Crear meta';$('save-goal').textContent=goal?'Guardar cambios':'Guardar meta';$('save-goal').disabled=false;showPreview();$('goal-dialog').showModal();
  }
  function renderGoals(){
    const balance=getBalance();$('goals-count').textContent=state.goals.length;
    $('goals-grid').replaceChildren(...state.goals.map(goal=>{
      const progress=goalProgress(balance,goal.cost);const card=node('article',`goal-card ${progress.reached?'reached':''}`);
      const media=node('div','goal-media');if(goal.image){const img=node('img','goal-product-image');img.src=goal.image;img.alt=goal.name;img.loading='lazy';media.append(img);}else{const placeholder=node('div','goal-placeholder');placeholder.append(icon('piggy'));media.append(placeholder);}
      if(goal.url){const link=node('a','goal-store-link');link.href=validStoreUrl(goal.url);link.target='_blank';link.rel='noopener noreferrer';link.title='Abrir tienda';link.setAttribute('aria-label',`Abrir tienda de ${goal.name}`);link.append(icon('external'));media.append(link);}
      const actions=node('div','goal-card-actions');const edit=node('button','goal-action');edit.append(icon('edit'));edit.title='Editar meta';edit.setAttribute('aria-label',`Editar meta ${goal.name}`);edit.addEventListener('click',()=>open(goal));const remove=node('button','goal-action goal-delete');remove.append(icon('trash'));remove.title='Eliminar meta';remove.setAttribute('aria-label',`Eliminar meta ${goal.name}`);remove.addEventListener('click',()=>{if(!confirm(`¿Eliminar la meta «${goal.name}»?`))return;const previous=state.goals;state.goals=state.goals.filter(item=>item.id!==goal.id);if(!save()){state.goals=previous;return;}render();toast('Meta eliminada.');});actions.append(edit,remove);media.append(actions);
      const content=node('div','goal-content');const heading=node('h3','',goal.name);content.append(heading,node('p','goal-cost',`Objetivo: ${money(goal.cost)}`));const bar=node('div','goal-progress');bar.setAttribute('role','progressbar');bar.setAttribute('aria-label',`Progreso de ${goal.name}`);bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow',String(Number(progress.percent.toFixed(1))));const fill=node('span');fill.style.width=`${progress.percent}%`;bar.append(fill);const status=node('div','goal-status');status.append(node('span',progress.reached?'goal-reached':'goal-missing',progress.reached?'Alcanzada':`Faltan ${money(progress.remaining)}`),node('strong','',`${progress.percent.toFixed(1)}%`));content.append(bar,status);card.append(media,content);return card;
    }));
    if(!state.goals.length){const empty=node('div','goals-empty panel');empty.append(icon('target'),node('h2','','Sin metas'));$('goals-grid').append(empty);}
  }
  $('create-goal').addEventListener('click',()=>open());$('close-goal').addEventListener('click',()=>$('goal-dialog').close());
  $('goal-dialog').addEventListener('close',()=>{imageVersion++;loading=false;});
  $('goal-name').addEventListener('input',()=>$('goal-name').setCustomValidity(''));$('goal-url').addEventListener('input',()=>$('goal-url').setCustomValidity(''));
  $('remove-goal-image').addEventListener('click',()=>{imageVersion++;image='';imagePath=null;loading=false;$('goal-image').value='';$('goal-image').setCustomValidity('');$('save-goal').disabled=false;showPreview();});
  $('goal-image').addEventListener('change',async()=>{
    const version=++imageVersion;const file=$('goal-image').files[0];$('goal-image').setCustomValidity('');if(!file)return;
    loading=true;$('save-goal').disabled=true;
    try{const prepared=await prepareImage(file);if(version!==imageVersion)return;image=prepared;imagePath=null;showPreview();}catch(error){if(version!==imageVersion)return;$('goal-image').value='';toast(error.message);}finally{if(version===imageVersion){loading=false;$('save-goal').disabled=false;}}
  });
  $('goal-form').addEventListener('submit',event=>{
    event.preventDefault();if(loading)return;
    const name=$('goal-name').value.trim();if(!name){$('goal-name').setCustomValidity('Escribe un nombre.');$('goal-name').reportValidity();return;}
    const url=validStoreUrl($('goal-url').value.trim());if(url===null){$('goal-url').setCustomValidity('Usa un enlace http:// o https:// válido.');$('goal-url').reportValidity();return;}
    const goal={id:editingId||crypto.randomUUID(),name,cost:Math.round(Number($('goal-cost').value)*100),image,url,...(imagePath?{imagePath}:{})};if(!isValidGoal(goal))return;
    const previous=state.goals;const edited=!!editingId;state.goals=edited?state.goals.map(item=>item.id===editingId?goal:item):[...state.goals,goal];
    if(!save()){state.goals=previous;toast('No se guardó la meta. Prueba con una imagen más pequeña.');return;}
    $('goal-dialog').close();render();toast(edited?'Meta actualizada.':'Meta creada.');
  });
  return {render:renderGoals};
}
