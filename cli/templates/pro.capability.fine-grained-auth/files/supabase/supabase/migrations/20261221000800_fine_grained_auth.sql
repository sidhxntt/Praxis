-- Migration: 20261221000800_fine_grained_auth
--
-- What: private.user_roles (who has which role), a custom access token hook that
--   puts the caller's roles into every token as the app_roles claim,
--   public.has_role(role) for policies and functions, and an example guarded
--   function, public.admin_status(), that only an admin may call.
--
-- Why: the fine-grained-auth capability as RLS policies plus role claims (spec
--   6.4). A policy reads the claim once per query: `using (public.has_role('admin'))`.
--   Roles are granted by operators: `insert into private.user_roles values (<user id>, 'admin');`,
--   and apply from the user's next token (sign in again, or refresh).
--
-- Reversible: yes: a new migration that disables the hook in config.toml, drops
--   the functions and private.user_roles.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create table private.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null constraint user_roles_role_format check (role ~ '^[a-z][a-z0-9_]{0,31}$'),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

comment on table private.user_roles is 'Roles per user; the access token hook copies them into the app_roles claim. Operators only.';

alter table private.user_roles enable row level security;
revoke all on table private.user_roles from public, anon, authenticated, service_role;

-- Supabase Auth calls this when it issues a token (config.toml [auth.hook.custom_access_token]).
-- security definer: it reads private.user_roles, which supabase_auth_admin cannot.
create function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_roles jsonb;
begin
  select coalesce(jsonb_agg(r.role order by r.role), '[]'::jsonb) into v_roles
  from private.user_roles r
  where r.user_id = (event ->> 'user_id')::uuid;
  return jsonb_set(event, '{claims,app_roles}', v_roles, true);
end;
$$;

revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- Whether the caller's token carries the role: for policies and functions.
create function public.has_role(p_role text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(((select auth.jwt()) -> 'app_roles') ? p_role, false);
$$;

revoke all on function public.has_role(text) from public, anon;
grant execute on function public.has_role(text) to authenticated, service_role;

-- An example of a guarded capability: replace it with your own admin functions,
-- or use public.has_role in a policy.
create function public.admin_status()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'the admin role is required' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'authorized');
end;
$$;

revoke all on function public.admin_status() from public, anon, service_role;
grant execute on function public.admin_status() to authenticated;
