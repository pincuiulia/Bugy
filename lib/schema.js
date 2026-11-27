// Shared table specs for the sync API.
// Each column: [jsonKey, columnName, type]. A trailing "?" on the type means nullable.
// Column names come only from this whitelist, so building SQL from them is safe.

export const KINDS = ['expense', 'income', 'saving'];

// Thrown for invalid client input; the API answers these with HTTP 400.
export class BadRequest extends Error {}

export const TABLES = {
  categories: [
    ['id', 'id', 'text'],
    ['name', 'name', 'text'],
    ['icon', 'icon', 'text'],
    ['color', 'color', 'text'],
    ['kind', 'kind', 'kind'],
    ['budgetCents', 'budget_cents', 'bigint'],
    ['isFixed', 'is_fixed', 'bool'],
    ['sortOrder', 'sort_order', 'int'],
    ['archived', 'archived', 'bool'],
    ['deleted', 'deleted', 'bool'],
    ['updatedAt', 'updated_at', 'bigint'],
  ],
  transactions: [
    ['id', 'id', 'text'],
    ['kind', 'kind', 'kind'],
    ['amountCents', 'amount_cents', 'bigint'],
    ['categoryId', 'category_id', 'text?'],
    ['date', 'occurred_on', 'date'],
    ['note', 'note', 'text'],
    ['recurringId', 'recurring_id', 'text?'],
    ['planned', 'planned', 'bool'],
    ['forNext', 'for_next', 'bool'],
    ['fromPlan', 'from_plan', 'bool'],
    ['deleted', 'deleted', 'bool'],
    ['updatedAt', 'updated_at', 'bigint'],
  ],
  recurring: [
    ['id', 'id', 'text'],
    ['name', 'name', 'text'],
    ['amountCents', 'amount_cents', 'bigint'],
    ['categoryId', 'category_id', 'text?'],
    ['day', 'day_of_month', 'int?'],
    ['active', 'active', 'bool'],
    ['forNext', 'for_next', 'bool'],
    ['overrides', 'overrides', 'json'],
    ['deleted', 'deleted', 'bool'],
    ['updatedAt', 'updated_at', 'bigint'],
  ],
};

const PG_TYPES = { text: 'text', kind: 'text', bigint: 'bigint', int: 'int', bool: 'boolean', date: 'date', json: 'jsonb' };
const MAX_TEXT = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MAX_JSON = 20000;
const OVERRIDE_KEYS = new Set(['amountCents', 'date', 'skip']);

// Per-month overrides of a fixed payment: { 'YYYY-MM-DD' (period start): { amountCents?, date?, skip? } }.
function validateOverrides(table, v) {
  if (typeof v !== 'object' || Array.isArray(v)) throw new BadRequest(`${table}.overrides must be an object`);
  if (JSON.stringify(v).length > MAX_JSON) throw new BadRequest(`${table}.overrides is too large`);
  for (const [k, ov] of Object.entries(v)) {
    if (!DATE_RE.test(k) || !ov || typeof ov !== 'object' || Array.isArray(ov)) throw new BadRequest(`${table}.overrides is invalid`);
    for (const [f, x] of Object.entries(ov)) {
      const ok = OVERRIDE_KEYS.has(f) && (f === 'amountCents' ? Number.isSafeInteger(x) && x >= 0 : f === 'date' ? typeof x === 'string' && DATE_RE.test(x) : typeof x === 'boolean');
      if (!ok) throw new BadRequest(`${table}.overrides.${f} is invalid`);
    }
  }
  return v;
}

function baseType(type) {
  return type.replace('?', '');
}

