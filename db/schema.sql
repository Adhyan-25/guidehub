-- GuideHub schema (Milestone 4: chunks are searched with full-text search over code-aware terms). Applied automatically by the Postgres store on first use,
-- or run by hand: psql "$DATABASE_URL" -f db/schema.sql

create table if not exists repositories (
  id serial primary key,
  slug text not null unique,
  owner text not null,
  name text not null,
  default_branch text not null,
  analyzed_commit_sha text not null,
  description text not null default '',
  analysis_status text not null default 'ready',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists files (
  id serial primary key,
  repository_id integer not null references repositories(id) on delete cascade,
  path text not null,
  language text not null,
  content_hash text not null,
  size integer not null,
  content text not null,
  indexed_at timestamptz not null default now(),
  unique (repository_id, path)
);

-- Databases made before Milestone 4 have chunks without code-aware terms: drop them
-- (re-import those repos with "Refresh" to rebuild the search index).
do $$ begin
  if exists (select 1 from information_schema.tables where table_name = 'chunks')
     and not exists (select 1 from information_schema.columns where table_name = 'chunks' and column_name = 'terms') then
    drop table chunks;
  end if;
end $$;

create table if not exists chunks (
  id serial primary key,
  file_id integer not null references files(id) on delete cascade,
  start_line integer not null,
  end_line integer not null,
  content text not null,
  -- Code-aware tokens (camelCase/snake_case split, light stemming) written by lib/search.ts tokenize(),
  -- so Postgres matches the same terms the app ranks with.
  terms text not null default '',
  tokens integer not null default 0,
  tsv tsvector generated always as (to_tsvector('simple', terms)) stored
);
create index if not exists chunks_tsv_idx on chunks using gin (tsv);
create index if not exists chunks_file_idx on chunks (file_id);

create table if not exists guides (
  id serial primary key,
  repository_id integer not null references repositories(id) on delete cascade,
  commit_sha text not null,
  guide jsonb not null,
  created_at timestamptz not null default now(),
  unique (repository_id, commit_sha)
);

create table if not exists index_jobs (
  id text primary key,
  owner text not null,
  name text not null,
  repository_slug text,
  status text not null,
  stage text not null,
  progress real not null default 0,
  message text not null default '',
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- "Add your repo" directory (one row per repository slug).
create table if not exists listings (
  slug text primary key,
  data jsonb not null,
  added_at timestamptz not null default now()
);

-- Small JSON documents: sessions, per-user guide lists, contributor profiles.
create table if not exists kv (
  ns text not null,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (ns, key)
);
