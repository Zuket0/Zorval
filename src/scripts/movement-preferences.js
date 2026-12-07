export function setupBalancePrivacy(render) {
  const key = 'zorval-hide-balances';
  const button = document.getElementById('balance-privacy');
  let hidden = localStorage.getItem(key) === '1';
  function update() {
    const label = hidden ? 'Mostrar saldos' : 'Ocultar saldos';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', String(hidden));
    document.getElementById('balance-eye-slash').setAttribute('visibility', hidden ? 'visible' : 'hidden');
  }
  button.addEventListener('click', () => {
    hidden = !hidden;
    localStorage.setItem(key, hidden ? '1' : '0');
    update();
    render();
  });
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    hidden = event.newValue === '1';
    update();
    render();
  });
  update();
  return {format: (amount, money) => hidden ? '****' : money(amount)};
}

export function setupMovementAlerts(repo, owner, toast, bridge) {
  const supported = bridge || (window.isSecureContext && 'Notification' in window);
  if (!repo || !owner || !supported) return {scan() {}};
  const key = 'zorval-movement-alerts:' + owner;
  const button = document.getElementById('movement-alert-toggle');
  const status = document.getElementById('movement-alert-status');
  const device = bridge ? 'en este dispositivo' : 'del navegador';
  document.getElementById('movement-alert-settings').hidden = false;
  let running = false;
  function update() {
    const enabled = Boolean(Number(localStorage.getItem(key)));
    button.textContent = (enabled ? 'Desactivar notificaciones ' : 'Activar notificaciones ') + device;
    button.setAttribute('aria-pressed', String(enabled));
  }
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const enabled = !Number(localStorage.getItem(key));
      const since = enabled ? Date.now() : 0;
      const granted = bridge
        ? (await bridge.configureMovementAlerts({owner, since})).granted
        : !enabled || await Notification.requestPermission() === 'granted';
      localStorage.setItem(key, granted ? String(since) : '0');
      status.textContent = granted ? '' : 'Permite las notificaciones en la configuración del dispositivo o navegador.';
      update();
      window.dispatchEvent(new Event('zorval-alert-settings'));
    } catch {
      toast('No se pudo cambiar el permiso de notificaciones.');
    } finally {
      button.disabled = false;
    }
  });
  async function scan() {
    const since = Number(localStorage.getItem(key));
    if (running || !since || (!bridge && Notification.permission !== 'granted')) return;
    running = true;
    try {
      const {rows} = await repo.history(1, 100, '', 'all');
      if (Number(localStorage.getItem(key)) !== since || !document.body.hasAttribute('data-auth-ready')) return;
      for (const row of rows) {
        if (!/^notification-[a-f0-9]{64}$/.test(row.id) || row.created < Math.max(since, Date.now()-86400000)) continue;
        const provider = {interbank:'Interbank', yape:'Yape', bcp:'BCP'}[row.notificationSource] || '';
        const action = row.transferTo ? 'Traslado' : row.type === 'income' ? 'Ingreso' : 'Gasto';
        const title = [action, provider, 'registrado'].filter(Boolean).join(' ');
        const body = 'S/ ' + (row.amount / 100).toFixed(2);
        if (bridge) {
          await bridge.showMovementAlert({owner, id:row.id, title, body});
        } else {
          const deliver = () => {
            const seen = JSON.parse(localStorage.getItem(key + ':seen') || '{}');
            if (seen[row.id] || Number(localStorage.getItem(key)) !== since) return;
            new Notification(title, {body, tag:row.id});
            const recent = Object.fromEntries(Object.entries(seen).filter(([,date]) => date > Date.now()-86400000));
            recent[row.id] = Date.now();
            localStorage.setItem(key + ':seen', JSON.stringify(recent));
          };
          if (navigator.locks) await navigator.locks.request(key, deliver);
          else deliver();
        }
      }
    } catch {
      // A later refresh retries transient failures.
    } finally {
      running = false;
    }
  }
  update();
  setTimeout(scan, 0);
  return {scan};
}
