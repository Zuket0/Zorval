export function setupAccountOrder({getAccounts,onMove}){
  let cancelActive=null;
  const list=()=>document.getElementById('settings-accounts');
  function bind(handle,card,account){
    handle.addEventListener('click',event=>event.stopPropagation());
    handle.addEventListener('keydown',event=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;event.preventDefault();
      const accounts=getAccounts(),index=accounts.findIndex(item=>item.id===account.id);
      onMove(account.id,Math.max(0,Math.min(accounts.length-1,event.key==='Home'?0:event.key==='End'?accounts.length-1:index+(event.key==='ArrowUp'?-1:1))));
    });
    handle.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary||getAccounts().length<2)return;cancelActive?.();
      const pointerId=event.pointerId,startX=event.clientX,startY=event.clientY,rect=card.getBoundingClientRect();
      let x=startX,y=startY,active=false,index=getAccounts().findIndex(item=>item.id===account.id),preview=null,frame=0;
      const position=()=>{if(!preview)return;preview.style.left=`${Math.max(8,Math.min(x-(startX-rect.left),window.innerWidth-rect.width-8))}px`;preview.style.top=`${y-(startY-rect.top)}px`;};
      const clear=()=>list().querySelectorAll('.account-drop-before,.account-drop-after').forEach(el=>el.classList.remove('account-drop-before','account-drop-after'));
      const target=()=>{const cards=[...list().querySelectorAll('.settings-account-card')].filter(el=>el!==card);index=cards.findIndex(el=>{const r=el.getBoundingClientRect();return y<r.top+r.height/2;});if(index<0)index=cards.length;clear();if(index<cards.length)cards[index].classList.add('account-drop-before');else cards.at(-1)?.classList.add('account-drop-after');};
      const tick=()=>{if(active){const speed=y<70?-Math.ceil((70-y)/6):y>window.innerHeight-70?Math.ceil((y-window.innerHeight+70)/6):0;if(speed)window.scrollBy(0,Math.max(-16,Math.min(16,speed)));target();}frame=requestAnimationFrame(tick);};
      const cleanup=()=>{cancelAnimationFrame(frame);preview?.remove();clear();card.classList.remove('account-is-dragging');document.body.classList.remove('account-dragging');window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',cancel);window.removeEventListener('keydown',escape);if(handle.hasPointerCapture(pointerId))handle.releasePointerCapture(pointerId);cancelActive=null;};
      const move=e=>{
        if(e.pointerId!==pointerId)return;x=e.clientX;y=e.clientY;
        if(!active&&Math.hypot(x-startX,y-startY)>6){active=true;preview=card.cloneNode(true);preview.className='account-card settings-account-card account-drag-preview';preview.setAttribute('aria-hidden','true');preview.inert=true;preview.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));preview.style.width=`${rect.width}px`;document.body.append(preview);card.classList.add('account-is-dragging');document.body.classList.add('account-dragging');frame=requestAnimationFrame(tick);}
        if(active){e.preventDefault();position();target();}
      };
      const finish=e=>{if(e.pointerId!==pointerId)return;const changed=active;cleanup();if(changed)onMove(account.id,index);};
      const cancel=()=>cleanup(),escape=e=>{if(e.key==='Escape'){e.preventDefault();cancel();}};
      cancelActive=cancel;handle.setPointerCapture(pointerId);window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',cancel);window.addEventListener('keydown',escape);
    });
  }
  return {bind,cancel:()=>cancelActive?.()};
}
