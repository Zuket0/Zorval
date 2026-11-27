
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const d=new Date(value+'T12:00:00');return !Number.isNaN(+d)&&iso(d)===value?d:null;};
export function setupDatePickers(){
  document.querySelectorAll('input[type="date"]').forEach(input=>{
    const valueProperty=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
    const required=input.required;
    input.type='hidden';input.required=false;
    const field=document.createElement('input');
    field.type='text';field.className='date-picker-input';field.placeholder='dd/mm/aaaa';field.inputMode='numeric';field.required=required;
    field.setAttribute('aria-label',input.closest('label')?.childNodes[0]?.textContent.trim()||'Fecha');
    field.setAttribute('aria-haspopup','dialog');field.setAttribute('aria-expanded','false');
    input.after(field);
    const popup=document.createElement('div');popup.className='date-picker';popup.id=input.id+'-calendar';popup.setAttribute('popover','auto');popup.setAttribute('role','dialog');popup.setAttribute('aria-label','Seleccionar fecha');
    field.setAttribute('aria-controls',popup.id);(input.closest('dialog')||document.body).append(popup);
    let shown=new Date(),viewMonth=shown.getMonth(),viewYear=shown.getFullYear();
    const sync=()=>{const d=parse(input.value);field.value=d?`${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}`:'';field.setCustomValidity('');};
    Object.defineProperty(input,'value',{get(){return valueProperty.get.call(this);},set(value){valueProperty.set.call(this,value);sync();}});
    const position=()=>{const r=field.getBoundingClientRect(),width=Math.min(332,window.innerWidth-24),height=popup.getBoundingClientRect().height;popup.style.width=width+'px';popup.style.left=Math.max(12,Math.min(r.left,window.innerWidth-width-12))+'px';popup.style.top=(r.bottom+8+height>window.innerHeight&&r.top>height?Math.max(12,r.top-height-8):Math.max(12,Math.min(r.bottom+8,window.innerHeight-height-12)))+'px';};
    const select=d=>{input.value=iso(d);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));popup.hidePopover();field.focus();};
    const button=(text,label,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',label);b.addEventListener('click',action);return b;};
    const allowed=d=>(!input.min||iso(d)>=input.min)&&(!input.max||iso(d)<=input.max);
    const render=()=>{
      popup.replaceChildren();
      const header=document.createElement('div');header.className='calendar-header';
      const shift=n=>{const d=new Date(viewYear,viewMonth+n,1);viewMonth=d.getMonth();viewYear=d.getFullYear();render();position();};
      header.append(button('‹','Mes anterior',()=>shift(-1)));
      const month=document.createElement('select');month.setAttribute('aria-label','Mes del calendario');
      months.forEach((name,i)=>month.add(new Option(name,String(i))));month.value=String(viewMonth);month.addEventListener('change',()=>{viewMonth=Number(month.value);render();});
      const year=document.createElement('input');year.type='number';year.className='calendar-year';year.setAttribute('aria-label','Año del calendario');year.min='1';year.max='9999';year.value=viewYear;
      year.addEventListener('change',()=>{const n=Number(year.value);if(Number.isInteger(n)&&n>=1&&n<=9999){viewYear=n;render();}});
      header.append(month,year,button('›','Mes siguiente',()=>shift(1)));popup.append(header);
      const grid=document.createElement('div');grid.className='calendar-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label',months[viewMonth]+' '+viewYear);
      ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].forEach(day=>{const label=document.createElement('span');label.className='calendar-weekday';label.textContent=day;grid.append(label);});
      const first=new Date(viewYear,viewMonth,1),offset=(first.getDay()+6)%7,selected=input.value,today=iso(new Date());
      for(let i=0;i<42;i++){
        const d=new Date(viewYear,viewMonth,i-offset+1,12),date=iso(d);
        const b=button(String(d.getDate()),d.toLocaleDateString('es-PE',{day:'numeric',month:'long',year:'numeric'}),()=>select(d));
        b.className='calendar-day';b.classList.toggle('outside',d.getMonth()!==viewMonth);b.classList.toggle('selected',date===selected);b.disabled=!allowed(d);
        b.setAttribute('aria-pressed',String(date===selected));if(date===today)b.setAttribute('aria-current','date');
        b.addEventListener('keydown',event=>{
          const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];if(!delta)return;
          event.preventDefault();const next=new Date(d);next.setDate(d.getDate()+delta);viewMonth=next.getMonth();viewYear=next.getFullYear();render();
          [...popup.querySelectorAll('.calendar-day')].find(el=>el.getAttribute('aria-label')===next.toLocaleDateString('es-PE',{day:'numeric',month:'long',year:'numeric'}))?.focus();
        });grid.append(b);
      }popup.append(grid);
    };
    const open=()=>{if(popup.matches(':popover-open'))return;const d=parse(input.value)||new Date();viewMonth=d.getMonth();viewYear=d.getFullYear();render();popup.showPopover();position();};
    field.addEventListener('click',open);
    field.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();open();popup.querySelector('.selected, .calendar-day:not(.outside):not(:disabled)')?.focus();}if(event.key==='Escape')popup.hidePopover();});
    field.addEventListener('input',()=>{
      const match=field.value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/),value=match?`${match[3]}-${match[2]}-${match[1]}`:'';
      const d=parse(value),valid=d&&allowed(d);
      valueProperty.set.call(input,valid?value:'');
      field.setCustomValidity(field.value&&!valid?'Escribe una fecha válida: dd/mm/aaaa.':'');
      if(valid)input.dispatchEvent(new Event('change',{bubbles:true}));
    });
    popup.addEventListener('toggle',()=>field.setAttribute('aria-expanded',String(popup.matches(':popover-open'))));
    input.addEventListener('change',sync);input.form?.addEventListener('reset',()=>queueMicrotask(sync));
    window.addEventListener('resize',()=>{if(popup.matches(':popover-open'))position();});
    document.addEventListener('scroll',()=>{if(popup.matches(':popover-open'))position();},true);
    // A calendar opened from a modal must close together with that modal.
    input.closest('dialog')?.addEventListener('close',()=>popup.hidePopover());
    sync();
  });
}
