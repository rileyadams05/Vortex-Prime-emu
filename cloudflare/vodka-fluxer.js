const SITE = 'https://vortex-prime-emu.com';
const CALLBACK = `${SITE}/api/vodka/fluxer/callback`;
const PAGE = `${SITE}/vodka/online/`;
const FLUXER_API = 'https://fluxer.com/api/v1/oauth2';
const TRANSACTION_COOKIE = 'vodka_fluxer_transaction';
const SESSION_COOKIE = 'vodka_fluxer_website_session';
const COOKIE_PATH = '/api/vodka/fluxer';
const TRANSACTION_SECONDS = 600;
const SESSION_SECONDS = 60 * 60 * 8;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function configured(env) {
  return /^\d{15,24}$/.test(String(env.FLUXER_CLIENT_ID || '')) &&
    Boolean(env.FLUXER_CLIENT_SECRET && env.SESSION_SECRET);
}

function randomUrlSafe(byteCount) {
  return encode(crypto.getRandomValues(new Uint8Array(byteCount)));
}

function encode(bytes) {
  let value = '';
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid cookie');
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function key(env, purpose) {
  if (!env.SESSION_SECRET) throw new Error('Session key is unavailable');
  const material = await crypto.subtle.digest('SHA-256', encoder.encode(`vodka-fluxer:${purpose}:v1:${env.SESSION_SECRET}`));
  return crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function seal(env, purpose, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env, purpose), encoder.encode(JSON.stringify(payload)));
  return `v1.${encode(iv)}.${encode(new Uint8Array(ciphertext))}`;
}

async function open(env, purpose, value) {
  try {
    const [version, iv, ciphertext] = String(value || '').split('.');
    if (version !== 'v1' || !iv || !ciphertext) return null;
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, await key(env, purpose), decode(ciphertext));
    const payload = JSON.parse(decoder.decode(plaintext));
    return Number.isFinite(payload.exp) && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

function readCookie(request, name) {
  const parts = (request.headers.get('Cookie') || '').split(';');
  const match = parts.find((part) => part.trim().startsWith(`${name}=`));
  return match ? match.trim().slice(name.length + 1) : '';
}

function cookie(name, value, seconds) {
  return `${name}=${value}; Path=${COOKIE_PATH}; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
}

function redirect(status, cookies = []) {
  const target = new URL(PAGE);
  target.searchParams.set('fluxer', status);
  const headers = new Headers({ Location: target.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 302, headers });
}

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

function avatarUrl(user) {
  if (!user?.id || !/^\d{15,24}$/.test(String(user.id))) return null;
  if (user.avatar && /^(?:a_)?[A-Za-z0-9_-]{1,128}$/.test(user.avatar)) {
    return `https://fluxerusercontent.com/avatars/${user.id}/${user.avatar}.webp?size=128&animated=false`;
  }
  return `https://fluxerstatic.com/avatars/${BigInt(user.id) % 6n}.png`;
}

async function revokeTokens(env, tokens) {
  if (!tokens?.refresh_token) return false;
  const response = await fetch(`${FLUXER_API}/token/revoke`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: tokens.refresh_token, token_type_hint: 'refresh_token', client_id: env.FLUXER_CLIENT_ID, client_secret: env.FLUXER_CLIENT_SECRET }),
  });
  return response.ok;
}

export async function handleVodkaFluxer(request, env, path) {
  if (path === 'api/vodka/fluxer/config') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    return json({ available: configured(env) });
  }
  if (path === 'api/vodka/fluxer/login') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    if (!configured(env)) return redirect('unavailable');
    const state = randomUrlSafe(32);
    const verifier = randomUrlSafe(64);
    const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier))));
    const transaction = await seal(env, 'transaction', { state, verifier, exp: Date.now() + TRANSACTION_SECONDS * 1000 });
    const authorize = new URL(`${FLUXER_API}/authorize`);
    authorize.searchParams.set('response_type', 'code');
    authorize.searchParams.set('client_id', env.FLUXER_CLIENT_ID);
    authorize.searchParams.set('redirect_uri', CALLBACK);
    authorize.searchParams.set('scope', 'identify');
    authorize.searchParams.set('state', state);
    authorize.searchParams.set('code_challenge', challenge);
    authorize.searchParams.set('code_challenge_method', 'S256');
    return new Response(null, {
      status: 302,
      headers: { Location: authorize.toString(), 'Set-Cookie': cookie(TRANSACTION_COOKIE, transaction, TRANSACTION_SECONDS), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
    });
  }
  if (path === 'api/vodka/fluxer/callback') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const clearTransaction = cookie(TRANSACTION_COOKIE, '', 0);
    const url = new URL(request.url);
    const transaction = await open(env, 'transaction', readCookie(request, TRANSACTION_COOKIE));
    const state = url.searchParams.get('state') || '';
    const code = url.searchParams.get('code') || '';
    if (!transaction || !state || !code || url.searchParams.has('error') ||
        !safeEqual(state, transaction.state) || !configured(env)) {
      return redirect('error', [clearTransaction]);
    }
    let tokens;
    try {
      const body = new URLSearchParams({
        grant_type: 'authorization_code', code, redirect_uri: CALLBACK,
        code_verifier: transaction.verifier,
        client_id: env.FLUXER_CLIENT_ID,
        client_secret: env.FLUXER_CLIENT_SECRET,
      });
      const exchanged = await fetch(`${FLUXER_API}/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
      });
      tokens = await exchanged.json().catch(() => null);
      if (!exchanged.ok || !tokens?.access_token || !tokens?.refresh_token || !String(tokens.scope || '').split(' ').includes('identify')) throw new Error('Token exchange failed');
      const profileResponse = await fetch(`${FLUXER_API}/userinfo`, {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      const profile = await profileResponse.json().catch(() => null);
      if (!profileResponse.ok || !/^\d{15,24}$/.test(String(profile?.sub || '')) || profile.bot === true) throw new Error('Profile lookup failed');
      if (!await revokeTokens(env, tokens)) throw new Error('Token revocation failed');
      const username = typeof profile.username === 'string' ? profile.username.trim().slice(0, 100) : '';
      if (!username) throw new Error('Invalid username');
      const avatar = typeof profile.avatar === 'string' && /^(?:a_)?[A-Za-z0-9_-]{1,128}$/.test(profile.avatar)
        ? profile.avatar : null;
      const session = await seal(env, 'session', { id: String(profile.sub), username, avatar, exp: Date.now() + SESSION_SECONDS * 1000 });
      return redirect('connected', [clearTransaction, cookie(SESSION_COOKIE, session, SESSION_SECONDS)]);
    } catch {
      if (tokens?.refresh_token) await revokeTokens(env, tokens).catch(() => false);
      return redirect('error', [clearTransaction]);
    }
  }
  if (path === 'api/vodka/fluxer/session') {
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const session = await open(env, 'session', readCookie(request, SESSION_COOKIE));
    return json({ connected: Boolean(session), user: session ? {
      username: session.username || session.name,
      avatarUrl: avatarUrl(session),
    } : null, gameAuthenticated: false });
  }
  if (path === 'api/vodka/fluxer/logout') {
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    if (request.headers.get('Origin') !== SITE) return json({ error: 'Invalid origin' }, 403);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
  }
  return null;
}

function safeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(String(right || ''));
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

// Read the existing website session for owner-managed directory listings.
export async function readVodkaWebsiteSession(request, env) {
  return open(env, 'session', readCookie(request, SESSION_COOKIE));
}
