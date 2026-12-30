import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import test from 'node:test';
import { normalizeListingDesign } from '../docs/assets/js/vodka-listing-design-v1.mjs';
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

test('directory requires sign-in and restricts listing ownership', async () => {
  const { handleVodkaDirectory, VodkaDirectory } = await import('../cloudflare/vodka-directory.js');
  const basePath = '/api/vodka/fluxer/servers';
  const denied = await handleVodkaDirectory(new Request(base + basePath, {
    method: 'POST', headers: { Origin: base }, body: '{}',
  }), { ...env, NXE_PAIR_SESSIONS: {} }, basePath);
  assert.equal(denied.status, 401);
  const values = new Map();
  const storage = {
    transaction: async fn => fn(),
    get: async k => values.get(k),
    put: async (k,v) => values.set(k,v),
    delete: async k => values.delete(k),
    list: async () => new Map(values),
  };
  const directory = new VodkaDirectory({ storage });
  const act = (payload) => directory.fetch(new Request('https://directory.internal/vodka-directory', {
    method: 'POST', body: JSON.stringify(payload),
  }));
  const created = await act({ action: 'create', owner: 'owner', body: {
    name: 'Test server', developer: 'Example Studio', host: 'server.example.com', port: 30120, capacity: 32, mode: 'racing',
  } });
  assert.equal(created.status, 201);
  const { server, heartbeatToken } = await created.json();
  assert.deepEqual((await (await act({ action: 'list' })).json()).servers, []);
  assert.equal((await act({ action: 'heartbeat', id: server.id, token: 'wrong', body: { players: 2 } })).status, 401);
  assert.equal((await act({ action: 'heartbeat', id: server.id, token: heartbeatToken, body: { players: 2 } })).status, 200);
  const publicList = await (await act({ action: 'list' })).json();
  assert.equal(publicList.servers[0].players, 2);
  assert.equal(publicList.servers[0].mode, 'racing');
  assert.equal(publicList.servers[0].developer, 'Example Studio');
  assert.equal(publicList.servers[0].owner, undefined);
  const design = { columns:3, blocks:[{type:'title',span:2,align:'left'},{type:'developer',span:1,align:'right'},{type:'tags',span:3,align:'left'}], background:'#123456', accent:'#abcdef', artwork:'racing', tagline:'Weekend races', tags:['Events'] };
  assert.equal((await act({action:'appearance',owner:'other',id:server.id,body:{appearance:design}})).status,403);
  assert.equal((await act({action:'appearance',owner:'owner',id:server.id,body:{appearance:{...design,html:'<script>oops</script>'}}})).status,400);
  const updated = await act({action:'appearance',owner:'owner',id:server.id,body:{appearance:design}});
  assert.equal(updated.status,200);
  assert.equal((await updated.json()).server.appearance.tagline,'Weekend races');
  const updatedPublic = (await (await act({action:'list'})).json()).servers[0];
  assert.equal(updatedPublic.appearance.artwork,'racing');
  assert.deepEqual(updatedPublic.appearance.blocks,design.blocks);
  assert.equal(updatedPublic.players,2);
  assert.equal(updatedPublic.tokenHash,undefined);
  assert.equal((await act({action:'heartbeat',id:server.id,token:heartbeatToken,body:{players:3}})).status,200);
  const invalid = await act({ action: 'create', owner: 'owner', body: { name: 'Other', host: 'other.example.com', port: 30120, capacity: 32, mode: 'other' } });
  assert.equal(invalid.status, 400);
  assert.equal(publicList.servers[0].tokenHash, undefined);
  assert.equal((await act({ action: 'delete', id: server.id, owner: 'other' })).status, 403);
  assert.equal((await act({ action: 'delete', id: server.id, owner: 'owner' })).status, 200);
});


test('AI design data is validated and cannot introduce HTML, script, unsafe CSS or arbitrary URLs', () => {
  const good=normalizeListingDesign({layout:'split',background:'#224466',accent:'#AABBCC',artwork:'custom',imageUrl:'https://i.imgur.com/demo.webp',tagline:'Welcome',tags:['Events','Friends']});
  assert.equal(good.accent,'#aabbcc');
  assert.deepEqual(good.tags,['Events','Friends']);
  for(const bad of [
    {html:'<img onerror=alert(1)>'},{layout:'arbitrary'},{accent:'url(https://example.com)'},
    {artwork:'custom',imageUrl:'javascript:alert(1)'},{artwork:'custom',imageUrl:'https://localhost/x.png'},
    {artwork:'custom',imageUrl:'https://i.imgur.com/a.svg'},
    {artwork:'custom',imageUrl:'https://i.imgur.com@evil.test/a.png'},
    {tags:['one','two','three','four','five']},
    JSON.parse('{"__proto__":{"layout":"banner"}}'),
  ]) assert.throws(()=>normalizeListingDesign(bad));
});

test('custom AI grid supports independent component arrangement and rejects invalid blocks',()=>{
 const design=normalizeListingDesign({columns:4,blocks:[{type:'title',span:3,align:'center'},{type:'developer',span:1,align:'right'},{type:'tags',span:4,align:'left'}],padding:24,gap:8,radius:4});
 assert.equal(design.columns,4);
 assert.equal(design.blocks[0].span,3);
 assert.throws(()=>normalizeListingDesign({...design,blocks:[...design.blocks,{type:'title',span:1,align:'left'}]}));
 assert.throws(()=>normalizeListingDesign({...design,blocks:[{type:'title',span:99,align:'left'}]}));
 assert.throws(()=>normalizeListingDesign({...design,blocks:[{type:'html',span:1,align:'left'}]}));
});


test('VODKA Online website is retired while VODKA project remains on the homepage', async () => {
  const page=await readFile(new URL('../docs/index.html',import.meta.url),'utf8');
  assert.match(page,/aria-label="VODKA project"/);
  assert.doesNotMatch(page,/\/vodka\/online\/|GTA VI online|data-fluxer-/i);
  await assert.rejects(access(new URL('../docs/vodka/online/index.html',import.meta.url)),{code:'ENOENT'});
  await assert.rejects(access(new URL('../docs/vodka/online/servers/index.html',import.meta.url)),{code:'ENOENT'});
});
