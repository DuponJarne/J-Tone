-- Voer dit 1 keer uit in Supabase -> SQL Editor -> New query -> Run

create table if not exists presets (
  id uuid primary key default gen_random_uuid(),
  artist text not null,
  song text not null,
  amp_model text not null,
  knobs jsonb not null,
  strat_setup jsonb not null,
  effects jsonb not null,
  explanation text not null,
  is_hss boolean not null default false,
  source text not null default 'gemini',
  notes text not null default '',
  saved_at text not null,
  created_at timestamptz not null default now()
);

-- Zorg dat alleen de server (via service_role key) toegang heeft
alter table presets enable row level security;
