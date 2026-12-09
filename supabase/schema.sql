-- R.K. Tiles operations app: database schema
-- Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.

create extension if not exists "pgcrypto";

-- ---------- Masters ----------
create table if not exists tiles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  size text not null default '',
  name text not null default '',
  default_rate numeric not null default 0,      -- per box, used when a counter has no own rate
  low_stock int not null default 0,             -- warn when godown boxes fall below this
  created_at timestamptz not null default now()
);

create table if not exists counters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  area text not null default '',
  is_own_shop boolean not null default false,   -- true = R.K.'s own retail shop
  created_at timestamptz not null default now()
);

create table if not exists counter_rates (
  id uuid primary key default gen_random_uuid(),
  counter_id uuid not null references counters(id) on delete cascade,
  tile_id uuid not null references tiles(id) on delete cascade,
  rate numeric not null,
  unique (counter_id, tile_id)
);

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Parchi (also used for own-shop retail sales) ----------
create table if not exists statements (
  id uuid primary key default gen_random_uuid(),
  counter_id uuid not null references counters(id) on delete cascade,
  to_date date not null,
  total numeric not null default 0,             -- this statement's parchis
  prev_balance numeric not null default 0,      -- balance due before these parchis
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists parchis (
  id uuid primary key default gen_random_uuid(),
  counter_id uuid not null references counters(id),
  parchi_no text not null default '',
  date date not null default current_date,
  status text not null default 'entered' check (status in ('entered','dispatched')),
  checked boolean not null default false,       -- ticked in Day Check
  statement_id uuid references statements(id) on delete set null,
  total numeric not null default 0,
  customer text not null default '',            -- retail sales only
  note text not null default '',
  created_by text not null default '',
  dispatched_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists parchi_items (
  id uuid primary key default gen_random_uuid(),
  parchi_id uuid not null references parchis(id) on delete cascade,
  tile_id uuid references tiles(id),            -- null for items bought from a nearby wholesaler
  item_desc text not null default '',           -- description for supplier items
  supplier_id uuid references suppliers(id),
  cost_rate numeric not null default 0,         -- what we pay the supplier per box
  qty int not null,
  rate numeric not null,
  amount numeric not null
);

-- ---------- Stock (godown boxes = sum of qty) ----------
create table if not exists stock_moves (
  id uuid primary key default gen_random_uuid(),
  tile_id uuid not null references tiles(id) on delete cascade,
  qty int not null,                             -- + into godown, - out of godown
  type text not null check (type in ('factory_in','parchi_out','sample_out','sample_back','adjust')),
  counter_id uuid references counters(id),
  parchi_id uuid references parchis(id) on delete cascade,
  date date not null default current_date,
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Money ----------
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  counter_id uuid not null references counters(id) on delete cascade,
  date date not null default current_date,
  amount numeric not null,
  mode text not null default 'cash',
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists supplier_entries (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references suppliers(id) on delete cascade,
  date date not null default current_date,
  kind text not null check (kind in ('bill','payment')), -- bill = we owe more, payment = we paid
  amount numeric not null,
  parchi_id uuid references parchis(id) on delete cascade,
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- Locations (collection day per location) ----------
create table if not exists areas (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  collection_day smallint check (collection_day between 0 and 6),  -- 0 = Sunday ... 6 = Saturday
  created_at timestamptz not null default now()
);
-- who deals with / collects from this dealer ('' = our own staff)
alter table counters add column if not exists handled_by text not null default '';

create index if not exists parchis_counter_idx on parchis(counter_id);
create index if not exists parchis_date_idx on parchis(date);
create index if not exists items_parchi_idx on parchi_items(parchi_id);
create index if not exists moves_tile_idx on stock_moves(tile_id);

-- ---------- Security: any logged-in user can do everything ----------
-- Table permissions for logged-in users only (people without a login get nothing).
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

do $$
declare t text;
begin
  foreach t in array array['tiles','counters','counter_rates','suppliers','statements','parchis',
                           'parchi_items','stock_moves','payments','supplier_entries','areas']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "staff all" on %I', t);
    execute format('create policy "staff all" on %I for all to authenticated using (true) with check (true)', t);
    begin
      execute format('alter publication supabase_realtime add table %I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
