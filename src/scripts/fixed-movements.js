const $ = id => document.getElementById(id);
export function isValidFixed(item) {
  return item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim().length > 0 && ['income','expense'].includes(item.type) && typeof item.category === 'string' && Array.isArray(item.parts) && [1,2].includes(item.parts.length) && item.parts.every(part => part && Number.isSafeInteger(part.amount) && part.amount > 0) && Number.isSafeInteger(item.parts.reduce((sum,part)=>sum+part.amount,0));
}
export function createParts(total, split, firstAmount) {
  if(!Number.isSafeInteger(total) || total <= 0) throw new Error('Revisa el monto mensual.');
  if(!split) return [{amount:total}];
  if(!Number.isSafeInteger(firstAmount) || firstAmount <= 0 || firstAmount >= total) throw new Error('Ambos pagos deben ser mayores a cero y sumar el monto mensual.');
  return [{amount:firstAmount},{amount:total-firstAmount}];
}
export function setupFixedMovements({state,money,localDate,save,toast,render,navigate,node,icon,categoriesFor,onRecorded,commitments}) {
  let editingId=null;
  let selected=null;
  const cents=id=>Math.round(Number($(id).value)*100);
  const partLabel=(item,index)=>item.parts.length===2?(index===0?'Quincena':'Fin de mes'):'Pago mensual';
  function updateCategories(value){$('fixed-category').replaceChildren(...categoriesFor($('fixed-type').value).map(c=>new Option(c,c)));if(value && categoriesFor($('fixed-type').value).includes(value))$('fixed-category').value=value;}
  function updateSplit(resetAmount=false){
    const split=$('fixed-mode').value==='split';
    const scheduled=!split && $('fixed-type').value==='expense';
    $('fixed-due-field').hidden=!scheduled;
    $('fixed-due-day').disabled=!scheduled;
    $('fixed-split-fields').hidden=!split;
    $('fixed-first-amount').required=split;
    $('fixed-first-amount').disabled=!split;
    $('fixed-first-amount').setCustomValidity('');
    if(resetAmount)$('fixed-first-amount').value=(Math.floor(cents('fixed-amount')/2)/100).toFixed(2);
    $('fixed-remainder').textContent=money(cents('fixed-amount')-cents('fixed-first-amount'));
  }
  function resetForm(){editingId=null;$('fixed-form').reset();$('fixed-name').setCustomValidity('');$('fixed-form-title').textContent='Nuevo movimiento fijo';$('save-fixed').replaceChildren(icon('plus'),document.createTextNode('Guardar movimiento fijo'));$('cancel-fixed-edit').hidden=true;updateCategories();updateSplit();}
  function edit(item){
    editingId=item.id;$('fixed-due-day').value=item.dueDay??'';$('fixed-name').setCustomValidity('');$('fixed-name').value=item.name;$('fixed-type').value=item.type;updateCategories(item.category);
    $('fixed-amount').value=(item.parts.reduce((sum,p)=>sum+p.amount,0)/100).toFixed(2);$('fixed-mode').value=item.parts.length===2?'split':'single';
    $('fixed-first-amount').value=(item.parts[0].amount/100).toFixed(2);
    $('fixed-form-title').textContent='Editar movimiento fijo';$('save-fixed').textContent='Guardar cambios';$('cancel-fixed-edit').hidden=false;updateSplit();$('fixed-name').focus();
  }
  function renderFixed(){
    $('fixed-count').textContent=state.fixedMovements.length;
    $('fixed-list').replaceChildren(...state.fixedMovements.map(item=>{
      const row=node('tr');const name=node('td','fixed-name-cell');name.append(node('strong','',item.name),node('small','',item.category));
      const kind=node('td');kind.append(node('span',`type-badge ${item.type}`,item.type==='income'?'Ingreso':'Gasto'));
      const schedule=node('td','fixed-schedule');if(item.dueDay)schedule.append(node('small','','Día '+item.dueDay+' de cada mes'));item.parts.forEach((part,index)=>{const line=node('div');line.append(node('strong','',`${money(part.amount)} · ${partLabel(item,index)}`));schedule.append(line);});
      const total=node('td',`money ${item.type==='expense'?'out':''}`,money(item.parts.reduce((sum,p)=>sum+p.amount,0)));
      const actions=node('td');const buttons=node('div','row-actions');const editButton=node('button','icon-button');editButton.append(icon('edit'));editButton.title='Editar';editButton.setAttribute('aria-label',`Editar movimiento fijo ${item.name}`);editButton.addEventListener('click',()=>edit(item));
      const remove=node('button','icon-button danger-button');remove.append(icon('trash'));remove.title='Eliminar';remove.setAttribute('aria-label',`Eliminar movimiento fijo ${item.name}`);remove.addEventListener('click',()=>{if(!confirm('¿Eliminar este movimiento fijo? Las transacciones que ya registraste se conservarán.'))return;state.fixedMovements=state.fixedMovements.filter(t=>t.id!==item.id);if(editingId===item.id)resetForm();const saved=save();render();if(saved)toast('Movimiento fijo eliminado.');});
      buttons.append(editButton,remove);actions.append(buttons);row.append(name,kind,schedule,total,actions);return row;
    }));
    if(!state.fixedMovements.length){const row=node('tr');const cell=node('td','empty');cell.colSpan=5;cell.append(node('strong','','Sin movimientos fijos'));row.append(cell);$('fixed-list').append(row);}
    $('quick-fixed-select').replaceChildren(new Option(state.fixedMovements.length?'Selecciona un acceso rápido…':'Aún no hay movimientos fijos',''),...state.fixedMovements.flatMap(item=>item.parts.map((part,index)=>new Option(`${item.type==='income'?'+':'−'} ${item.name}${item.parts.length===2?' · '+partLabel(item,index):''} · ${money(part.amount)}`,JSON.stringify([item.id,index])))));
    $('quick-fixed-select').disabled=!state.fixedMovements.length;
  }
  $('fixed-type').addEventListener('change',()=>{updateCategories();updateSplit();});
  $('fixed-mode').addEventListener('change',()=>updateSplit(true));
  $('fixed-amount').addEventListener('input',()=>updateSplit(true));
  $('fixed-first-amount').addEventListener('input',()=>updateSplit());
  $('fixed-name').addEventListener('input',()=>$('fixed-name').setCustomValidity(''));
  $('cancel-fixed-edit').addEventListener('click',resetForm);
  $('fixed-form').addEventListener('submit',event=>{
    event.preventDefault();const name=$('fixed-name').value.trim();if(!name){$('fixed-name').setCustomValidity('Escribe un nombre.');$('fixed-name').reportValidity();return;}
    let parts;const split=$('fixed-mode').value==='split';
    try{parts=createParts(cents('fixed-amount'),split,cents('fixed-first-amount'));}catch(error){const field=$(split?'fixed-first-amount':'fixed-amount');field.setCustomValidity(error.message);field.reportValidity();return;}
    const item={id:editingId||crypto.randomUUID(),name,type:$('fixed-type').value,category:$('fixed-category').value,parts};
    const due=Number($('fixed-due-day').value);
    if(item.type==='expense' && !split && Number.isInteger(due) && due>=1 && due<=31)item.dueDay=due;
    if(!isValidFixed(item))return;
    const edited=!!editingId;if(edited)state.fixedMovements=state.fixedMovements.map(t=>t.id===editingId?item:t);else state.fixedMovements.push(item);
    const saved=save();resetForm();render();if(saved)toast(edited?'Movimiento fijo actualizado.':'Movimiento fijo creado.');
  });
  $('quick-fixed-select').addEventListener('change',()=>{
    if(!$('quick-fixed-select').value)return;
    openPayment(...JSON.parse($('quick-fixed-select').value));
  });
  function openPayment(id,index,month){
    const item=state.fixedMovements.find(t=>t.id===id);const part=item?.parts[index];if(!part)return;
    selected={id,index,month};$('use-fixed-form').reset();$('use-fixed-payment-amount').value=(part.amount/100).toFixed(2);$('use-fixed-name').textContent=`${item.name} · ${partLabel(item,index)}`;$('use-fixed-type').textContent=item.type==='income'?'Ingreso':'Gasto';$('use-fixed-amount').textContent=money(part.amount);$('use-fixed-amount').className=item.type==='expense'?'money out':'money';$('use-fixed-category').textContent=item.category;
    $('use-fixed-account').replaceChildren(new Option('Selecciona la cuenta…',''),...state.accounts.map(a=>new Option(a.name,a.id)));$('use-fixed-date').value=localDate();$('use-fixed-dialog').showModal();
  }
  $('close-use-fixed').addEventListener('click',()=>$('use-fixed-dialog').close());
  $('use-fixed-dialog').addEventListener('close',()=>{selected=null;$('quick-fixed-select').value='';});
  $('use-fixed-form').addEventListener('submit',event=>{
    event.preventDefault();if(!selected)return;
    const item=state.fixedMovements.find(t=>t.id===selected.id);const part=item?.parts[selected.index];const account=$('use-fixed-account').value;
    if(!part || !state.accounts.some(a=>a.id===account))return;
    const amount=cents('use-fixed-payment-amount');
    if(!Number.isSafeInteger(amount)||amount<=0)return;
    const date=$('use-fixed-date').value;
    const month=selected.month||(item.dueDay && date.slice(0,7));
    if(month && commitments.isPaid(item.id,month)){
      toast('Este compromiso ya tiene un pago registrado.');
      return;
    }
    state.transactions.push({id:month?commitments.paymentId(item.id,month):crypto.randomUUID(),type:item.type,amount,date,account,category:item.category,description:item.name+(item.parts.length===2?' · '+partLabel(item,selected.index):''),fixedId:item.id,fixedPart:selected.index,created:Date.now()});
    selected=null;const saved=save();onRecorded();$('use-fixed-dialog').close();render();navigate('Transacciones');if(saved)toast('Movimiento registrado.');
  });
  resetForm();
  return {render:renderFixed,openPayment};
}
