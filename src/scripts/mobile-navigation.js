
export function setupMobileNavigation(){
  const sidebar=document.getElementById('sidebar'),main=document.getElementById('main-content'),open=document.getElementById('open-sidebar'),close=document.getElementById('close-sidebar'),backdrop=document.getElementById('sidebar-backdrop');
  const mobile=matchMedia('(max-width:1020px)');
  let expanded=false;
  const setOpen=(value,restore=true)=>{
    expanded=value&&mobile.matches;
    document.body.classList.toggle('menu-open',expanded);
    backdrop.hidden=!expanded;
    open.setAttribute('aria-expanded',String(expanded));
    sidebar.inert=mobile.matches&&!expanded;
    main.inert=expanded;
    if(expanded){sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true');close.focus();}
    else{sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal');if(restore&&mobile.matches)open.focus();}
  };
  open.addEventListener('click',()=>setOpen(!expanded));
  close.addEventListener('click',()=>setOpen(false));
  backdrop.addEventListener('click',()=>setOpen(false));
  sidebar.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{
    if(!mobile.matches)return;setOpen(false,false);const heading=document.getElementById('breadcrumb');heading.tabIndex=-1;heading.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});
  }));
  document.addEventListener('keydown',event=>{
    if(!expanded)return;
    if(event.key==='Escape'){event.preventDefault();setOpen(false);}
    if(event.key==='Tab'){
      const items=[...sidebar.querySelectorAll('button,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length);
      const first=items[0],last=items.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  });
  mobile.addEventListener('change',()=>setOpen(false,false));
  setOpen(false,false);
}
