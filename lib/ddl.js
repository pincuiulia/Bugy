// Table definitions, applied automatically on the first sync (all statements are idempotent).
// schema.sql holds the same statements for running by hand in the Neon SQL Editor.
export const DDL = [
  `create table if not exists categories (
    id           text primary key,
    name         text not null,
    icon         text not null default '',
    color        text not null default '#ffb3c7',
    kind         text not null default 'expense' check (kind in ('expense', 'income', 'saving')),
    budget_cents bigint not null default 0,
    is_fixed     boolean not null default false,
    sort_order   int not null default 0,
    archived     boolean not null default false,
    deleted      boolean not null default false,
    updated_at   bigint not null,
    synced_at    timestamptz not null default now()
  )`,
  `create table if not exists transactions (
    id           text primary key,
    kind         text not null check (kind in ('expense', 'income', 'saving')),
    amount_cents bigint not null check (amount_cents >= 0),
    category_id  text,
    occurred_on  date not null,
    note         text not null default '',
    recurring_id text,
    planned      boolean not null default false,
    for_next     boolean not null default false,
    from_plan    boolean not null default false,
    deleted      boolean not null default false,
    updated_at   bigint not null,
    synced_at    timestamptz not null default now()
  )`,
  `create table if not exists recurring (
    id           text primary key,
    name         text not null,
    amount_cents bigint not null default 0 check (amount_cents >= 0),
    category_id  text,
    day_of_month int check (day_of_month between 1 and 31),
    active       boolean not null default true,
    for_next     boolean not null default false,
    overrides    jsonb not null default '{}'::jsonb,
    deleted      boolean not null default false,
    updated_at   bigint not null,
    synced_at    timestamptz not null default now()
  )`,
  `create table if not exists settings (
    id         int primary key default 1 check (id = 1),
    data       jsonb not null default '{}'::jsonb,
    updated_at bigint not null default 0,
    synced_at  timestamptz not null default now()
  )`,
  // Added after the first release: planned (not yet paid) transactions.
  'alter table transactions add column if not exists planned boolean not null default false',
  // Added with the account balance: income for next month, items checked off from the plan,
  // and per-month changes to fixed payments.
  'alter table transactions add column if not exists for_next boolean not null default false',
  'alter table transactions add column if not exists from_plan boolean not null default false',
  'alter table recurring add column if not exists for_next boolean not null default false',
  "alter table recurring add column if not exists overrides jsonb not null default '{}'::jsonb",
  'create index if not exists categories_synced_at_idx on categories (synced_at)',
  'create index if not exists transactions_synced_at_idx on transactions (synced_at)',
  'create index if not exists transactions_occurred_idx on transactions (occurred_on)',
  'create index if not exists recurring_synced_at_idx on recurring (synced_at)',
];

let ready = null;

// Runs the DDL once per server instance; a failure is retried on the next request.
export function ensureSchema(sql) {
  if (!ready) {
    ready = sql.transaction(DDL.map((stmt) => sql.query(stmt))).catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}
