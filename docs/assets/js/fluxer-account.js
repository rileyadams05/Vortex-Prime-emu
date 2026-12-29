(() => {
  const account = document.querySelector('[data-fluxer-account]');
  if (!account) return;

  const toggle = account.querySelector('[data-fluxer-toggle]');
  const menu = account.querySelector('[data-fluxer-menu]');
  const guest = account.querySelector('[data-fluxer-guest]');
  const avatar = account.querySelector('[data-fluxer-avatar]');
  const name = account.querySelector('[data-fluxer-name]');
  const login = account.querySelector('[data-fluxer-login]');
  const logout = account.querySelector('[data-fluxer-logout]');
  const error = account.querySelector('[data-fluxer-error]');

  function setError(message) {
    error.textContent = message || '';
    error.hidden = !message;
  }

  function showMenu(open) {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  }

  function showSession(session, available) {
    const user = session?.connected ? session.user : null;
    const username = typeof user?.username === 'string' && user.username ? user.username : null;
    const avatarUrl = typeof user?.avatarUrl === 'string' && /^https:\/\/fluxer(?:usercontent|static)\.com\/avatars\//.test(user.avatarUrl)
      ? user.avatarUrl : null;
    name.textContent = username || 'Account';
    toggle.setAttribute('aria-label', username ? `Account: ${username}` : 'Account');
    avatar.hidden = !username || !avatarUrl;
    guest.hidden = !avatar.hidden;
    if (!avatar.hidden) avatar.src = avatarUrl;
    else avatar.removeAttribute('src');
    login.hidden = Boolean(username) || !available;
    logout.hidden = !username;
    if (!available && !username) setError('Fluxer login is temporarily unavailable.');
    else setError('');
  }

  async function refresh() {
    try {
      const [configResponse, sessionResponse] = await Promise.all([
        fetch('/api/vodka/fluxer/config', { credentials: 'same-origin', cache: 'no-store' }),
        fetch('/api/vodka/fluxer/session', { credentials: 'same-origin', cache: 'no-store' }),
      ]);
      if (!configResponse.ok || !sessionResponse.ok) throw new Error('Unavailable');
      const [config, session] = await Promise.all([configResponse.json(), sessionResponse.json()]);
      showSession(session, config.available === true);
    } catch {
      showSession(null, false);
    }
  }

  toggle.addEventListener('click', () => showMenu(menu.hidden));
  document.addEventListener('click', (event) => {
    if (!account.contains(event.target)) showMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      showMenu(false);
      toggle.focus();
    }
  });
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    setError('');
    try {
      const response = await fetch('/api/vodka/fluxer/logout', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
      });
      if (!response.ok) throw new Error('Logout failed');
      await refresh();
      showMenu(false);
    } catch {
      setError('Could not log out. Please try again.');
    } finally {
      logout.disabled = false;
    }
  });

  avatar.addEventListener('error', () => {
    avatar.hidden = true;
    guest.hidden = false;
  });
  window.addEventListener('focus', refresh);
  refresh();
})();
