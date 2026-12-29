(() => {
  const login = document.getElementById('fluxerLogin');
  const logout = document.getElementById('fluxerLogout');
  const status = document.getElementById('fluxerStatus');
  const params = new URLSearchParams(location.search);
  const result = params.get('fluxer');
  if (result) history.replaceState(null, '', location.pathname);

  async function refresh() {
    try {
      const [configResponse, sessionResponse] = await Promise.all([
        fetch('/api/vodka/fluxer/config', { credentials: 'same-origin', cache: 'no-store' }),
        fetch('/api/vodka/fluxer/session', { credentials: 'same-origin', cache: 'no-store' }),
      ]);
      if (!configResponse.ok || !sessionResponse.ok) throw new Error('Sign-in service unavailable');
      const config = await configResponse.json();
      const session = await sessionResponse.json();
      login.disabled = !config.available;
      logout.hidden = !session.connected;
      if (session.connected) {
        status.textContent = `Connected to this website as ${session.user?.name || 'a Fluxer user'}.`;
      } else if (!config.available) {
        status.textContent = 'Fluxer website sign-in is being configured. Please check back soon.';
      } else if (result === 'error') {
        status.textContent = 'Fluxer sign-in did not finish. Please try again.';
      } else {
        status.textContent = 'Fluxer sign-in is optional. Guest servers do not require it.';
      }
    } catch {
      login.disabled = true;
      logout.hidden = true;
      status.textContent = 'Fluxer website sign-in is temporarily unavailable.';
    }
  }

  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await fetch('/api/vodka/fluxer/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store' });
    } finally {
      logout.disabled = false;
      await refresh();
    }
  });
  refresh();
})();
