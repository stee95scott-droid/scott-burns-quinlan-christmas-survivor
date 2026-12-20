create table if not exists public.games (
  code text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now(),
  revision bigint not null default 0
);

alter table public.games enable row level security;
revoke all on public.games from anon, authenticated;

comment on table public.games is 'Private game state. Only the server-side Edge Function uses the service-role key.';
