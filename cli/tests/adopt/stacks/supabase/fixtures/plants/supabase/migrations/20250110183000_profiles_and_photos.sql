create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default ''
);

alter table public.profiles enable row level security;

create policy "profiles are public" on public.profiles for select using (true);

create function public.create_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));
  return new;
end;
$$;

create trigger create_profile_after_signup after insert on auth.users
  for each row execute function public.create_profile();

create view public.thirsty_plants with (security_invoker = true) as
  select id, name from public.plants where last_watered_on is null or last_watered_on + water_every_days <= current_date;

create table public.weather_reports (
  id bigint generated always as identity primary key,
  town text not null,
  rain_mm numeric not null,
  received_at timestamptz not null default now()
);

alter table public.weather_reports enable row level security;

insert into storage.buckets (id, name, public, file_size_limit) values ('plant-photos', 'plant-photos', false, 5242880);

create policy "people read their photos" on storage.objects for select to authenticated
  using (bucket_id = 'plant-photos' and (storage.foldername(name))[1] = auth.uid()::text);

alter publication supabase_realtime add table public.waterings;
