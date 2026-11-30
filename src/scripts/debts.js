const $ = id => document.getElementById(id);
export const personKey = name => name.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('es');
export const debtGroupKey = debt => JSON.stringify([debt.kind,personKey(debt.person)]);
export function isValidDebt(debt) {
  return debt && typeof debt.id==='string' && typeof debt.person==='string' && debt.person.trim().length>0 && ['payable','receivable'].includes(debt.kind) && Number.isSafeInteger(debt.amount) && debt.amount>0 && typeof debt.description==='string' && /^\d{4}-\d{2}-\d{2}$/.test(debt.date);
}
export function groupDebts(debts,transactions) {
  const paid=new Map(debts.map(debt=>[debt.id,debt._paid||0]));
  for(const transaction of transactions){
    if(!Array.isArray(transaction.debtAllocations))continue;
    for(const allocation of transaction.debtAllocations){
      if(allocation && typeof allocation.debtId==='string' && Number.isSafeInteger(allocation.amount) && allocation.amount>0)paid.set(allocation.debtId,(paid.get(allocation.debtId)||0)+allocation.amount);
    }
  }
  const groups=new Map();
  for(const debt of debts){
    const key=debtGroupKey(debt);
    if(!groups.has(key))groups.set(key,{key,person:debt.person,kind:debt.kind,total:0,pending:0,debts:[],rank:null});
    const group=groups.get(key);const settled=Math.min(debt.amount,paid.get(debt.id)||0);const pending=debt.amount-settled;
    group.total+=debt.amount;group.pending+=pending;group.debts.push({...debt,paid:settled,pending});
  }
  const result=[...groups.values()].sort((a,b)=>b.pending-a.pending||a.person.localeCompare(b.person,'es'));
  for(const kind of ['payable','receivable']){let rank=0;for(const group of result)if(group.kind===kind && group.pending>0)group.rank=++rank;}
  for(const group of result)group.debts.sort((a,b)=>a.date.localeCompare(b.date)||a.created-b.created);
  return result;
}
export function allocateDebtPayment(group,amount,date) {
  if(!Number.isSafeInteger(amount)||amount<=0)throw new Error('Escribe un monto mayor a cero.');
  const eligible=group.debts.filter(debt=>debt.pending>0 && debt.date<=date);
  const available=eligible.reduce((sum,debt)=>sum+debt.pending,0);
  if(amount>available)throw new Error('El pago supera la deuda pendiente para esa fecha.');
  let remaining=amount;const allocations=[];
  for(const debt of eligible){if(!remaining)break;const applied=Math.min(remaining,debt.pending);allocations.push({debtId:debt.id,amount:applied});remaining-=applied;}
  return allocations;
}
export function removeDebt(debts,transactions,id){
  if(!debts.some(debt=>debt.id===id))throw new Error('La deuda ya no existe.');
  if(debts.find(debt=>debt.id===id)?._paid>0||transactions.some(t=>t.debtAllocations?.some(allocation=>allocation.debtId===id)))throw new Error('Esta deuda tiene pagos registrados. Para eliminarla, primero elimina sus pagos desde Transacciones.');
  return debts.filter(debt=>debt.id!==id);
}
export function setupDebts({state,money,localDate,save,toast,render,node,icon}) {
  let paymentKey=null;
  let deletingId=null;
  let activeKind='payable';
  function selectKind(kind){
    activeKind=kind;
    document.querySelectorAll('[data-debt-kind]').forEach(button=>{const active=button.dataset.debtKind===kind;button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;});
    $('debt-ranking-panel').setAttribute('aria-labelledby',`debt-tab-${kind}`);
    $('debt-ranking-title').textContent=`Ranking · ${kind==='payable'?'Debo':'Me deben'}`;
  }
  const groups=()=>groupDebts(state.debts,state.transactions);
  const formatDate=value=>new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'short',year:'numeric'}).format(new Date(value+'T12:00:00'));
  const fail=(field,message)=>{field.setCustomValidity(message);field.reportValidity();};
  const summary=(kind)=>{
    const entries=groups().filter(group=>group.kind===kind&&group.pending>0);
    $(`debt-${kind}-total`).textContent=money(entries.reduce((sum,group)=>sum+group.pending,0));
  };
  function showDetails(group){
    $('debt-detail-title').textContent=group.person;$('debt-detail-subtitle').textContent=`${group.kind==='payable'?'Dinero que debo':'Dinero que me deben'} · Pendiente: ${money(group.pending)}`;
    $('debt-detail-list').replaceChildren(...group.debts.map(debt=>{
      const card=node('article','debt-detail-card');const heading=node('div','debt-detail-heading');heading.append(node('strong','',money(debt.amount)),node('span',`type-badge ${debt.pending?'expense':'income'}`,debt.pending?'Pendiente':'Saldada'));
      card.append(heading,node('small','',formatDate(debt.date)),node('p','',debt.description));const amounts=node('div','debt-detail-amounts');amounts.append(node('span','',`Pagado: ${money(debt.paid)}`),node('strong','',`Pendiente: ${money(debt.pending)}`));card.append(amounts);
      const remove=node('button','secondary-button debt-delete-action');remove.type='button';remove.append(icon('trash'),document.createTextNode('Eliminar deuda'));remove.setAttribute('aria-label',`Eliminar deuda de ${debt.person}: ${debt.description}`);
      remove.addEventListener('click',()=>{
        deletingId=debt.id;
        let blocked=false;
        try{removeDebt(state.debts,state.transactions,debt.id);}catch{blocked=true;}
        $('delete-debt-description').textContent=blocked?'Esta deuda tiene pagos registrados. Para eliminarla, primero elimina sus pagos desde Transacciones.':`¿Eliminar la deuda de ${debt.person} por ${money(debt.amount)}?`;
        $('confirm-debt-delete').hidden=blocked;$('cancel-debt-delete').textContent=blocked?'Entendido':'Cancelar';$('delete-debt-dialog').showModal();
      });card.append(remove);return card;
    }));$('debt-detail-dialog').showModal();
  }
  function updateAvailable(){
    const group=groups().find(item=>item.key===paymentKey);if(!group)return;
    const available=group.debts.filter(debt=>debt.date<=$('debt-payment-date').value).reduce((sum,debt)=>sum+debt.pending,0);
    $('debt-payment-amount').max=(available/100).toFixed(2);$('debt-payment-amount').setCustomValidity('');
    const amount=Math.round(Number($('debt-payment-amount').value)*100);
    $('debt-payment-availability').textContent=amount>0&&amount<=available?`Después del abono quedará: ${money(group.pending-amount)}`:`Disponible para abonar en esta fecha: ${money(available)}`;
  }
  function openPayment(group){
    paymentKey=group.key;$('debt-payment-form').reset();$('debt-payment-amount').setCustomValidity('');
    $('debt-payment-title').textContent=group.kind==='receivable'?'Registrar abono recibido':'Abonar deuda';
    $('debt-payment-person').textContent=`${group.person} · ${group.kind==='receivable'?'Me deben':'Debo'}`;
    $('debt-payment-pending').textContent=money(group.pending);$('debt-payment-amount').value='';$('debt-payment-amount').placeholder='Ej. 300.00';
    $('debt-payment-date').value=localDate();$('debt-payment-date').max=localDate();
    $('debt-payment-account').replaceChildren(new Option('Selecciona la cuenta…',''),...state.accounts.map(account=>new Option(account.name,account.id)));
    updateAvailable();$('debt-payment-dialog').showModal();
  }
  function renderDebts(){
    summary('payable');summary('receivable');
    $('debt-people').replaceChildren(...[...new Set(state.debts.map(debt=>debt.person))].sort((a,b)=>a.localeCompare(b,'es')).map(name=>new Option(name,name)));
    const query=personKey($('debt-search').value);const status=$('debt-status-filter').value;
    const entries=groups().filter(group=>group.kind===activeKind&&(status==='all'||(status==='pending'?group.pending>0:group.pending===0))&&personKey(group.person).includes(query));
    $('debt-list').replaceChildren(...entries.map(group=>{
      const row=node('tr');const rank=node('td');const badge=node('span',`debt-rank ${group.rank && group.rank<=3?`podium-rank rank-${group.rank}`:''}`);
      if(group.rank && group.rank<=3){badge.append(icon('medal'),node('span','',`${group.rank}.º`));badge.setAttribute('aria-label',['Primer lugar','Segundo lugar','Tercer lugar'][group.rank-1]);}else badge.textContent=group.rank?`${group.rank}.º`:'—';rank.append(badge);
      const person=node('td','debt-person-cell');person.append(node('strong','',group.person),node('small','',group.pending?'Pendiente':'Saldada'));
      const pendingCount=group.debts.filter(debt=>debt.pending>0).length;const count=node('td','debt-count-cell',`${pendingCount} ${pendingCount===1?'pendiente':'pendientes'} / ${group.debts.length}`);
      const pending=node('td',`money ${group.kind==='payable'?'out':''}`,money(group.pending));
      const actions=node('td');const buttons=node('div','debt-row-actions');const details=node('button','secondary-button','Ver deudas');details.setAttribute('aria-label',`Ver deudas de ${group.person} (${group.kind==='payable'?'debo':'me deben'})`);details.addEventListener('click',()=>showDetails(group));buttons.append(details);
      if(group.pending>0){const pay=node('button','primary-button',group.kind==='receivable'?'Registrar abono recibido':'Abonar deuda');pay.setAttribute('aria-label',`${group.kind==='receivable'?'Registrar cobro de':'Registrar pago a'} ${group.person}`);pay.addEventListener('click',()=>openPayment(group));buttons.append(pay);}
      actions.append(buttons);row.append(rank,person,count,pending,actions);return row;
    }));
    if(!entries.length){const row=node('tr');const cell=node('td','empty');cell.colSpan=5;cell.append(node('strong','',`Sin deudas en «${activeKind==='payable'?'Debo':'Me deben'}»`));row.append(cell);$('debt-list').append(row);}
    $('debt-list-count').textContent=`${entries.length} ${entries.length===1?'registro por persona':'registros por persona'}`;
  }
  $('create-debt').addEventListener('click',()=>{
    $('debt-form').reset();for(const id of ['debt-person','debt-description'])$(id).setCustomValidity('');$('debt-date').value=localDate();$('debt-date').max=localDate();$('debt-dialog').showModal();
  });
  for(const id of ['debt-person','debt-description'])$(id).addEventListener('input',()=>$(id).setCustomValidity(''));
  $('debt-form').addEventListener('submit',event=>{
    event.preventDefault();const person=$('debt-person').value.trim().replace(/\s+/g,' ');const description=$('debt-description').value.trim();const amount=Math.round(Number($('debt-amount').value)*100);
    if(!person)return fail($('debt-person'),'Escribe el nombre de la persona.');if(!description)return fail($('debt-description'),'Describe el motivo de la deuda.');
    const canonical=state.debts.find(debt=>personKey(debt.person)===personKey(person))?.person||person;
    const debt={id:crypto.randomUUID(),person:canonical,kind:$('debt-kind').value,amount,description,date:$('debt-date').value,created:Date.now()};if(!isValidDebt(debt))return;
    state.debts.push(debt);const saved=save();$('debt-dialog').close();$('debt-status-filter').value='pending';selectKind(debt.kind);$('debt-search').value='';render();if(saved)toast('Deuda guardada.');
  });
  $('debt-payment-amount').addEventListener('input',updateAvailable);
  $('debt-payment-date').addEventListener('input',updateAvailable);
  $('debt-payment-form').addEventListener('submit',event=>{
    event.preventDefault();if(!paymentKey)return;
    const group=groups().find(item=>item.key===paymentKey);if(!group)return;
    const amount=Math.round(Number($('debt-payment-amount').value)*100);const date=$('debt-payment-date').value;const account=$('debt-payment-account').value;
    if(!state.accounts.some(item=>item.id===account))return;
    let allocations;try{allocations=allocateDebtPayment(group,amount,date);}catch(error){return fail($('debt-payment-amount'),error.message);}
    const income=group.kind==='receivable';state.transactions.push({id:crypto.randomUUID(),type:income?'income':'expense',amount,date,account,category:income?'Cobro de deuda':'Pago de deuda',description:`${income?'Abono recibido de':'Abono a'} ${group.person}`,debtAllocations:allocations,created:Date.now()});
    paymentKey=null;const saved=save();$('debt-payment-dialog').close();render();if(saved)toast(income?'Cobro registrado.':'Pago registrado.');
  });
  for(const [dialog,button] of [['debt-dialog','close-debt'],['debt-payment-dialog','close-debt-payment'],['debt-detail-dialog','close-debt-detail']])$(button).addEventListener('click',()=>$(dialog).close());
  $('debt-payment-dialog').addEventListener('close',()=>{paymentKey=null;});
  $('cancel-debt-delete').addEventListener('click',()=>$('delete-debt-dialog').close());
  $('delete-debt-dialog').addEventListener('close',()=>{deletingId=null;});
  $('confirm-debt-delete').addEventListener('click',()=>{
    if(!deletingId)return;
    const debt=state.debts.find(item=>item.id===deletingId);if(!debt)return;
    const previous=state.debts;
    try{state.debts=removeDebt(previous,state.transactions,deletingId);}catch(error){$('delete-debt-description').textContent=error.message;$('confirm-debt-delete').hidden=true;return;}
    if(!save()){state.debts=previous;return;}
    $('delete-debt-dialog').close();render();
    const remaining=groups().find(group=>group.key===debtGroupKey(debt));
    if(remaining)showDetails(remaining);else $('debt-detail-dialog').close();
    toast('Deuda eliminada.');
  });
  document.querySelectorAll('[data-debt-kind]').forEach(button=>{
    button.addEventListener('click',()=>{selectKind(button.dataset.debtKind);renderDebts();});
    button.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const kind=event.key==='Home'?'payable':event.key==='End'?'receivable':activeKind==='payable'?'receivable':'payable';selectKind(kind);renderDebts();$(`debt-tab-${kind}`).focus();});
  });
  $('debt-search').addEventListener('input',renderDebts);$('debt-status-filter').addEventListener('change',renderDebts);
  return {render:renderDebts};
}
