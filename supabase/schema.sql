-- SumiOS Multi-User Schema for Supabase (PostgreSQL + RLS)
-- Execute este SQL no SQL Editor do seu projeto Supabase:
-- https://supabase.com/dashboard/project/jjaaovrwecrrnjntwqfg/sql

-- 1. Perfis de usuário (vinculados ao auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  studio_name text not null default '',
  role_title text not null default '',
  location text not null default '',
  avatar_url text,
  monthly_goal numeric default 0,
  onboarding_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Caso a tabela profiles já exista no Supabase, garanta as novas colunas:
alter table public.profiles add column if not exists role_title text not null default '';
alter table public.profiles add column if not exists location text not null default '';

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Trigger para criar perfil automaticamente ao cadastrar usuário
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, onboarding_done)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. Estado completo do Workspace por usuário (Leads, Projetos, Clientes, Financeiro, Calendário, Docs, Contratos, SOPs, Fluxograma, Timer)
create table if not exists public.workspace_kv (
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_key text not null,
  data jsonb not null default 'null'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, storage_key)
);

alter table public.workspace_kv enable row level security;

create policy "Users can manage own workspace_kv"
  on public.workspace_kv for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Conexões de E-mail (Google / Microsoft) por usuário
create table if not exists public.email_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  account_email text not null,
  account_name text,
  access_token text not null,
  refresh_token text,
  expires_at bigint,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, account_email)
);

alter table public.email_connections enable row level security;

create policy "Users can manage own email_connections"
  on public.email_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Instância WhatsApp (Evolution API) por usuário
create table if not exists public.whatsapp_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  instance_name text not null unique,
  status text not null default 'disconnected',
  phone_number text,
  profile_name text,
  meta_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_connections enable row level security;

create policy "Users can manage own whatsapp_connections"
  on public.whatsapp_connections for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
