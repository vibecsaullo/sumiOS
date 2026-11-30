-- ============================================================================
-- SUMIOS FASE 1 — FUNDAÇÃO MULTI-TENANT (ORGANIZATIONS, MEMBERS, INVITES, RLS)
-- Aditiva e não destrutiva: preserva integralmente profiles, workspace_kv,
-- email_connections e whatsapp_connections existentes.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Organizações (Tenants)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  logo_url text,
  monthly_goal numeric not null default 0,
  plan text not null default 'solo',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Membros por organização e papéis
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index if not exists idx_org_members_user_id on public.organization_members(user_id);
create index if not exists idx_org_members_org_id on public.organization_members(organization_id);

-- 3. Convites para múltiplos usuários na organização
create table if not exists public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'member', 'viewer')),
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid references auth.users(id) on delete set null,
  accepted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_org_invites_org on public.organization_invites(organization_id, status);
create index if not exists idx_org_invites_email on public.organization_invites(lower(email), status);

-- 4. Vincular organização padrão ao perfil do usuário (aditivo)
alter table public.profiles
  add column if not exists default_organization_id uuid references public.organizations(id) on delete set null;

-- 5. Tabela de controle e auditoria de migrações + snapshot para rollback real
create table if not exists public.migration_runs (
  id uuid primary key default gen_random_uuid(),
  migration_name text not null,
  status text not null check (status in ('running', 'completed', 'failed', 'rolled_back')),
  backup_snapshot jsonb not null default '{}'::jsonb,
  reconciliation_report jsonb not null default '{}'::jsonb,
  executed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  rolled_back_at timestamptz
);

alter table public.migration_runs enable row level security;
-- Apenas service_role acessa migration_runs diretamente (sem policy pública)

-- ============================================================================
-- FUNÇÕES AUXILIARES DE AUTORIZAÇÃO (ANTI-RECURSÃO E ANTI-ESCALONAMENTO)
-- ============================================================================

create or replace function public.user_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid();
$$;

create or replace function public.has_org_role(target_org_id uuid, allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members
    where organization_id = target_org_id
      and user_id = auth.uid()
      and role = any(allowed_roles)
  );
$$;

revoke all on function public.user_org_ids() from public;
grant execute on function public.user_org_ids() to authenticated;

revoke all on function public.has_org_role(uuid, text[]) from public;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;

-- ============================================================================
-- RLS PARA ORGANIZATIONS, MEMBERS E INVITES
-- ============================================================================

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invites enable row level security;

drop policy if exists "orgs_select_member" on public.organizations;
create policy "orgs_select_member"
  on public.organizations for select
  using (id in (select public.user_org_ids()));

drop policy if exists "orgs_insert_authenticated" on public.organizations;
create policy "orgs_insert_authenticated"
  on public.organizations for insert
  with check (auth.uid() is not null and created_by = auth.uid());

drop policy if exists "orgs_update_admin" on public.organizations;
create policy "orgs_update_admin"
  on public.organizations for update
  using (public.has_org_role(id, array['owner', 'admin']))
  with check (public.has_org_role(id, array['owner', 'admin']));

drop policy if exists "orgs_delete_owner" on public.organizations;
create policy "orgs_delete_owner"
  on public.organizations for delete
  using (public.has_org_role(id, array['owner']));

drop policy if exists "org_members_select_same_org" on public.organization_members;
create policy "org_members_select_same_org"
  on public.organization_members for select
  using (organization_id in (select public.user_org_ids()));

drop policy if exists "org_members_insert_admin" on public.organization_members;
create policy "org_members_insert_admin"
  on public.organization_members for insert
  with check (
    public.has_org_role(organization_id, array['owner', 'admin'])
    and (
      role <> 'owner'
      or public.has_org_role(organization_id, array['owner'])
    )
  );

drop policy if exists "org_members_update_admin" on public.organization_members;
create policy "org_members_update_admin"
  on public.organization_members for update
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (
    public.has_org_role(organization_id, array['owner', 'admin'])
    and (
      role <> 'owner'
      or public.has_org_role(organization_id, array['owner'])
    )
  );

drop policy if exists "org_members_delete_admin" on public.organization_members;
create policy "org_members_delete_admin"
  on public.organization_members for delete
  using (
    public.has_org_role(organization_id, array['owner', 'admin'])
    and user_id <> auth.uid()
    and (
      role <> 'owner'
      or public.has_org_role(organization_id, array['owner'])
    )
  );

drop policy if exists "org_invites_manage_admin" on public.organization_invites;
create policy "org_invites_manage_admin"
  on public.organization_invites for all
  using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

-- ============================================================================
-- TRIGGER AUTOMÁTICO DE ORGANIZAÇÃO PADRÃO PARA NOVOS USUÁRIOS
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_org_id uuid;
  v_slug text;
  v_name text;
begin
  insert into public.profiles (id, email, full_name, onboarding_done)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    false
  )
  on conflict (id) do nothing;

  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'studio_name'), ''), 'Estúdio Principal');
  v_slug := 'org-' || replace(new.id::text, '-', '');

  insert into public.organizations (name, slug, created_by)
  values (v_name, v_slug, new.id)
  on conflict (slug) do update set name = excluded.name
  returning id into v_org_id;

  insert into public.organization_members (organization_id, user_id, role, invited_by)
  values (v_org_id, new.id, 'owner', new.id)
  on conflict (organization_id, user_id) do nothing;

  update public.profiles
  set default_organization_id = coalesce(default_organization_id, v_org_id)
  where id = new.id;

  return new;
end;
$$ language plpgsql security definer set search_path = public;
