export function commitmentMonths(today) {
  const [year, month] = today.split('-').map(Number);
  return [today.slice(0,7), new Date(Date.UTC(year, month, 1)).toISOString().slice(0,7)];
}

export function commitmentDue(month, day) {
  const [year, number] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return month + '-' + String(Math.min(day,last)).padStart(2,'0');
}

export function setupCommitments({state, cloud, localDate, money, available, openPayment, bridge}) {
  const panel = document.getElementById('commitments');
  const list = document.getElementById('commitments-list');
  const owner = cloud?.user.id;
  const enabledKey = 'zorval-movement-alerts:' + owner;
  let sequence = 0;
  let paid = new Set();
  let timer;
  const paymentId = (id, month) => 'fixed-payment-' + id + '-' + month;
  const isPaid = (id, month) => paid.has(paymentId(id,month)) || state.transactions.some(t=>t.id===paymentId(id,month));
  function display(items, today) {
    list.replaceChildren();
    let remaining = available();
    for (const item of items) {
      const done = isPaid(item.id,item.month);
      const row = document.createElement('li');
      const text = document.createElement('span');
      const gap = Math.max(0,item.amount-remaining);
      const status = done ? 'Pagado' : gap ? 'Faltan ' + money(gap) : 'Saldo suficiente';
      text.textContent = item.name + ' · ' + item.due.split('-').reverse().join('/') + ' · ' + money(item.amount) + ' · ' + status;
      row.append(text);
      if (!done) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary-button';
        button.textContent = 'Registrar pago';
        button.onclick = () => openPayment(item.id,0,item.month);
        row.append(button);
        remaining -= item.amount;
      }
      list.append(row);
    }
    panel.hidden = !items.length;
  }
  async function refresh() {
    const request = ++sequence;
    const today = localDate();
    const months = commitmentMonths(today);
    const items = months.flatMap(month => state.fixedMovements
      .filter(item=>item.type==='expense' && item.parts.length===1 && Number.isInteger(item.dueDay) && item.dueDay>=1 && item.dueDay<=31)
      .map(item=>({id:item.id,name:item.name,month,amount:item.parts[0].amount,due:commitmentDue(month,item.dueDay)})))
      .sort((a,b)=>a.due.localeCompare(b.due));
    if (cloud?.relational && items.length) {
      const ids = items.map(item=>paymentId(item.id,item.month));
      const {data,error} = await cloud.client.from('transactions').select('id').eq('user_id',owner).in('id',ids);
      if (request!==sequence) return;
      if (error) return;
      paid = new Set(data.map(row=>row.id));
    }
    display(items,today);
    const reminders = items.filter(item=>!isPaid(item.id,item.month)).map(item=>{
      const due = new Date(item.due+'T09:00:00');
      const reminder = new Date(due);
      reminder.setDate(reminder.getDate()-7);
      return {id:paymentId(item.id,item.month),title:'Próximo pago · '+item.name,
        body:money(item.amount)+' · vence el '+item.due.split('-').reverse().join('/'),
        at:reminder.getTime(),expires:due.getTime()+15*3600000};
    }).filter(item=>item.expires>Date.now());
    const enabled = Number(localStorage.getItem(enabledKey));
    if (bridge && owner) {
      await bridge.scheduleCommitmentAlerts({owner,items:enabled?reminders:[]});
    } else if (enabled && window.Notification?.permission==='granted') {
      for (const reminder of reminders) {
        if (reminder.at>Date.now() || localStorage.getItem(enabledKey+':'+reminder.id)) continue;
        const send = () => {
          const key = enabledKey+':'+reminder.id;
          if (localStorage.getItem(key) || !Number(localStorage.getItem(enabledKey))) return;
          new Notification(reminder.title,{body:reminder.body,tag:reminder.id});
          localStorage.setItem(key,'1');
        };
        if (navigator.locks) await navigator.locks.request(reminder.id,send);
        else send();
      }
    }
  }
  function render() {
    clearTimeout(timer);
    timer = setTimeout(()=>void refresh().catch(()=>{}),100);
  }
  window.addEventListener('focus',render);
  window.addEventListener('zorval-alert-settings',render);
  const interval = setInterval(render,60000);
  cloud?.client.auth.onAuthStateChange((_event,session)=>{
    if (session?.user.id===owner) return;
    clearInterval(interval);
    clearTimeout(timer);
    sequence++;
  });
  return {render,isPaid,paymentId};
}
