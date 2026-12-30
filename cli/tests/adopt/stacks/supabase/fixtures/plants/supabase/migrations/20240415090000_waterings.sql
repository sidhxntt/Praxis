create type public.watering_size as enum ('sip', 'full');

create table public.waterings (
  id bigint generated always as identity primary key,
  plant_id uuid not null references public.plants (id) on delete cascade,
  size public.watering_size not null default 'full',
  created_at timestamptz not null default now()
);

alter table public.waterings enable row level security;

create policy "people see their waterings" on public.waterings for select
  using (exists (select 1 from public.plants p where p.id = plant_id and p.owner_id = auth.uid()));

-- Tips are the same for everyone.
create table public.care_tips (
  id bigint generated always as identity primary key,
  tip text not null
);

insert into public.care_tips (tip) values ('Water in the morning.'), ('Check the soil first.');

create function public.water_plant(plant uuid, amount public.watering_size default 'full')
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  unused integer;
begin
  if not exists (select 1 from plants where id = plant and owner_id = auth.uid()) then
    raise exception 'no such plant' using errcode = 'P0002';
  end if;
  insert into waterings (plant_id, size) values (plant, amount);
  if amount = 'full' then
    update plants set last_watered_on = current_date where id = plant;
  end if;
  return current_date;
end;
$$;

revoke execute on function public.water_plant(uuid, public.watering_size) from anon, public;
