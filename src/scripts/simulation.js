const $=id=>document.getElementById(id);
export function isValidSimulation(item){return item && typeof item.id==='string' && ['income','expense'].includes(item.type) && Number.isSafeInteger(item.amount) && item.amount>0 && typeof item.description==='string' && item.description.trim().length>0;}
export function calculateSimulation(start,movements){
  let balance=start,income=0,expenses=0;
  const steps=movements.map((item,index)=>{
    if(item.type==='income'){balance+=item.amount;income+=item.amount;}else{balance-=item.amount;expenses+=item.amount;}
    return {...item,step:index+1,balance};
  });
  return {start,final:balance,income,expenses,steps};
}
export function reorderSimulation(movements,id,displayIndex){
  const visible=[...movements].reverse();const from=visible.findIndex(item=>item.id===id);
  if(from<0 || !Number.isInteger(displayIndex))return movements;
  const [item]=visible.splice(from,1);visible.splice(Math.max(0,Math.min(displayIndex,visible.length)),0,item);
  return visible.reverse();
}
export function setupSimulation({state,money,getBalance,save,toast,render,node,icon}){
  let editingId=null;
  let cancelDrag=null;
  function commitOrder(id,index,focus=false){
    const reordered=reorderSimulation(state.simulation,id,index);
    if(reordered.every((item,i)=>item.id===state.simulation[i].id))return;
    state.simulation=reordered;const saved=save();render();
    if(focus)[...$('simulation-list').querySelectorAll('.simulation-grip')].find(button=>button.dataset.id===id)?.focus();
    if(saved)toast('Orden actualizado.');
  }
  function enableReordering(handle,row,item){
    handle.addEventListener('click',event=>event.stopPropagation());
    handle.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
      event.preventDefault();const visible=[...state.simulation].reverse();const index=visible.findIndex(entry=>entry.id===item.id);
      commitOrder(item.id,event.key==='Home'?0:event.key==='End'?visible.length-1:index+(event.key==='ArrowUp'?-1:1),true);
    });
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0 || !event.isPrimary || state.simulation.length<2)return;
      cancelDrag?.();
      const startX=event.clientX,startY=event.clientY,pointerId=event.pointerId;
      let x=startX,y=startY,active=false,targetIndex=[...state.simulation].reverse().findIndex(entry=>entry.id===item.id),frame=0,preview=null;
      const rowRect=row.getBoundingClientRect();
      const scale=Math.min(1,(window.innerWidth-24)/rowRect.width);
      const offsetX=(startX-rowRect.left)*scale,offsetY=(startY-rowRect.top)*scale;
      const positionPreview=()=>{if(!preview)return;const left=Math.max(8,Math.min(x-offsetX,window.innerWidth-rowRect.width*scale-8));preview.style.left=`${left}px`;preview.style.top=`${y-offsetY}px`;};
      const createPreview=()=>{
        preview=node('div','simulation-drag-preview');preview.setAttribute('aria-hidden','true');preview.inert=true;
        const table=node('table','simulation-table');const body=node('tbody');const clone=row.cloneNode(true);
        clone.className='simulation-row';clone.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
        [...clone.cells].forEach((cell,index)=>{const width=row.cells[index].getBoundingClientRect().width;cell.style.width=`${width}px`;cell.style.minWidth=`${width}px`;cell.style.maxWidth=`${width}px`;});
        table.style.width=`${rowRect.width}px`;table.style.minWidth='0';body.append(clone);table.append(body);preview.append(table);
        preview.style.width=`${rowRect.width}px`;preview.style.transform=`scale(${scale})`;document.body.append(preview);positionPreview();
      };
      const clearMarkers=()=>{$('simulation-list').querySelectorAll('.drop-before,.drop-after').forEach(el=>el.classList.remove('drop-before','drop-after'));};
      const markTarget=()=>{
        const others=[...$('simulation-list').querySelectorAll('.simulation-row')].filter(entry=>entry!==row);
        targetIndex=others.findIndex(entry=>{const rect=entry.getBoundingClientRect();return y<rect.top+rect.height/2;});
        if(targetIndex<0)targetIndex=others.length;
        clearMarkers();if(targetIndex<others.length)others[targetIndex].classList.add('drop-before');else others.at(-1)?.classList.add('drop-after');
      };
      const tick=()=>{
        if(active){const edge=70;const speed=y<edge?-Math.ceil((edge-y)/6):y>window.innerHeight-edge?Math.ceil((y-window.innerHeight+edge)/6):0;if(speed)window.scrollBy(0,Math.max(-16,Math.min(16,speed)));markTarget();}
        frame=requestAnimationFrame(tick);
      };
      const cleanup=()=>{cancelAnimationFrame(frame);preview?.remove();preview=null;clearMarkers();row.classList.remove('is-dragging');document.body.classList.remove('simulation-dragging');handle.removeAttribute('data-dragging');window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);window.removeEventListener('keydown',escape);if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);cancelDrag=null;};
      const move=e=>{if(e.pointerId!==pointerId)return;x=e.clientX;y=e.clientY;if(!active&&Math.hypot(x-startX,y-startY)>6){active=true;createPreview();row.classList.add('is-dragging');document.body.classList.add('simulation-dragging');handle.dataset.dragging='true';frame=requestAnimationFrame(tick);}if(active){e.preventDefault();positionPreview();markTarget();}};
      const finish=e=>{if(e.pointerId!==pointerId)return;const changed=active;cleanup();if(changed)commitOrder(item.id,targetIndex,true);};
      const cancel=()=>cleanup();const escape=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
      cancelDrag=cancel;handle.setPointerCapture(pointerId);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',escape);
    });
  }
  function resetForm(){editingId=null;$('simulation-form').reset();$('simulation-description').setCustomValidity('');$('simulation-form-title').textContent='Añadir a la simulación';$('save-simulation').replaceChildren(icon('plus'),document.createTextNode('Añadir movimiento'));$('cancel-simulation-edit').hidden=true;}
  function edit(item){editingId=item.id;$('simulation-type').value=item.type;$('simulation-amount').value=(item.amount/100).toFixed(2);$('simulation-description').value=item.description;$('simulation-description').setCustomValidity('');$('simulation-form-title').textContent='Editar movimiento simulado';$('save-simulation').textContent='Guardar cambios';$('cancel-simulation-edit').hidden=false;$('simulation-description').focus();}
  function renderSimulation(){
    cancelDrag?.();
    const result=calculateSimulation(getBalance(),state.simulation);
    $('simulation-final').textContent=money(result.final);$('simulation-final').classList.toggle('negative',result.final<0);
    $('simulation-start').textContent=`Balance actual: ${money(result.start)}`;$('simulation-in').textContent=money(result.income);$('simulation-out').textContent=money(result.expenses);$('simulation-count').textContent=result.steps.length;
    $('reset-simulation').disabled=!result.steps.length;
    $('simulation-list').replaceChildren(...[...result.steps].reverse().map(item=>{
      const row=node('tr','simulation-row');
      const step=node('td');const stepGroup=node('div','simulation-order');const handle=node('button','simulation-grip');handle.type='button';handle.dataset.id=item.id;handle.append(icon('grip'));handle.title='Arrastra para cambiar de lugar. Con teclado: ↑ y ↓.';handle.setAttribute('aria-label',`Mover simulación ${item.description}`);handle.disabled=state.simulation.length<2;stepGroup.append(handle,node('span','simulation-step',String(item.step)));step.append(stepGroup);enableReordering(handle,row,item);
      const movement=node('td');const choose=node('button','simulation-movement');choose.type='button';choose.setAttribute('aria-haspopup','dialog');choose.setAttribute('aria-controls','simulation-projection-dialog');choose.setAttribute('aria-label',`Ver saldo hasta el paso ${item.step}: ${item.description}`);const symbol=node('span',`transaction-icon ${item.type==='expense'?'out':''}`);symbol.append(icon(item.type==='income'?'income':'expense'));const info=node('span');info.append(node('strong','',item.description),node('small','',item.type==='income'?'Ingreso simulado':'Gasto simulado'));choose.append(symbol,info);movement.append(choose);
      const amount=node('td',`money ${item.type==='expense'?'out':''}`,`${item.type==='income'?'+':'−'} ${money(item.amount)}`);
      const after=node('td',`simulation-running ${item.balance<0?'negative':''}`,money(item.balance));
      const actions=node('td');const buttons=node('div','row-actions');const editButton=node('button','icon-button');editButton.append(icon('edit'));editButton.setAttribute('aria-label',`Editar simulación ${item.description}`);editButton.title='Editar';editButton.addEventListener('click',()=>edit(item));
      const remove=node('button','icon-button danger-button');remove.append(icon('trash'));remove.setAttribute('aria-label',`Eliminar simulación ${item.description}`);remove.title='Eliminar';remove.addEventListener('click',()=>{state.simulation=state.simulation.filter(entry=>entry.id!==item.id);if(editingId===item.id)resetForm();const saved=save();render();if(saved)toast('Movimiento simulado eliminado.');});buttons.append(editButton,remove);actions.append(buttons);
      row.addEventListener('click',event=>{if(actions.contains(event.target)||step.contains(event.target))return;$('projection-description').textContent=`Después del movimiento «${item.description}», tu dinero estimado sería: ${money(item.balance)}.`;$('simulation-projection-dialog').showModal();});
      row.append(step,movement,amount,after,actions);return row;
    }));
    if(!result.steps.length){const row=node('tr');const cell=node('td','empty');cell.colSpan=5;cell.append(node('strong','','Sin movimientos simulados'));row.append(cell);$('simulation-list').append(row);}
  }
  $('simulation-description').addEventListener('input',()=>$('simulation-description').setCustomValidity(''));
  $('cancel-simulation-edit').addEventListener('click',resetForm);
  $('simulation-form').addEventListener('submit',event=>{
    event.preventDefault();const description=$('simulation-description').value.trim();if(!description){$('simulation-description').setCustomValidity('Escribe una descripción.');$('simulation-description').reportValidity();return;}
    const item={id:editingId||crypto.randomUUID(),type:$('simulation-type').value,amount:Math.round(Number($('simulation-amount').value)*100),description};if(!isValidSimulation(item))return;
    if(editingId)state.simulation=state.simulation.map(entry=>entry.id===editingId?item:entry);else state.simulation.push(item);
    const saved=save();resetForm();render();if(saved)toast('Simulación actualizada.');
  });
  $('reset-simulation').addEventListener('click',()=>{if(!state.simulation.length || !confirm('¿Reiniciar la simulación? Se quitarán únicamente los movimientos simulados.'))return;state.simulation=[];resetForm();const saved=save();render();if(saved)toast('Simulación reiniciada.');});
  return {render:renderSimulation};
}
