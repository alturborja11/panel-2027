-- Cada persona solo puede ver y cambiar sus propias filas.
create table if not exists public.panel (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  html text not null check (length(html) < 5000000),
  updated_at timestamptz not null default now()
);
create table if not exists public.marks (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  data jsonb not null check (pg_column_size(data) < 20000),
  primary key (user_id, day)
);
alter table public.panel enable row level security;
alter table public.marks enable row level security;
create policy "solo lo mio" on public.panel for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "solo lo mio" on public.marks for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.panel, public.marks from anon;
grant select, insert, update, delete on public.panel, public.marks to authenticated;
