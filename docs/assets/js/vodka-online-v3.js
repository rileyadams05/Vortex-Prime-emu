(() => {
  const $ = id => document.getElementById(id);
  const api = '/api/vodka/fluxer/servers';
  let servers = [];
  let directoryAvailable = false;
  let activeMode = 'all';
  const modes = ['roleplay', 'freeroam', 'racing'];
  const setText = (id, value) => { if ($(id)) $(id).textContent = value; };
  const modeLabels = {roleplay:'Roleplay',freeroam:'Freeroam',racing:'Racing'};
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
    if (!$('server-list') || !directoryAvailable) return;
    const search = $('search').value.trim().toLowerCase();
    const filtered = servers.filter(s => (activeMode === 'all' || s.mode === activeMode) &&
      [s.name, s.developer].some(value => typeof value === 'string' && value.toLowerCase().includes(search)));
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
      info.append(element('h3', server.name));
      if (server.developer) info.append(element('div', 'Developer: ' + server.developer, 'server-developer'));
      info.append(element('p', server.description || 'Community server'),
        element('span', (modeLabels[server.mode] || server.mode) + ' · ' + server.players + '/' + server.capacity + ' players', 'tag'));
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
    if (!$('server-list') && !$('server-count') && !document.querySelector('[data-mode-count]')) return;
    try {
      const data = await request(api);
      if (!Array.isArray(data.servers)) throw new Error('Invalid directory response');
      servers = data.servers.filter(server => modes.includes(server.mode));
      directoryAvailable = true;
      setText('server-count', servers.length);
      setText('player-count', servers.reduce((n,s) => n + s.players, 0));
      setText('directory-status', 'Online');
      document.querySelectorAll('[data-mode-count]').forEach(el => {
        el.textContent = servers.filter(s => s.mode === el.dataset.modeCount).length + ' servers';
      });
      render();
    } catch {
      directoryAvailable = false;
      servers = [];
      setText('directory-status', 'Unavailable');
      setText('server-count', '—');
      setText('player-count', '—');
      setText('list-status', 'The directory is unavailable. Please try again.');
      $('server-list')?.replaceChildren();
    }
  }
  async function mine() {
    if (!$('owned')) return;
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
  const modeButtons = [...document.querySelectorAll('[data-server-mode]')];
  function selectMode(mode, updateUrl = false) {
    activeMode = modes.includes(mode) ? mode : 'all';
    modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.serverMode === activeMode)));
    if (updateUrl) {
      const url = new URL(location.href);
      if (activeMode === 'all') url.searchParams.delete('mode');
      else url.searchParams.set('mode', activeMode);
      history.replaceState(null, '', url);
    }
    render();
  }
  if (modeButtons.length) {
    selectMode(new URLSearchParams(location.search).get('mode'));
    modeButtons.forEach(button => button.addEventListener('click', () => selectMode(button.dataset.serverMode, true)));
  }
  for (const id of ['search','sort']) $(id)?.addEventListener('input', render);
  $('refresh')?.addEventListener('click', refresh);
  $('register-toggle')?.addEventListener('click', async () => {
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
  $('register-form')?.addEventListener('submit', async event => {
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
  const more = document.querySelector('.more');
  more.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { more.open = false; }));
  document.addEventListener('click', event => { if (!more.contains(event.target)) more.open = false; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && more.open) { more.open = false; more.querySelector('summary').focus(); } });
  // Preserve the old fragment links with a redirect to the dedicated route.
  if (location.pathname.replace(/\/$/, '') === '/vodka/online') {
    const routes = {servers:'servers',hosting:'hosting',docs:'docs',community:'community',releases:'release-notes',resources:'resources',stats:'player-stats',about:'about'};
    const route = routes[location.hash.slice(1)];
    if (route) { location.replace('/vodka/online/' + route + '/' + location.search); return; }
  }
  refresh();
  mine();
  if ($('server-list') || $('server-count') || document.querySelector('[data-mode-count]')) setInterval(refresh, 30000);
})();
