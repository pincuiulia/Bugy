import { randomUUID } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { isAuthorized } from '../lib/auth.js';
import { ensureSchema } from '../lib/ddl.js';
import { BadRequest } from '../lib/schema.js';

const MODES = ['empty', 'defaults'];

// Deletes every record and starts a new epoch. Devices still on the old epoch wipe their
// local copy on their next sync, so the reset reaches all of them.
export async function handleReset(sql, body) {
  const mode = body?.mode;
  if (!MODES.includes(mode)) throw new BadRequest(`mode must be one of ${MODES.join(', ')}`);
  const epoch = randomUUID();
  const seed = mode === 'defaults';
  // An empty start has no planned income either (the default would be the sample 6.000 lei).
  const data = seed ? { epoch, seed } : { epoch, seed, incomeCents: 0 };
  await ensureSchema(sql);
  await sql.transaction([
    sql.query('delete from transactions'),
    sql.query('delete from recurring'),
    sql.query('delete from categories'),
    sql.query('delete from settings'),
    sql.query('insert into settings (id, data, updated_at) values (1, $1::jsonb, $2::bigint)', [JSON.stringify(data), Date.now()]),
  ]);
  return { epoch, seed };
}

// POST /api/reset  Body: { mode: 'empty' | 'defaults' }
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!process.env.DATABASE_URL) return res.status(500).json({ error: 'DATABASE_URL is not set' });
  if (!isAuthorized(req)) return res.status(401).json({ error: 'unauthorized' });
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  } catch {
    return res.status(400).json({ error: 'invalid_json' });
  }
  try {
    return res.status(200).json(await handleReset(neon(process.env.DATABASE_URL), body));
  } catch (err) {
    if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
    console.error('reset failed', err);
    return res.status(500).json({ error: 'reset_failed' });
  }
}
