begin;
create extension if not exists pgtap with schema extensions;
select plan(2);
select has_table('public', 'plants', 'there are plants');
select ok(not has_function_privilege('anon', 'public.water_plant(uuid, public.watering_size)', 'execute'), 'anon waters nothing');
select * from finish();
rollback;
