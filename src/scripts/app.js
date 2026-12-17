import {merchantLogo} from './merchant-logo.js';
import {setupCommitments} from './commitments.js';
import {setupBalancePrivacy, setupMovementAlerts} from './movement-preferences.js';
import {countsInReports} from './financial-class.js';
import { cloudContext } from './cloud-context.js';
import { setupProfile } from './profile.js';
import { emptyState, normalizeState } from './finance-state.js';
import { setupCloudPersistence } from './cloud-persistence.js';
import {setupTransactionEditor} from './edit-transaction.js';
import {setupLiveWorkspace} from './live-workspace.js';
import { setupLocalImport } from './import-local.js';
import { setupMobileNavigation } from './mobile-navigation.js';
import { setupDatePickers } from './date-picker.js';
import { setupTransactionOrder, orderedTransactions, reorderTransactions } from './transaction-order.js';

import { iconMarkup } from './icons.js';

import { setupFixedMovements, isValidFixed } from './fixed-movements.js';

import { setupDebts, isValidDebt } from './debts.js';

import { setupSimulation, isValidSimulation } from './simulation.js';

import { setupGoals, isValidGoal } from './goals.js';

import { setupDashboard } from './dashboard.js';

import { setupAccountOrder } from './account-order.js';

const $ = (id) => document.getElementById(id);

const key = 'claro-finanzas-v1';

const money = (cents) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(cents / 100);

const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

const cloud=cloudContext.current;
const repo=cloud?.relational;
let state=cloud?normalizeState(cloud.state):emptyState();

let storageAvailable = true;

if(!cloud) try { const saved = JSON.parse(localStorage.getItem(key)); if (saved && Array.isArray(saved.accounts) && Array.isArray(saved.transactions) && saved.accounts.every(a => typeof a.id === 'string' && typeof a.name === 'string' && Number.isSafeInteger(a.initial) && a.initial >= 0) && saved.transactions.every(t => typeof t.id === 'string' && saved.accounts.some(a => a.id === t.account) && ['income','expense'].includes(t.type) && Number.isSafeInteger(t.amount) && t.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && typeof t.category === 'string' && typeof t.description === 'string')) state = saved; } catch { storageAvailable = false; }

let type = 'income';

state.fixedMovements=Array.isArray(state.fixedMovements) ? state.fixedMovements.filter(isValidFixed).map(item=>({...item,parts:item.parts.map(part=>({amount:part.amount}))})) : [];

let fixedController;

state.debts=Array.isArray(state.debts)?state.debts.filter(isValidDebt):[];

let debtController;

state.simulation=Array.isArray(state.simulation)?state.simulation.filter(isValidSimulation):[];

let simulationController;

state.goals=Array.isArray(state.goals)?state.goals.filter(isValidGoal):[];

let goalsController;

let dashboardController;

const accountOrder=setupAccountOrder({getAccounts:()=>state.accounts,onMove:moveAccount});

let editingAccountId = null;

let currentPage = 1;

let orderEditing=false;

let pendingDeletion=null;

const transactionOrder=setupTransactionOrder({onMove:moveTransaction});

const pageSize = 15;

let toastTimer;

function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 4000); }

const persistence=cloud?setupCloudPersistence({context:cloud,getState:()=>state,toast,onRefresh:next=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,next);render();}}):null;
const transactionEditor=setupTransactionEditor({categoriesFor,toast,onSave:async labels=>{
  if(repo)return persistence.execute({transactionMetadata:[labels]});
  const affected=state.transactions.filter(t=>t.id===labels.id||(state.transactions.find(t=>t.id===labels.id)?.transferGroup&&t.transferGroup===state.transactions.find(t=>t.id===labels.id).transferGroup));
  const before=affected.map(t=>({item:t,description:t.description,category:t.category,financialClass:t.financialClass}));
  for(const t of affected){t.description=labels.description;t.category=labels.category;if(labels.financialClass!==undefined)t.financialClass=labels.financialClass;}
  if(!save()){for(const entry of before){entry.item.description=entry.description;entry.item.category=entry.category;entry.item.financialClass=entry.financialClass;}return false;}
  render();return true;
}});
function save() { if(persistence)return persistence.save();try { localStorage.setItem(key, JSON.stringify(state)); return true; } catch { toast('No se pudo guardar. Conserva esta pestaña abierta; los cambios están solo en memoria.'); return false; } }

