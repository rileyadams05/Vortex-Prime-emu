import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { handleVodkaFluxer } from '../cloudflare/vodka-fluxer.js';

const env = {
  FLUXER_CLIENT_ID: '1501314400000098182',
  FLUXER_CLIENT_SECRET: 'test-only-client-secret',
  SESSION_SECRET: 'test-only-session-secret-with-enough-entropy',
};
const base = 'https://vortex-prime-emu.com';
const call = (path, request, vars = env) => handleVodkaFluxer(request || new Request(`${base}/${path}`), vars, path);
const cookieValue = (response, name) => {
  const entry = response.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  assert.ok(entry, `Missing ${name} cookie`);
  return entry.split(';', 1)[0];
};

test('VODKA Online page links the button and one FasterMP setup guide', async () => {
  const home = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');
  const page = await readFile(new URL('../docs/vodka/online/index.html', import.meta.url), 'utf8');
  assert.match(home, /href="\/vodka\/online\/"[^>]*>GTA VI online<\/a>/);
  assert.match(home, /data-fluxer-account/);
  assert.match(page, /data-fluxer-account/);
  assert.match(page, /data-fluxer-login/);
  assert.match(page, /data-fluxer-logout/);
  assert.doesNotMatch(page, /Disconnect on this website/);
  assert.match(page, /https:\/\/fastermp\.app\/servers/);
  assert.match(page, /https:\/\/fastermp\.app\/docs\/quick-play/);
  assert.match(page, /https:\/\/fastermp\.app\/widgets/);
  assert.match(page, /https:\/\/fastermp\.app\/hosting/);
  assert.doesNotMatch(page, /Browse live FasterMP servers|Host or manage a server at FasterMP/);
  assert.match(page, /Guest servers will remain usable without Fluxer/);
  assert.match(page, /Launcher integration in progress/);
  assert.equal((page.match(/class="panel"/g) || []).length, 1);
});

test('each login gets new state and S256 challenge, with no secret in the URL', async () => {
  const first = await call('api/vodka/fluxer/login');
  const second = await call('api/vodka/fluxer/login');
  assert.equal(first.status, 302);
  const one = new URL(first.headers.get('Location'));
  const two = new URL(second.headers.get('Location'));
  assert.equal(one.origin, 'https://fluxer.com');
  assert.equal(one.pathname, '/api/v1/oauth2/authorize');
  assert.equal(one.searchParams.get('client_id'), env.FLUXER_CLIENT_ID);
  assert.equal(one.searchParams.get('redirect_uri'), `${base}/api/vodka/fluxer/callback`);
  assert.equal(one.searchParams.get('response_type'), 'code');
  assert.equal(one.searchParams.get('scope'), 'identify');
  assert.equal(one.searchParams.get('code_challenge_method'), 'S256');
  assert.notEqual(one.searchParams.get('state'), two.searchParams.get('state'));
  assert.notEqual(one.searchParams.get('code_challenge'), two.searchParams.get('code_challenge'));
  assert.ok(!first.headers.get('Location').includes(env.FLUXER_CLIENT_SECRET));
  assert.match(first.headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/);
});

test('callback checks state and PKCE, exchanges tokens on server, and creates only a website session', async () => {
  const originalFetch = globalThis.fetch;
  const login = await call('api/vodka/fluxer/login');
  const authorization = new URL(login.headers.get('Location'));
  const transaction = cookieValue(login, 'vodka_fluxer_transaction');
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/token')) return Response.json({ access_token: 'temporary-access', refresh_token: 'temporary-refresh', scope: 'identify' });
    if (url.endsWith('/userinfo')) return Response.json({ sub: '1501314400000098183', username: 'player', global_name: 'Player One', avatar: 'abc123', bot: false });
    if (url.endsWith('/token/revoke')) return new Response(null, { status: 200 });
    throw new Error('Unexpected request');
  };
  try {
    const wrong = await call('api/vodka/fluxer/callback', new Request(`${base}/api/vodka/fluxer/callback?code=sample&state=wrong`, { headers: { Cookie: transaction } }));
    assert.equal(new URL(wrong.headers.get('Location')).searchParams.get('fluxer'), 'error');
    assert.equal(calls.length, 0);
    const valid = await call('api/vodka/fluxer/callback', new Request(`${base}/api/vodka/fluxer/callback?code=sample&state=${authorization.searchParams.get('state')}`, { headers: { Cookie: transaction } }));
    assert.equal(new URL(valid.headers.get('Location')).searchParams.get('fluxer'), 'connected');
    assert.deepEqual(calls.map((item) => new URL(item.url).pathname), ['/api/v1/oauth2/token', '/api/v1/oauth2/userinfo', '/api/v1/oauth2/token/revoke']);
    const form = new URLSearchParams(calls[0].options.body);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(form.get('code_verifier'))));
    const challenge = Buffer.from(digest).toString('base64url');
    assert.equal(challenge, authorization.searchParams.get('code_challenge'));
    assert.equal(form.get('redirect_uri'), `${base}/api/vodka/fluxer/callback`);
    assert.equal(calls[1].options.headers.Authorization, 'Bearer temporary-access');
    const sessionCookie = cookieValue(valid, 'vodka_fluxer_website_session');
    assert.ok(!sessionCookie.includes('temporary-access'));
    assert.ok(!sessionCookie.includes('temporary-refresh'));
    const session = await call('api/vodka/fluxer/session', new Request(`${base}/api/vodka/fluxer/session`, { headers: { Cookie: sessionCookie } }));
    assert.deepEqual(await session.json(), {
      connected: true,
      user: { username: 'player', avatarUrl: 'https://fluxerusercontent.com/avatars/1501314400000098183/abc123.webp?size=128&animated=false' },
      gameAuthenticated: false,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('unconfigured login is unavailable and logout requires the website origin', async () => {
  const unavailable = await call('api/vodka/fluxer/login', undefined, {});
  assert.equal(new URL(unavailable.headers.get('Location')).searchParams.get('fluxer'), 'unavailable');
  const refused = await call('api/vodka/fluxer/logout', new Request(`${base}/api/vodka/fluxer/logout`, { method: 'POST', headers: { Origin: 'https://example.com' } }));
  assert.equal(refused.status, 403);
  const logout = await call('api/vodka/fluxer/logout', new Request(`${base}/api/vodka/fluxer/logout`, { method: 'POST', headers: { Origin: base } }));
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('Set-Cookie'), /Max-Age=0/);
});
