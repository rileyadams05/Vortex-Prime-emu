(() => {
  const $ = id => document.getElementById(id);
  const api = '/api/vodka/fluxer/servers';
  let servers = [];
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  async function request(path, options = {}) {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Directory unavailable.');
    return data;
  }
  function render() {
    const search = $('search').value.trim().toLowerCase(), mode = $('mode').value;
    const filtered = servers.filter(s => (mode === 'all' || s.mode === mode) &&
      [s.name, s.description, s.mode].join(' ').toLowerCase().includes(search));
    filtered.sort($('sort').value === 'name' ? (a,b) => a.name.localeCompare(b.name) :
      (a,b) => b.players - a.players || a.name.localeCompare(b.name));
    const list = $('server-list');
    list.replaceChildren();
    $('list-status').textContent = filtered.length + ' server' + (filtered.length === 1 ? '' : 's') + ' shown · Refreshes every 30 seconds';
    if (!filtered.length) {
      list.append(element('div', servers.length ? 'No servers match your filters.' : 'No public servers are online yet. Host a server to get started.', 'empty'));
      return;
    }
    for (const server of filtered) {
      const card = element('article', undefined, 'server-card');
      const info = element('div');
      info.append(element('h3', server.name), element('p', server.description || 'Community server'),
        element('span', server.mode + ' · ' + server.players + '/' + server.capacity + ' players', 'tag'));
      const button = element('button', 'Copy address', 'secondary');
      button.type = 'button';
      button.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(server.host + ':' + server.port); button.textContent = 'Copied'; }
        catch { button.textContent = server.host + ':' + server.port; }
      });
      card.append(info, button);
      list.append(card);
    }
  }
  async function refresh() {
    try {
      const data = await request(api);
      servers = data.servers;
      $('server-count').textContent = servers.length;
      $('player-count').textContent = servers.reduce((n,s) => n + s.players, 0);
      $('directory-status').textContent = 'Online';
      $('hero-players').textContent = servers.reduce((n,s) => n + s.players, 0) + ' players online';
      $('hero-servers').textContent = servers.length + ' servers';
      document.querySelectorAll('[data-mode-count]').forEach(el => { el.textContent = servers.filter(s => s.mode === el.dataset.modeCount).length + ' servers'; });
      render();
    } catch {
      $('directory-status').textContent = 'Unavailable';
      $('hero-players').textContent = 'Player counts unavailable';
      $('hero-servers').textContent = 'Directory offline';
      document.querySelectorAll('[data-mode-count]').forEach(el => { el.textContent = 'Browse servers'; });
      $('server-count').textContent = '—';
      $('player-count').textContent = '—';
      $('list-status').textContent = 'The directory is unavailable. Please try again.';
      $('server-list').replaceChildren();
    }
  }
  async function mine() {
    try {
      const { servers: owned } = await request(api + '/mine');
      const root = $('owned');
      root.replaceChildren();
      for (const s of owned) {
        const row = element('div', undefined, 'server-card');
        row.append(element('span', s.name + ' · ' + s.host + ':' + s.port));
        const del = element('button', 'Remove listing', 'secondary');
        del.type = 'button';
        del.addEventListener('click', async () => {
          if (!confirm('Remove this listing?')) return;
          try { await request(api + '/' + s.id, { method: 'DELETE' }); await mine(); await refresh(); }
          catch (err) { $('form-status').textContent = err.message; }
        });
        row.append(del);
        root.append(row);
      }
    } catch { /* Sign-in is required for owner listings. */ }
  }
  for (const id of ['search','mode','sort']) $(id).addEventListener('input', render);
  $('refresh').addEventListener('click', refresh);
  $('register-toggle').addEventListener('click', async () => {
    const session = await request('/api/vodka/fluxer/session').catch(() => null);
    if (!session?.connected) {
      location.assign('/api/vodka/fluxer/login');
      return;
    }
    const form = $('register-form');
    form.hidden = !form.hidden;
    $('register-toggle').setAttribute('aria-expanded', String(!form.hidden));
    await mine();
  });
  $('register-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try {
      const data = await request(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      $('form-status').textContent = 'Listing created. Configure the server heartbeat for listing ' + data.server.id + '.';
      $('token').textContent = data.heartbeatToken;
      $('token-box').hidden = false;
      form.hidden = true;
      $('register-toggle').setAttribute('aria-expanded', 'false');
      await mine();
    } catch (err) { $('form-status').textContent = err.message; }
    finally { submit.disabled = false; }
  });
  document.querySelectorAll('[data-mode]').forEach(card => card.addEventListener('click', () => {
    $('mode').value = card.dataset.mode;
    if ($('directory-status').textContent === 'Online') render();
  }));
  const more = document.querySelector('.more');
  more.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { more.open = false; }));
  document.addEventListener('click', event => { if (!more.contains(event.target)) more.open = false; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && more.open) { more.open = false; more.querySelector('summary').focus(); } });
  function updateNav() {
    const hash = location.hash || '#home';
    document.querySelectorAll('.nav nav > a').forEach(a => {
      a.classList.toggle('active', a.getAttribute('href') === hash);
      if (a.getAttribute('href') === hash) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', updateNav);
  updateNav();
  refresh();
  mine();
  setInterval(refresh, 30000);
})();
