create table public.plants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  water_every_days integer not null default 7 check (water_every_days > 0),
  last_watered_on date,
  created_at timestamptz not null default now()
);

create index plants_owner_idx on public.plants (owner_id, created_at);

alter table public.plants enable row level security;

create policy "people see their plants" on public.plants for select using (auth.uid() = owner_id);
create policy "people add plants" on public.plants for insert with check (auth.uid() = owner_id);
create policy "people change their plants" on public.plants for update using (auth.uid() = owner_id);
