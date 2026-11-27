import { neon } from '@neondatabase/serverless';
import { isAuthorized } from '../lib/auth.js';
import { ensureSchema } from '../lib/ddl.js';
import {
  BadRequest, TABLES, toRow, toJson, upsertSql, pullSql, SETTINGS_UPSERT_SQL, SETTINGS_PULL_SQL,
} from '../lib/schema.js';

const MAX_ROWS_PER_TABLE = 5000;
const EPOCH_SQL = "select data->>'epoch' as epoch, data->>'seed' as seed from settings where id = 1";
const TABLE_NAMES = Object.keys(TABLES);

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) return JSON.parse(req.body);
  return {};
}

function parseSince(since) {
  if (since === null || since === undefined || since === '') return null;
  const d = new Date(since);
  if (Number.isNaN(d.getTime())) throw new BadRequest('since must be an ISO timestamp or null');
  return d.toISOString();
}

// POST /api/sync
// Body: { since: ISO | null, changes: { categories: [], transactions: [], recurring: [], settings: { data, updatedAt } | null } }
// Reply: { cursor: ISO, changes: { ...same shape, rows changed on the server since `since` } }
export async function handleSync(sql, body) {
  const since = parseSince(body.since);
  const changes = body.changes || {};
  const queries = [];
  const plan = [];

  for (const table of TABLE_NAMES) {
    const incoming = Array.isArray(changes[table]) ? changes[table] : [];
    if (incoming.length > MAX_ROWS_PER_TABLE) throw new BadRequest(`${table}: too many rows in one sync`);
    if (incoming.length) {
      const rows = incoming.map((rec) => toRow(table, rec));
      queries.push(sql.query(upsertSql(table), [JSON.stringify(rows)]));
      plan.push(null);
    }
  }

  const s = changes.settings;
  if (s && typeof s === 'object') {
    if (!Number.isSafeInteger(s.updatedAt)) throw new BadRequest('settings.updatedAt must be an integer');
    if (!s.data || typeof s.data !== 'object') throw new BadRequest('settings.data must be an object');
    const json = JSON.stringify(s.data);
    if (json.length > 50000) throw new BadRequest('settings.data is too large');
    queries.push(sql.query(SETTINGS_UPSERT_SQL, [json, s.updatedAt]));
    plan.push(null);
  }

  queries.push(sql.query('select now() as cursor'));
  plan.push('cursor');
  for (const table of TABLE_NAMES) {
    queries.push(sql.query(pullSql(table), [since]));
    plan.push(table);
  }
  queries.push(sql.query(SETTINGS_PULL_SQL, [since]));
  plan.push('settings');

  // Input is fully validated above, so bad requests never touch the database.
  await ensureSchema(sql);
  // After a reset, a device still on the old epoch must not write; it is told to wipe instead.
  const [[current]] = await sql.transaction([sql.query(EPOCH_SQL)]);
  const serverEpoch = current?.epoch || null;
  if (serverEpoch && body.epoch !== serverEpoch) return { reset: true, epoch: serverEpoch, seed: current.seed !== 'false' };
  const results = await sql.transaction(queries);

  const out = { cursor: null, changes: { settings: null } };
  results.forEach((rows, i) => {
    const key = plan[i];
    if (!key) return;
    if (key === 'cursor') out.cursor = new Date(rows[0].cursor).toISOString();
    else if (key === 'settings') {
      out.changes.settings = rows[0] ? { data: rows[0].data, updatedAt: Number(rows[0].updated_at) } : null;
    } else out.changes[key] = rows.map((r) => toJson(key, r));
  });
  return out;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!process.env.DATABASE_URL) return res.status(500).json({ error: 'DATABASE_URL is not set' });
  if (!isAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });

  let body;
  try {
    body = parseBody(req);
  } catch {
    return res.status(400).json({ error: 'invalid_json' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL);
    return res.status(200).json(await handleSync(sql, body));
  } catch (err) {
    if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
    console.error('sync failed', err);
    return res.status(500).json({ error: 'sync_failed' });
  }
}
