import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { makeServerToml } from '../docs/assets/js/vodka-server-config-v1.mjs';
import vm from 'node:vm';
import { normalizeListingDesign, createListingCard } from '../docs/assets/js/vodka-listing-design-v1.mjs';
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

test('VODKA Online has separate pages, three modes and shared sign-in', async () => {
  const readPage = (route = '') => readFile(new URL('../docs/vodka/online/' + route + 'index.html', import.meta.url), 'utf8');
  const home = await readPage();
  const routes = ['servers','hosting','docs','community','release-notes','resources','player-stats','about'];
  const pages = [null, ...await Promise.all(routes.map(route => readPage(route + '/')))];
  for (const page of pages.slice(1)) {
    assert.doesNotMatch(page, /<a[^>]*>Home<\/a>/);
    assert.match(page, /class="brand" href="\/vodka\/online\/servers\/"/);
    assert.match(page, /data-fluxer-account/);
    assert.match(page, /data-fluxer-login/);
    assert.match(page, /vodka-online-icon\.webp/);
    assert.equal((page.match(/class="menu-icon"/g) || []).length, 4);
    assert.match(page, /class="menu-chevron"/);
    assert.equal((page.match(/aria-current="page"/g) || []).length, 1);
    for (const route of routes) assert.ok(page.includes('href="/vodka/online/' + route + '/"'));
  }
  assert.match(home, /vodka-online-entry-v1\.js/);
  assert.doesNotMatch(home, /<nav|home-banner|home-mode-card/);
  assert.match(pages[1], /id="server-list"/);
  assert.match(pages[2], /id="register-form"/);
  assert.match(pages[3], /VODKA Online guide/);
  assert.match(pages[4], /official VODKA Online community is coming soon/);
  assert.doesNotMatch(pages[4], /discord\.gg|Join Discord/i);
  assert.match(pages[7], /id="player-count"/);
  assert.match(pages[1], /data-server-mode="racing"/);
  assert.match(pages[2], /value="racing"/);
  assert.doesNotMatch(pages[1] + pages[2], /value="other"/);
  const script = await readFile(new URL('../docs/assets/js/vodka-online-v5.mjs', import.meta.url), 'utf8');
  assert.match(script, /\/api\/vodka\/fluxer\/servers/);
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


test('server filters use all four original WebP artworks', async () => {
  const page = await readFile(new URL('../docs/vodka/online/servers/index.html', import.meta.url), 'utf8');
  for (const [mode, asset] of Object.entries({all:'play-your-way',roleplay:'roleplay',freeroam:'freeroam',racing:'racing'})) {
    assert.match(page, new RegExp('data-server-mode="' + mode + '"[^>]*><span class="server-art-frame"><img src="/assets/images/vodka-online-' + asset + '\\.webp"'));
  }
  for (const [name, expected] of Object.entries({
    roleplay: '6ffbc7a72d7bb11326c0257280f018d0c31b36fff6ff050af5ea45e37ebfe287',
    freeroam: '1c2bfb1d5800c6fa976e9d3fb7d03ea02d2bda9417ff7f39b935c1f1aae86e92',
    racing: '234b719651936733f97c0684681cf58ffe452e7b8b63ddabe035545cd8e004e5',
    'play-your-way': 'd9ae589bee61d0ef14bfdec03d8f89db049874e3f2624a9b202c338098be2a7b',
  })) {
    const bytes = await readFile(new URL('../docs/assets/images/vodka-online-' + name + '.webp', import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, name);
  }
});


test('root redirects to Servers, preserving login query and legacy links', async () => {
  const root = await readFile(new URL('../docs/vodka/online/index.html', import.meta.url), 'utf8');
  const script = await readFile(new URL('../docs/assets/js/vodka-online-entry-v1.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../docs/assets/css/vodka-online-servers-v4.css', import.meta.url), 'utf8');
  assert.match(root, /rel="canonical" href="https:\/\/vortex-prime-emu\.com\/vodka\/online\/servers\/"/);
  for (const [hash,search,expected] of [['','?fluxer=connected','/vodka/online/servers/?fluxer=connected'],['#hosting','','/vodka/online/hosting/'],['#constructor','','/vodka/online/servers/']]) {
    let target;
    vm.runInNewContext(script,{location:{hash,search,replace(url){target=url;}}});
    assert.equal(target,expected);
  }
  assert.match(css, /repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /object-fit: cover/);
  assert.doesNotMatch(css, /object-fit: contain/);
});


test('server mode buttons and search work independently against real directory-shaped data', async () => {
  const page = await readFile(new URL('../docs/vodka/online/servers/index.html', import.meta.url), 'utf8');
  const hosting = await readFile(new URL('../docs/vodka/online/hosting/index.html', import.meta.url), 'utf8');
  const script = await readFile(new URL('../docs/assets/js/vodka-online-v5.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /<select id="(?:mode|sort)"|Search servers or game modes|id="refresh"|Most players|Name A–Z/);
  assert.match(page, /placeholder="Search by server or developer name"/);
  assert.match(hosting, /name="developer" maxlength="64" required/);
  function node(tag, value = '') {
    return { tag, value, textContent: '', children: [], attributes: {}, listeners: {}, dataset: {},
      append(...nodes) { this.children.push(...nodes); }, replaceChildren() { this.children = []; },
      setAttribute(k,v) { this.attributes[k]=v; }, addEventListener(k,fn) { this.listeners[k]=fn; },
      querySelectorAll() { return []; }, contains() { return false; } };
  }
  const modes = ['all','roleplay','freeroam','racing'].map(mode => {
    const button = node('button'); button.dataset.serverMode = mode; return button;
  });
  const list = node('list'), search = node('input'), status = node('p');
  const elements = {'server-list':list, search, 'list-status':status};
  const records = [
    {name:'Strait City', developer:'North Studio', mode:'roleplay', description:'Racing is fun', players:4, capacity:32},
    {name:'Coastal Sprint', developer:'South Studio', mode:'racing', description:'North Studio fans', players:6, capacity:32},
    {name:'Island Escape', mode:'freeroam', description:'North Studio', players:2, capacity:32},
  ];
  const location = new URL('https://vortex-prime-emu.com/vodka/online/servers/?mode=racing');
  let interval;
  const context = { URL, URLSearchParams, location, history:{replaceState(a,b,url){location.href=url.href;}},
    document:{getElementById:id=>elements[id]||null, createElement:node,
      querySelectorAll:q=>q==='[data-server-mode]'?modes:[], querySelector:q=>q==='.more'?node('details'):null, addEventListener(){}},
    fetch:async()=>({ok:true,json:async()=>({servers:records})}), setInterval(fn,ms){interval=ms;}, navigator:{} };
  vm.runInNewContext(script.replace(/^import[^\n]*\n/,''),{...context,createListingCard});
  await new Promise(resolve=>setImmediate(resolve));
  const names=()=>list.children.filter(n=>n.tag==='article').map(n=>n.children[0].children[0].textContent);
  assert.deepEqual(names(),['Coastal Sprint']);
  assert.equal(interval,30000);
  assert.equal(modes[3].attributes['aria-pressed'],'true');
  modes[0].listeners.click();
  assert.equal(location.search,'');
  assert.deepEqual(names(),['Strait City','Coastal Sprint','Island Escape']);
  search.value='north studio'; search.listeners.input();
  assert.deepEqual(names(),['Strait City']);
  search.value='racing'; search.listeners.input();
  assert.deepEqual(names(),[]);
  search.value='coastal'; search.listeners.input();
  assert.deepEqual(names(),['Coastal Sprint']);
  modes[1].listeners.click();
  assert.deepEqual(names(),[]);
  search.value=''; search.listeners.input();
  assert.deepEqual(names(),['Strait City']);
  assert.equal(location.search,'?mode=roleplay');
});


test('Fluxer account controls are exclusive to VODKA Online, not the Vortex Prime landing page', async () => {
  const main = await readFile(new URL('../docs/index.html', import.meta.url), 'utf8');
  const servers = await readFile(new URL('../docs/vodka/online/servers/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /data-fluxer-|fluxer-account\.(?:css|js)|\/api\/vodka\/fluxer/);
  assert.match(main, /href="\/vodka\/online\/"[^>]*>GTA VI online<\/a>/);
  assert.match(servers, /data-fluxer-account/);
  assert.match(servers, /data-fluxer-login/);
  assert.match(servers, /fluxer-account\.js/);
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

test('hosting includes Windows-only config download and data-only AI file upload', async () => {
  const page=await readFile(new URL('../docs/vodka/online/hosting/index.html',import.meta.url),'utf8');
  assert.match(page,/id="listing-preview"/);
  assert.match(page,/id="copy-design-prompt"/);
  assert.match(page,/id="design-file" accept="\.json,application\/json"/);
  assert.match(page,/id="publish-listing"/);
  assert.match(page,/vodka-hosting-v1\.mjs/);
  assert.match(page,/Run on Windows/);
  assert.match(page,/Download server\.toml/);
  assert.doesNotMatch(page,/Download Windows server|Run on Linux|id="design-layout"|id="design-json"/);
});


test('custom AI grid supports independent component arrangement and rejects invalid blocks',()=>{
 const design=normalizeListingDesign({columns:4,blocks:[{type:'title',span:3,align:'center'},{type:'developer',span:1,align:'right'},{type:'tags',span:4,align:'left'}],padding:24,gap:8,radius:4});
 assert.equal(design.columns,4);
 assert.equal(design.blocks[0].span,3);
 assert.throws(()=>normalizeListingDesign({...design,blocks:[...design.blocks,{type:'title',span:1,align:'left'}]}));
 assert.throws(()=>normalizeListingDesign({...design,blocks:[{type:'title',span:99,align:'left'}]}));
 assert.throws(()=>normalizeListingDesign({...design,blocks:[{type:'html',span:1,align:'left'}]}));
});

test('server.toml uses documented settings and does not join upstream public directory',()=>{
 const data={name:'My "server"',capacity:32,port:30120,audience:'public'};
 const config=makeServerToml(data);
 assert.match(config,/who = "friends"/);
 assert.match(config,/bind = "0\.0\.0\.0:30120"/);
 assert.match(config,/max_players = 32/);
 assert.match(config,/open_port = true/);
 assert.match(config,/enabled = false/);
 assert.match(makeServerToml({...data,audience:'home'}),/open_port = false/);
 assert.throws(()=>makeServerToml({...data,port:65536}));
 assert.throws(()=>makeServerToml({...data,name:'bad\nname'}));
});
