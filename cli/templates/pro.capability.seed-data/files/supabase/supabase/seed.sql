-- Local and development seed data, loaded by `supabase start` and
-- `supabase db reset` after the migrations (seed-data capability). Never
-- production data, never real people's details. Every statement is
-- idempotent, so running the file again changes nothing.
--
-- Schema belongs in supabase/migrations/, not here.

-- A demo user for local sign-in: demo@example.com / Local-Demo-Password-1.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-4000-8000-0000000000d1',
  'authenticated',
  'authenticated',
  'demo@example.com',
  extensions.crypt('Local-Demo-Password-1', extensions.gen_salt('bf')),
  now(),
  '{"provider": "email", "providers": ["email"]}',
  '{"name": "Demo user"}',
  now(),
  now(),
  '',
  '',
  '',
  ''
)
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000d1',
  '{"sub": "00000000-0000-4000-8000-0000000000d1", "email": "demo@example.com", "email_verified": true}',
  'email',
  now(),
  now(),
  now()
)
on conflict (provider_id, provider) do nothing;
