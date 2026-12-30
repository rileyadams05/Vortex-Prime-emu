import { readVodkaWebsiteSession } from './vodka-fluxer.js';
import { normalizeListingDesign } from '../docs/assets/js/vodka-listing-design-v1.mjs';

const SITE = 'https://vortex-prime-emu.com';
const BASE = '/api/vodka/fluxer/servers';
const TTL = 90_000;
const MODES = ['roleplay', 'freeroam', 'racing'];
const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});
const hash = async (value) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), n => n.toString(16).padStart(2, '0')).join('');
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');

export async function handleVodkaDirectory(request, env, path) {
  if (!env.NXE_PAIR_SESSIONS) return reply({ error: 'Directory is not configured.' }, 503);
  const method = request.method;
  let action;
  if (path === BASE && method === 'GET') action = 'list';
  else if (path === BASE && method === 'POST') action = 'create';
  else if (path === BASE + '/mine' && method === 'GET') action = 'mine';
  else if (new RegExp('^' + BASE + '/[a-f0-9-]{36}$').test(path) && method === 'DELETE') action = 'delete';
  else if (new RegExp('^' + BASE + '/[a-f0-9-]{36}/appearance$').test(path) && method === 'PATCH') action = 'appearance';
  else if (new RegExp('^' + BASE + '/[a-f0-9-]{36}/heartbeat$').test(path) && method === 'POST') action = 'heartbeat';
  else return reply({ error: 'Not found or method not allowed.' }, 404);

  let owner = null;
  if (['create', 'mine', 'delete', 'appearance'].includes(action)) {
    if (method !== 'GET' && request.headers.get('Origin') !== SITE) return reply({ error: 'Invalid origin.' }, 403);
    const session = await readVodkaWebsiteSession(request, env);
    if (!session?.id) return reply({ error: 'Sign in with Fluxer to manage listings.' }, 401);
    owner = session.id;
  }
  let body = {};
  if (action === 'create' || action === 'heartbeat' || action === 'appearance') {
    if (Number(request.headers.get('Content-Length') || 0) > 4096) return reply({ error: 'Request too large.' }, 413);
    const raw = await request.text();
    if (raw.length > 4096) return reply({ error: 'Request too large.' }, 413);
    try { body = JSON.parse(raw); } catch { return reply({ error: 'Invalid JSON.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ error: 'Invalid body.' }, 400);
  }
  const id = path.slice(BASE.length + 1).split('/')[0];
  const token = action === 'heartbeat' ? (request.headers.get('Authorization') || '').replace(/^Bearer /, '') : '';
  if (action === 'heartbeat' && !/^[a-f0-9]{64}$/.test(token)) return reply({ error: 'Invalid token.' }, 401);
  const stub = env.NXE_PAIR_SESSIONS.get(env.NXE_PAIR_SESSIONS.idFromName('vodka-public-directory-v1'));
  return stub.fetch('https://directory.internal/vodka-directory', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, owner, id, body, token }),
  });
}

function validHost(value) {
  if (typeof value !== 'string' || value.length > 253) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(value)) {
    const parts = value.split('.').map(Number);
    return parts.every(n => n >= 0 && n <= 255) && parts[0] !== 0 && parts[0] !== 127 && parts[0] !== 10 &&
      !(parts[0] === 192 && parts[1] === 168) && !(parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) &&
      !(parts[0] === 169 && parts[1] === 254) && parts[0] < 224;
  }
  return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(value) &&
    !/\.(local|localhost|internal|lan)$/i.test(value);
}
function listing(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const host = typeof body.host === 'string' ? body.host.trim().toLowerCase() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const developer = typeof body.developer === 'string' ? body.developer.trim() : '';
  if (body.developer !== undefined && (typeof body.developer !== 'string' || !developer || developer.length > 64)) return null;
  const port = Number(body.port), capacity = Number(body.capacity);
  if (!name || name.length > 64 || !validHost(host) || description.length > 240 ||
      !Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(capacity) || capacity < 1 ||
      capacity > 65535 || !MODES.includes(body.mode)) return null;
  let appearance;
  try { appearance = normalizeListingDesign(body.appearance); } catch { return null; }
  return { name, host, port, capacity, description, developer, mode: body.mode, appearance };
}
const publicEntry = (entry) => ({
  id: entry.id, name: entry.name, host: entry.host, port: entry.port, capacity: entry.capacity,
  description: entry.description, developer: entry.developer || '', mode: entry.mode, players: entry.players, updatedAt: entry.updatedAt,
  appearance: entry.appearance || null,
});

export class VodkaDirectory {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const { action, owner, id, body, token } = await request.json();
    const storage = this.ctx.storage;
    const secret = action === 'create' ? random() : '';
    const tokenHash = secret ? await hash(secret) : '';
    const suppliedHash = action === 'heartbeat' ? await hash(token) : '';
    // SQLite-backed storage uses the context storage object within transactions.
    return storage.transaction(async () => {
      const tx = storage;
      const entry = id ? await tx.get('server:' + id) : null;
      if (action === 'list' || action === 'mine') {
        const entries = await tx.list({ prefix: 'server:' });
        const values = [...entries.values()];
        if (action === 'mine') return reply({ servers: values.filter(e => e.owner === owner).map(publicEntry) });
        return reply({ servers: values.filter(e => MODES.includes(e.mode) && e.updatedAt && Date.now() - e.updatedAt < TTL).map(publicEntry) });
      }
      if (action === 'create') {
        const data = listing(body);
        if (!data) return reply({ error: 'Check the server details.' }, 400);
        const entries = await tx.list({ prefix: 'server:' });
        if ([...entries.values()].filter(e => e.owner === owner).length >= 5) return reply({ error: 'Listing limit reached.' }, 409);
        if ([...entries.values()].some(e => e.host === data.host && e.port === data.port)) return reply({ error: 'Endpoint already registered.' }, 409);
        const newId = crypto.randomUUID();
        const record = { ...data, id: newId, owner, tokenHash, players: 0, updatedAt: null };
        await tx.put('server:' + newId, record);
        return reply({ server: publicEntry(record), heartbeatToken: secret }, 201);
      }
      if (!entry) return reply({ error: 'Listing not found.' }, 404);
      if (action === 'appearance') {
        if (entry.owner !== owner) return reply({ error: 'Forbidden.' }, 403);
        let appearance;
        try { appearance = normalizeListingDesign(body.appearance); } catch (err) { return reply({ error: err.message }, 400); }
        entry.appearance = appearance;
        await tx.put('server:' + id, entry);
        return reply({ server: publicEntry(entry) });
      }
      if (action === 'delete') {
        if (entry.owner !== owner) return reply({ error: 'Forbidden.' }, 403);
        await tx.delete('server:' + id);
        return reply({ ok: true });
      }
      if (action === 'heartbeat') {
        if (suppliedHash !== entry.tokenHash) return reply({ error: 'Invalid token.' }, 401);
        const players = Number(body.players);
        if (!Number.isInteger(players) || players < 0 || players > entry.capacity) return reply({ error: 'Invalid player count.' }, 400);
        entry.players = players;
        entry.updatedAt = Date.now();
        await tx.put('server:' + id, entry);
        return reply({ ok: true });
      }
      return reply({ error: 'Unknown action.' }, 404);
    });
  }
}
