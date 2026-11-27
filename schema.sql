-- The API creates these tables automatically on the first sync (lib/ddl.js).
-- This file is the same schema, for running by hand in the Neon SQL Editor if you prefer.
-- updated_at: client timestamp in ms, used for last-write-wins.
-- synced_at: server time of the last write, used as the pull cursor.

create table if not exists categories (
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
);

create table if not exists transactions (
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
);

create table if not exists recurring (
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
);

create table if not exists settings (
  id         int primary key default 1 check (id = 1),
  data       jsonb not null default '{}'::jsonb,
  updated_at bigint not null default 0,
  synced_at  timestamptz not null default now()
);

create index if not exists categories_synced_at_idx   on categories (synced_at);
create index if not exists transactions_synced_at_idx on transactions (synced_at);
create index if not exists transactions_occurred_idx  on transactions (occurred_on);
create index if not exists recurring_synced_at_idx    on recurring (synced_at);
