export function emptyState(){return {accounts:[{id:'cash',name:'Efectivo',kind:'cash',initial:0}],transactions:[],fixedMovements:[],debts:[],simulation:[],goals:[],transactionOrder:[]};}
export function validState(value){
  if(!value||typeof value!=='object'||!Array.isArray(value.accounts)||!Array.isArray(value.transactions))return false;
  const text=v=>typeof v==='string';
  const amount=v=>Number.isSafeInteger(v)&&v>0;
  const ids=new Set();
  for(const account of value.accounts){if(!account||!text(account.id)||ids.has(account.id)||!text(account.name)||!Number.isSafeInteger(account.initial)||account.initial<0)return false;ids.add(account.id);}
  const transactions=new Set();
  for(const t of value.transactions){if(!t||!text(t.id)||transactions.has(t.id)||!ids.has(t.account)||!['income','expense'].includes(t.type)||!amount(t.amount)||!/^\d{4}-\d{2}-\d{2}$/.test(t.date)||!text(t.category)||!text(t.description))return false;transactions.add(t.id);}
  return ['fixedMovements','debts','simulation','goals','transactionOrder'].every(key=>value[key]===undefined||Array.isArray(value[key]));
}
export function normalizeState(value){
  if(!validState(value))throw new Error('El archivo no contiene datos válidos de Zorval.');
  const keys=Object.keys(emptyState());
  return Object.fromEntries(keys.map(key=>[key,structuredClone(value[key]??[])]));
}