function node(tag, className, text) { const el = document.createElement(tag); if(className) el.className=className; if(text !== undefined) el.textContent=text; return el; }

function icon(name){const wrapper=document.createElement('template');wrapper.innerHTML=iconMarkup(name);return wrapper.content.firstElementChild;}

const banks={sip:['SIP','SipIcon.png'],interbank:['Interbank','InterbankIcon.png'],bcp:['BCP / Yape','YapeIcon.png'],scotiabank:['Scotiabank','ScotiabankIcon.png'],bbva:['BBVA','BBVAIcon.png'],banbif:['BanBif','BanbifIcon.png'],falabella:['Banco Falabella','FalabellaIcon.png'],mibanco:['MiBanco','MiBancoIcon.png'],nacion:['Banco de la Nación','NacionIcon.png'],pichincha:['Banco Pichincha','PichinchaIcon.png'],ripley:['Banco Ripley','RipleyIcon.png']};

function accountBank(account){

  if(account.kind==='cash')return '';

  if(account.bank!==undefined)return banks[account.bank]?account.bank:'';

  const name=account.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s/g,'');

  return Object.keys(banks).find(bank=>name.includes(bank))||(name.includes('yape')?'bcp':'');

}

function moveAccount(id,position){

  const index=state.accounts.findIndex(account=>account.id===id);

  if(index<0 || !Number.isInteger(position) || position<0 || position>=state.accounts.length || index===position)return;

  const previous=state.accounts;

  const reordered=[...previous];const [account]=reordered.splice(index,1);reordered.splice(position,0,account);

  state.accounts=reordered;const saved=save();if(!saved)state.accounts=previous;

  render();

  [...$('settings-accounts').querySelectorAll('[data-account-order]')].find(select=>select.dataset.accountOrder===id)?.focus();

  if(saved)toast('Orden de cuentas actualizado.');

}

function accountCard(account,position=null){

  const card=node('article','account-card');const top=node('div','account-top');const symbol=node('span','account-symbol');const bank=accountBank(account);

  if(bank){const img=node('img');img.src=`/res/${banks[bank][1]}`;img.alt=banks[bank][0];img.width=36;img.height=36;symbol.append(img);}else symbol.append(icon(account.kind==='cash'?'wallet':'bank'));

  const info=node('div');info.append(node('strong','',account.name),node('small','',account.kind==='cash'?'Dinero en mano':(banks[bank]?.[0]||'Cuenta bancaria')));

  const edit=node('button','edit-account');edit.append(icon('edit'));edit.type='button';edit.title='Editar saldo inicial';edit.setAttribute('aria-label',`Editar saldo inicial de ${account.name}`);edit.addEventListener('click',()=>openAccountDialog(account));

  top.append(symbol,info,edit);card.append(top,node('strong','',balancePrivacy.format(balance(account),money)),node('small','','Saldo disponible · PEN'));

  if(position!==null){

    card.classList.add('settings-account-card');

    const handle=node('button','account-grip');handle.type='button';handle.dataset.accountOrder=account.id;handle.setAttribute('aria-label',`Mover cuenta ${account.name}`);handle.title='Mover cuenta';handle.append(icon('grip'));handle.disabled=state.accounts.length<2;card.prepend(handle);card.append(edit);accountOrder.bind(handle,card,account);

  }

  return card;

}

function balance(account) { return account.initial + (repo?.ledger.netByAccount[account.id]||0) + state.transactions.filter(t => t.account === account.id).reduce((sum,t) => sum + (t.type === 'income' ? t.amount : -t.amount),0); }

function categoriesFor(kind) { return kind === 'income' ? ['Trabajo','Trabajo independiente','Venta','Devolución','Cobro de deuda','Otros ingresos'] : ['Alimentación','Transporte','Hogar','Servicios','Educación','Suscripciones','Salud','Entretenimiento','Pago de deuda','Otros gastos']; }

function categories() { $('category').replaceChildren(...categoriesFor(type).map(c => new Option(c,c))); }

