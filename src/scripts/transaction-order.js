export function orderedTransactions(transactions,order=[]){
  const ranks=new Map((Array.isArray(order)?order:[]).map((id,index)=>[id,index]));
  return [...transactions].sort((a,b)=>b.date.localeCompare(a.date)||(
    ranks.has(a.id)&&ranks.has(b.id)?ranks.get(a.id)-ranks.get(b.id):
    ranks.has(a.id)?1:ranks.has(b.id)?-1:(b.created||0)-(a.created||0)));
}
export function reorderTransactions(transactions,order,id,targetId,after=false){
  const rows=orderedTransactions(transactions,order),item=rows.find(t=>t.id===id),target=rows.find(t=>t.id===targetId);
  if(!item||!target||id===targetId||item.date!==target.date)return null;
  const result=rows.filter(t=>t.id!==id);result.splice(result.findIndex(t=>t.id===targetId)+(after?1:0),0,item);
  if(result.every((t,i)=>t.id===rows[i].id))return null;
  return result.map(t=>t.id);
}
export function setupTransactionOrder({onMove}){
  let cancelActive=null;
  const list=()=>document.getElementById('history');
  function bind(handle,card,account){
    const getAccounts=()=>[...list().querySelectorAll("[data-transaction-id]")].filter(row=>row.dataset.date===account.date).map(row=>({id:row.dataset.transactionId}));
    const commit=index=>{const others=getAccounts().filter(item=>item.id!==account.id);if(others.length)onMove(account.id,others[Math.min(index,others.length-1)].id,index>=others.length);};
    handle.addEventListener('click',event=>event.stopPropagation());
    handle.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();
      const accounts=getAccounts(),index=accounts.findIndex(item=>item.id===account.id);
      commit(Math.max(0,Math.min(accounts.length-1,event.key==='Home'?0:event.key==='End'?accounts.length-1:index+(event.key==='ArrowUp'?-1:1))));
    });
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary||getAccounts().length<2)return;cancelActive?.();
      const pointerId=event.pointerId,startX=event.clientX,startY=event.clientY,rect=card.getBoundingClientRect();
      let valid=true;let x=startX,y=startY,active=false,index=getAccounts().findIndex(item=>item.id===account.id),preview=null,frame=0;
      const position=()=>{if(!preview)return;preview.style.left=`${Math.max(8,Math.min(x-(startX-rect.left),window.innerWidth-rect.width-8))}px`;preview.style.top=`${y-(startY-rect.top)}px`;};
      const clear=()=>list().querySelectorAll('.transaction-drop-before,.transaction-drop-after').forEach(el=>el.classList.remove('transaction-drop-before','transaction-drop-after'));
      const target=()=>{const hit=document.elementFromPoint(x,y)?.closest("[data-transaction-id]");valid=!!hit&&hit.dataset.date===account.date;const cards=[...list().querySelectorAll('[data-transaction-id]')].filter(el=>el!==card&&el.dataset.date===account.date);index=cards.findIndex(el=>{const r=el.getBoundingClientRect();return y<r.top+r.height/2;});if(index<0)index=cards.length;clear();if(!valid)return;if(index<cards.length)cards[index].classList.add('transaction-drop-before');else cards.at(-1)?.classList.add('transaction-drop-after');};
      const tick=()=>{if(active){const speed=y<70?-Math.ceil((70-y)/6):y>window.innerHeight-70?Math.ceil((y-window.innerHeight+70)/6):0;if(speed)window.scrollBy(0,Math.max(-16,Math.min(16,speed)));target();}frame=requestAnimationFrame(tick);};
      const cleanup=()=>{cancelAnimationFrame(frame);preview?.remove();clear();card.classList.remove('transaction-is-dragging');document.body.classList.remove('transaction-dragging');window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);window.removeEventListener('keydown',escape);if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);cancelActive=null;};
      const move=e=>{
        if(e.pointerId!==pointerId)return;x=e.clientX;y=e.clientY;
        if(!active&&Math.hypot(x-startX,y-startY)>6){active=true;preview=document.createElement('div');preview.className='transaction-drag-preview';const table=document.createElement('table'),body=document.createElement('tbody'),clone=card.cloneNode(true);[...clone.cells].forEach((cell,i)=>{cell.style.width=card.cells[i].getBoundingClientRect().width+'px';cell.style.minWidth=cell.style.width;});body.append(clone);table.append(body);preview.append(table);preview.setAttribute('aria-hidden','true');preview.inert=true;preview.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));preview.style.width=`${rect.width}px`;document.body.append(preview);card.classList.add('transaction-is-dragging');document.body.classList.add('transaction-dragging');frame=requestAnimationFrame(tick);}
        if(active){e.preventDefault();position();target();}
      };
      const finish=e=>{if(e.pointerId!==pointerId)return;const changed=active;cleanup();if(changed&&valid)commit(index);};
      const cancel=()=>cleanup(),escape=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
      cancelActive=cancel;handle.setPointerCapture(pointerId);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',escape);
    });
  }
  return {bind,cancel:()=>cancelActive?.()};
}
