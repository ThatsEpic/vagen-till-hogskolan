-- =====================================================================
-- Vägen till högskolan – databas för inloggade användare
-- Kör hela filen i Supabase: SQL Editor → New query → klistra in → Run.
-- En rad per användare. Row Level Security gör att varje användare bara
-- kan läsa och ändra sin egen rad.
-- =====================================================================

create table if not exists public.user_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_data enable row level security;

drop policy if exists "Egen rad: läsa"   on public.user_data;
drop policy if exists "Egen rad: skapa"  on public.user_data;
drop policy if exists "Egen rad: ändra"  on public.user_data;
drop policy if exists "Egen rad: ta bort" on public.user_data;

create policy "Egen rad: läsa"   on public.user_data for select to authenticated using (auth.uid() = user_id);
create policy "Egen rad: skapa"  on public.user_data for insert to authenticated with check (auth.uid() = user_id);
create policy "Egen rad: ändra"  on public.user_data for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Egen rad: ta bort" on public.user_data for delete to authenticated using (auth.uid() = user_id);

-- Begränsa storleken per användare (skydd mot missbruk): max ~200 kB.
alter table public.user_data drop constraint if exists user_data_size;
alter table public.user_data add constraint user_data_size check (pg_column_size(data) < 200000);