function render() {
  movementAlerts.scan();

  accountOrder.cancel();

  $('balance').textContent=balancePrivacy.format(state.accounts.reduce((sum,a) => sum+balance(a),0),money);

  $('account-count').textContent=`${state.accounts.length} ${state.accounts.length === 1 ? 'cuenta registrada' : 'cuentas registradas'}`;

  $('accounts-number').textContent=state.accounts.length;

  const month=localDate().slice(0,7);

  for(const kind of ['income','expense']) $(kind === 'income' ? 'income' : 'expenses').textContent=money((repo?.ledger.monthly.find(row=>row.month===month&&row.type===kind)?.amount||0)+state.transactions.filter(t=>countsInReports(t) && t.type===kind && t.date.startsWith(month)).reduce((sum,t)=>sum+t.amount,0));

  $('accounts').replaceChildren(...state.accounts.map(account=>accountCard(account)));

  $('settings-accounts').replaceChildren(...state.accounts.map((account,index)=>accountCard(account,index)));

  const selected=$('account').value; $('account').replaceChildren(...state.accounts.map(a=>new Option(a.name,a.id))); if(state.accounts.some(a=>a.id===selected)) $('account').value=selected;

  renderHistory();

  fixedController?.render();
  commitments.render();

  debtController?.render();

  simulationController?.render();

  goalsController?.render();

  dashboardController?.render();

}