// Validates and converts one client record into a row keyed by column name.
// Throws an Error with a readable message when the record is invalid.
export function toRow(table, rec) {
  if (!rec || typeof rec !== 'object') throw new BadRequest(`${table}: record must be an object`);
  const row = {};
  for (const [key, col, type] of TABLES[table]) {
    const nullable = type.endsWith('?');
    const t = baseType(type);
    let v = rec[key];
    if (v === undefined || v === null || v === '') {
      if (t === 'json') { row[col] = {}; continue; }
      if (nullable) { row[col] = null; continue; }
      if (t === 'bool') { row[col] = false; continue; }
      if (t === 'text' && key !== 'id') { row[col] = ''; continue; }
      if ((t === 'int' || t === 'bigint') && key !== 'updatedAt') { row[col] = 0; continue; }
      throw new BadRequest(`${table}.${key} is required`);
    }
    switch (t) {
      case 'text':
        if (typeof v !== 'string') throw new BadRequest(`${table}.${key} must be a string`);
        if (key === 'id' && (v.length > 64 || !/^[\w-]+$/.test(v))) throw new BadRequest(`${table}.id is invalid`);
        row[col] = v.slice(0, MAX_TEXT);
        break;
      case 'kind':
        if (!KINDS.includes(v)) throw new BadRequest(`${table}.${key} must be one of ${KINDS.join(', ')}`);
        row[col] = v;
        break;
      case 'int':
      case 'bigint':
        if (!Number.isSafeInteger(v)) throw new BadRequest(`${table}.${key} must be an integer`);
        if (t === 'int' && Math.abs(v) > 2147483647) throw new BadRequest(`${table}.${key} is out of range`);
        row[col] = v;
        break;
      case 'bool':
        row[col] = Boolean(v);
        break;
      case 'date':
        if (typeof v !== 'string' || !DATE_RE.test(v)) throw new BadRequest(`${table}.${key} must be YYYY-MM-DD`);
        row[col] = v;
        break;
      case 'json':
        row[col] = validateOverrides(table, v);
        break;
      default:
        throw new TypeError(`Unknown type ${type}`);
    }
  }
  if (table === 'recurring' && row.day_of_month !== null && (row.day_of_month < 1 || row.day_of_month > 31)) {
    throw new BadRequest('recurring.day must be between 1 and 31');
  }
  if ((table === 'transactions' || table === 'recurring') && row.amount_cents < 0) {
    throw new BadRequest(`${table}.amountCents must not be negative`);
  }
  return row;
}

// Converts a database row back into the client's JSON shape.
export function toJson(table, row) {
  const out = {};
  for (const [key, col, type] of TABLES[table]) {
    const t = baseType(type);
    const v = row[col];
    if (t === 'json') out[key] = typeof v === 'string' ? JSON.parse(v) : v || {};
    else if (v === null || v === undefined) out[key] = null;
    else if (t === 'int' || t === 'bigint') out[key] = Number(v);
    else if (t === 'bool') out[key] = Boolean(v);
    else out[key] = String(v);
  }
  return out;
}

// INSERT ... SELECT FROM jsonb_to_recordset($1) with last-write-wins on updated_at.
export function upsertSql(table) {
  const cols = TABLES[table].map(([, col]) => col);
  const recordDef = TABLES[table].map(([, col, type]) => `${col} ${PG_TYPES[baseType(type)]}`).join(', ');
  const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(', ');
  return `insert into ${table} (${cols.join(', ')})
select ${cols.join(', ')} from jsonb_to_recordset($1::jsonb) as x(${recordDef})
on conflict (id) do update set ${updates}, synced_at = now()
where ${table}.updated_at < excluded.updated_at`;
}

// Rows changed on the server since the client's cursor. A small overlap window
// covers concurrent writes; re-applying a row on the client is harmless.
export function pullSql(table) {
  const select = TABLES[table]
    .map(([, col, type]) => (baseType(type) === 'date' ? `${col}::text as ${col}` : col))
    .join(', ');
  return `select ${select} from ${table}
where $1::timestamptz is null or synced_at > $1::timestamptz - interval '10 seconds'`;
}

export const SETTINGS_UPSERT_SQL = `insert into settings (id, data, updated_at) values (1, $1::jsonb, $2::bigint)
on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at, synced_at = now()
where settings.updated_at < excluded.updated_at`;

export const SETTINGS_PULL_SQL = `select data, updated_at from settings
where id = 1 and ($1::timestamptz is null or synced_at > $1::timestamptz - interval '10 seconds')`;