$('history-account').addEventListener('change',()=>{currentPage=1;renderHistory();});
let historyTicket=0,historyCache=null;
const matchesHistoryAccount=(row,account)=>!account||row.account===account||row.transferTo===account;
function renderHistory() {

  transactionOrder.cancel();

  $('edit-transaction-order').textContent=orderEditing?'Finalizar edición':'Editar orden';

  $('edit-transaction-order').setAttribute('aria-pressed',String(orderEditing));

  const accountSelect=$('history-account');
  const previousAccount=accountSelect.value;
  accountSelect.replaceChildren(new Option('Todas las cuentas',''),...state.accounts.map(a=>new Option(a.name,a.id)));
  accountSelect.value=state.accounts.some(a=>a.id===previousAccount)?previousAccount:'';
  const account=accountSelect.value;
  const search=$('search').value.trim().toLocaleLowerCase('es'); const filter=$('filter').value;

  if(repo){
    const key=JSON.stringify([repo.revision,currentPage,search,filter,account]);
    if(historyCache?.key===key){++historyTicket;drawHistory(historyCache.rows,historyCache.total,true);return;}
    const ticket=++historyTicket;
    $('history-count').textContent='Cargando movimientos…';
    repo.history(currentPage,pageSize,search,filter,account).then(result=>{
      if(ticket!==historyTicket)return;
      currentPage=result.page;historyCache={key:JSON.stringify([repo.revision,currentPage,search,filter,account]),rows:result.rows,total:result.total};
      drawHistory(result.rows,result.total,true);
    }).catch(()=>{
      if(ticket!==historyTicket)return;
      const row=node('tr'),cell=node('td','empty'),retry=node('button','secondary-button','Reintentar');cell.colSpan=4;
      retry.addEventListener('click',()=>renderHistory());cell.append(node('strong','','No se pudo cargar el historial.'),retry);row.append(cell);$('history').replaceChildren(row);$('history-count').textContent='';
    });
    return;
  }
  const rows=orderedTransactions(state.transactions,state.transactionOrder).filter(t=>{const a=state.accounts.find(a=>a.id===t.account);return t.transferLeg!=='destination' && matchesHistoryAccount(t,account) && (filter==='all'||(!t.transferGroup&&filter===t.type)) && `${t.description} ${t.category} ${a?.name}`.toLocaleLowerCase('es').includes(search);});

  drawHistory(rows,rows.length,false);
}
function appendMovementIcon(container,transaction){
  const logo=merchantLogo(transaction);
  if(!logo){
    container.append(icon(transaction.type==='income'?'income':'expense'));
    return;
  }
  const image=node('img','transaction-merchant-logo');
  image.alt='';
  image.addEventListener('error',()=>{
    container.classList.remove('merchant');
    container.replaceChildren(icon('expense'));
  },{once:true});
  container.classList.add('merchant');
  image.src=import.meta.env.BASE_URL+'res/merchants/'+logo;
  container.append(image);
}
function drawHistory(rows,total,remote){
  const totalPages=Math.max(1,Math.ceil(total/pageSize));

  currentPage=Math.min(currentPage,totalPages);

  const start=(currentPage-1)*pageSize;

  const visibleRows=remote?rows:rows.slice(start,start+pageSize);

  $('history').replaceChildren(...visibleRows.map(t=>{ const tr=node('tr');tr.dataset.transactionId=t.id;tr.dataset.date=t.date;const movement=node('td');const cell=node('div','transaction-cell');const movementIcon=node('span',`transaction-icon ${t.type==='expense'&&!t.transferTo?'out':''}`);appendMovementIcon(movementIcon,t);if(orderEditing){const handle=node('button','transaction-grip');handle.type='button';handle.append(icon('grip'));handle.setAttribute('aria-label',`Mover transacción ${t.description||t.category}`);cell.append(handle);transactionOrder.bind(handle,tr,t);}cell.append(movementIcon);const details=node('div');details.append(node('strong','',t.description||t.category),node('small','',`${t.category} · ${new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'short'}).format(new Date(t.date+'T12:00:00'))}`));cell.append(details);movement.append(cell);const action=node('td');const del=node('button','delete-button');del.append(icon('trash'));del.title='Eliminar movimiento';del.setAttribute('aria-label',`Eliminar ${t.description||t.category}`);del.addEventListener('click',()=>{pendingDeletion=t.id;$('delete-transaction-description').textContent=t.debtAllocations?'¿Estás seguro de eliminar este pago? El importe volverá a quedar pendiente en la deuda.':'¿Estás seguro de eliminar este registro?';$('delete-transaction-dialog').showModal();});const actions=node('div','transaction-row-actions');const edit=node('button','icon-button');edit.type='button';edit.append(icon('edit'));edit.title='Editar movimiento';edit.setAttribute('aria-label',`Editar ${t.description||t.category}`);edit.addEventListener('click',()=>transactionEditor.open(t));actions.append(edit,del);action.append(actions);tr.append(movement,node('td','account-tag',t.transferTo?`${state.accounts.find(a=>a.id===t.account)?.name||''} → ${state.accounts.find(a=>a.id===t.transferTo)?.name||''}`:(state.accounts.find(a=>a.id===t.account)?.name||'')),node('td',`money ${t.type==='expense'&&!t.transferTo?'out':''}`,`${t.transferTo?'↔':t.type==='income'?'+':'−'} ${money(t.amount)}`),action);return tr;}));

  if(!rows.length){const row=node('tr');const cell=node('td','empty');cell.colSpan=4;cell.append(node('strong','',(repo?.ledger.transactionCount||state.transactions.length)?'Sin coincidencias':'Sin transacciones'));row.append(cell);$('history').append(row);}

  $('history-count').textContent=rows.length ? `${start+1}–${start+visibleRows.length} de ${total} movimientos` : '0 movimientos';

  const pagination=$('pagination');

  pagination.replaceChildren();

  pagination.hidden=totalPages<=1;

  if(totalPages>1){

    const addPageButton=(label,page,disabled=false)=>{const button=node('button','page-button',label);button.type='button';button.disabled=disabled;if(page===currentPage && /^\d+$/.test(label)){button.setAttribute('aria-current','page');button.classList.add('selected');}button.addEventListener('click',()=>{currentPage=page;renderHistory();});pagination.append(button);};

    addPageButton('Anterior',currentPage-1,currentPage===1);

    const pages=new Set([1,totalPages,currentPage-1,currentPage,currentPage+1]);

    let previous=0;

    [...pages].filter(page=>page>=1&&page<=totalPages).sort((a,b)=>a-b).forEach(page=>{if(page-previous>1)pagination.append(node('span','page-ellipsis','…'));addPageButton(String(page),page);previous=page;});

    addPageButton('Siguiente',currentPage+1,currentPage===totalPages);

  }

}

async function moveTransaction(id,targetId,after=false){
  if(repo){if(await persistence.execute({reorder:[{id,target:targetId,after}]}))toast('Orden actualizado.');return;}

  const previous=state.transactionOrder;

  const next=reorderTransactions(state.transactions,previous,id,targetId,after);

  if(!next)return;

  state.transactionOrder=next;

  const saved=save();if(!saved)state.transactionOrder=previous;

  renderHistory();

  [...$('history').querySelectorAll('[data-transaction-id]')].find(row=>row.dataset.transactionId===id)?.querySelector('.transaction-grip')?.focus();

  if(saved)toast('Orden actualizado.');

}

$('edit-transaction-order').addEventListener('click',()=>{

  if(orderEditing){orderEditing=false;renderHistory();}

  else $('transaction-order-dialog').showModal();

});

$('enable-transaction-order').addEventListener('click',()=>{orderEditing=true;$('transaction-order-dialog').close();renderHistory();});

$('cancel-transaction-delete').addEventListener('click',()=>$('delete-transaction-dialog').close());

$('confirm-transaction-delete').addEventListener('click',async()=>{

  if(!pendingDeletion)return;
  if(repo){if(await persistence.execute({transactions:{delete:[pendingDeletion]}})){$('delete-transaction-dialog').close();toast('Movimiento eliminado.');}return;}

  const previous=state.transactions;

  state.transactions=state.transactions.filter(item=>item.id!==pendingDeletion);

  const saved=save();if(!saved)state.transactions=previous;

  $('delete-transaction-dialog').close();render();if(saved)toast('Movimiento eliminado.');

});

$('delete-transaction-dialog').addEventListener('close',()=>{pendingDeletion=null;});

$('today').textContent=new Intl.DateTimeFormat('es-PE',{day:'numeric',month:'long',year:'numeric'}).format(new Date());

$('date').value=localDate();

document.querySelectorAll('[data-type]').forEach(button=>button.addEventListener('click',()=>{type=button.dataset.type;document.querySelectorAll('[data-type]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});categories();}));

$('movement-form').addEventListener('submit',event=>{event.preventDefault();const amount=Math.round(Number($('amount').value)*100);if(!Number.isSafeInteger(amount)||amount<=0||!state.accounts.some(a=>a.id===$('account').value))return;state.transactions.push({id:crypto.randomUUID(),type,amount,date:$('date').value,account:$('account').value,category:$('category').value,description:$('description').value.trim(),financialClass:$('movement-financial-class').value,created:Date.now()});currentPage=1;const saved=save();$('amount').value='';$('description').value='';$('movement-financial-class').value='ordinary';render();if(saved)toast('Movimiento registrado.');});

let historySearchTimer;
$('search').addEventListener('input',()=>{currentPage=1;clearTimeout(historySearchTimer);if(repo)historySearchTimer=setTimeout(renderHistory,180);else renderHistory();});$('filter').addEventListener('change',()=>{currentPage=1;renderHistory();});

function openAccountDialog(account=null){

  editingAccountId=account?.id??null;

  $('account-form').reset();

  $('account-name').setCustomValidity('');

  $('account-name').value=account?.name??'';

  $('account-kind').value=account?.kind??'bank';

  $('account-bank').value=account ? accountBank(account) : '';

  $('account-bank').disabled=!!account;

  $('bank-field').hidden=$('account-kind').value==='cash';

  $('initial-balance').value=account ? (account.initial/100).toFixed(2) : '0';

  $('account-name').disabled=!!account;

  $('account-kind').disabled=!!account;

  $('account-dialog-title').textContent=account ? 'Editar saldo inicial' : 'Nueva cuenta';

  $('save-account').textContent=account ? 'Guardar saldo inicial' : 'Crear cuenta';

  $('account-dialog').showModal();

  if(account)$('initial-balance').focus();

}

$('add-account').addEventListener('click',()=>openAccountDialog());$('close-dialog').addEventListener('click',()=>$('account-dialog').close());

$('account-form').addEventListener('submit',event=>{

  event.preventDefault();

  const initial=Math.round(Number($('initial-balance').value)*100);

  if(!Number.isSafeInteger(initial)||initial<0)return;

  if(editingAccountId){

    const account=state.accounts.find(a=>a.id===editingAccountId);

    if(!account)return;

    account.initial=initial;

    const saved=save();render();$('account-dialog').close();

    if(saved)toast('Saldo inicial actualizado.');

    return;

  }

  const name=$('account-name').value.trim();

  if(!name){$('account-name').setCustomValidity('Escribe un nombre para la cuenta.');$('account-name').reportValidity();return;}

  if(state.accounts.some(a=>a.name.toLocaleLowerCase('es')===name.toLocaleLowerCase('es'))){$('account-name').setCustomValidity('Ya existe una cuenta con ese nombre.');$('account-name').reportValidity();return;}

  const id=crypto.randomUUID();state.accounts.push({id,name,kind:$('account-kind').value,bank:$('account-kind').value==='cash'?'':$('account-bank').value,initial});

  const saved=save();render();$('account').value=id;$('account-dialog').close();$('account-form').reset();if(saved)toast('Cuenta creada.');

});

$('account-name').addEventListener('input',()=>$('account-name').setCustomValidity(''));

let pageTransition=null;
function navigate(page){const changed=$('breadcrumb').textContent!==page;if(changed){pageTransition?.cancel();pageTransition=null;}const active=page==='Transacciones';const settings=page==='Configuración';const fixed=page==='Movimientos Fijos';const debts=page==='Gestión de Deudas';const simulation=page==='Simulador Futuro';const goals=page==='Mis metas';const dashboard=page==='Dashboard';$('transactions-page').hidden=!active;$('settings-page').hidden=!settings;$('fixed-page').hidden=!fixed;$('debts-page').hidden=!debts;$('simulation-page').hidden=!simulation;$('goals-page').hidden=!goals;$('dashboard-page').hidden=!dashboard;$('shared-balance').hidden=settings;$('pending-page').hidden=active||settings||fixed||debts||simulation||goals||dashboard;$('pending-title').textContent=page;$('breadcrumb').textContent=page;document.title=`${page} · Zorval`;document.querySelectorAll('[data-page]').forEach(b=>{b.classList.toggle('active',b.dataset.page===page);if(b.dataset.page===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  if(changed&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    const content=$('main-content').querySelector(':scope > section:not([hidden]):not(#shared-balance)');
    if(content)pageTransition=content.animate([{opacity:.35,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,easing:'cubic-bezier(.2,.65,.3,1)'});
  }
}

document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));$('back').addEventListener('click',()=>navigate('Transacciones'));

$('export').addEventListener('click',async()=>{try{const all=repo?await repo.export(false):state;if(!all.transactions.length){toast('Registra un movimiento antes de exportar.');return;}const quote=v=>'"'+String(v).replace(/^[=+@\-\t\r]/,"' $&").replaceAll('"','""')+'"';const rows=[['Fecha','Tipo','Cuenta','Categoría','Descripción','Monto PEN'],...all.transactions.map(t=>[t.date,t.type==='income'?'Ingreso':'Gasto',state.accounts.find(a=>a.id===t.account)?.name,t.category,t.description,((t.type==='income'?1:-1)*t.amount/100).toFixed(2)])];const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));const a=node('a');a.href=url;a.download=`zorval-movimientos-${localDate()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{toast('No se pudo exportar el historial.');}});

const commitments=setupCommitments({state,cloud,localDate,money,
  available:()=>state.accounts.reduce((sum,account)=>sum+balance(account),0),
  openPayment:(...args)=>fixedController.openPayment(...args),bridge:null});
fixedController=setupFixedMovements({commitments,state,money,localDate,save,toast,render,navigate,node,icon,categoriesFor,onRecorded:()=>{currentPage=1;$('search').value='';$('filter').value='all';}});

debtController=setupDebts({state,money,localDate,save,toast,render,node,icon});

simulationController=setupSimulation({state,money,getBalance:()=>state.accounts.reduce((sum,account)=>sum+balance(account),0),save,toast,render,node,icon});

goalsController=setupGoals({state,money,getBalance:()=>state.accounts.reduce((sum,account)=>sum+balance(account),0),save,toast,render,node,icon});

dashboardController=setupDashboard({state,money,localDate,node,repo,toast});

const withdrawalDialog=node('dialog','transaction-edit-dialog');
withdrawalDialog.innerHTML='<form><h2>Registrar retiro de efectivo</h2><label>Cuenta de origen<select name="source" required></select></label><label>Cuenta de efectivo<select name="destination" required></select></label><label>Monto (S/)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Fecha<input name="date" type="date" required></label><button type="submit" class="primary-button">Guardar retiro</button><button type="button" class="secondary-button">Cancelar</button></form>';
document.body.append(withdrawalDialog);
const withdrawalForm=withdrawalDialog.querySelector('form');
let withdrawalEvent;
function openWithdrawal(event){
  withdrawalEvent=event;
  withdrawalForm.reset();
  for(const [field,accounts] of [['source',state.accounts.filter(a=>a.kind==='bank')],['destination',state.accounts.filter(a=>a.kind==='cash')]]){
    withdrawalForm.elements[field].replaceChildren(new Option('Selecciona una cuenta',''),...accounts.map(a=>new Option(a.name,a.id)));
  }
  if(withdrawalForm.elements.destination.options.length===2)withdrawalForm.elements.destination.selectedIndex=1;
  if(event)withdrawalForm.elements.source.value=event.account;
  withdrawalForm.elements.date.value=event?.date||localDate();
  withdrawalDialog.showModal();
}
async function saveImportedRows(rows){
  if(repo)return persistence.execute({transactions:{upsert:rows}});
  state.transactions.push(...rows);
  if(save())return true;
  state.transactions.splice(-rows.length);
  return false;
}
$('open-withdrawal').onclick=()=>openWithdrawal();
withdrawalForm.querySelector('[type="button"]').onclick=()=>withdrawalDialog.close();
withdrawalForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const fields=withdrawalForm.elements;
  const amount=Math.round(Number(fields.amount.value)*100);
  const source=fields.source.value,destination=fields.destination.value;
  if(!Number.isSafeInteger(amount)||amount<1||!state.accounts.some(a=>a.id===source&&a.kind==='bank')||!state.accounts.some(a=>a.id===destination&&a.kind==='cash'))return;
  const pending=withdrawalEvent;
  const id=pending?'withdrawal-'+pending.id:crypto.randomUUID();
  const common={amount,date:fields.date.value,created:Date.now(),description:'Retiro de efectivo',category:'Traslado',transferGroup:id};
  const submit=withdrawalForm.querySelector('[type="submit"]');
  if(submit.disabled)return;
  submit.disabled=true;
  try{
    if(!await saveImportedRows([
      {...common,id,type:'expense',account:source,transferTo:destination,transferLeg:'source'},
      {...common,id:id+'-destination',type:'income',account:destination,transferFrom:source,transferLeg:'destination'}
    ]))return;
    withdrawalDialog.close();
    render();
    toast('Retiro registrado.');

  }finally{submit.disabled=false;}
});
const balancePrivacy=setupBalancePrivacy(render);
const movementAlerts=setupMovementAlerts(repo,cloud?.user.id,toast,null);
categories();render();navigate('Dashboard');if(!storageAvailable)toast('No se pudieron recuperar los datos locales. El guardado puede no estar disponible.');

$('account-kind').addEventListener('change',()=>{$('bank-field').hidden=$('account-kind').value==='cash';});








setupDatePickers();

setupMobileNavigation();
setupProfile({context:cloud,toast});
setupLiveWorkspace({context:cloud,persistence,canRefresh:()=>!persistence?.busy&&!orderEditing&&!document.querySelector('dialog[open],#cancel-fixed-edit:not([hidden]),#cancel-simulation-edit:not([hidden])')&&!document.body.matches('.transaction-dragging,.account-dragging,.simulation-dragging')&&!document.activeElement?.matches('input:not(#search),textarea,select:not(#filter),[contenteditable="true"]')});
if(repo){
  const refreshGoalImages=()=>{if(!document.hidden)repo.refreshImages(state).then(()=>goalsController.render()).catch(()=>{});};
  setInterval(refreshGoalImages,1200000);
  document.addEventListener('visibilitychange',refreshGoalImages);
}


setupLocalImport({getState:()=>state,exportState:repo?()=>repo.export():null,applyPending:repo?value=>{if(value.revision!==repo.revision){toast('El respaldo corresponde a otra versión. Conserva el archivo para revisar los cambios sin sobrescribir datos recientes.');return false;}return persistence.execute(value.changes,!!value.replacement);}:null,replaceState:async value=>{
  if(repo)return persistence.replace(normalizeState(value));
  const previous=structuredClone(state),next=normalizeState(value);
  // Controllers retain a reference to this object, so replace its contents in place.
  for(const key of Object.keys(state))delete state[key];
  Object.assign(state,next);
  const saved=save();if(!saved){for(const key of Object.keys(state))delete state[key];Object.assign(state,previous);}
  currentPage=1;render();return saved;
}});
