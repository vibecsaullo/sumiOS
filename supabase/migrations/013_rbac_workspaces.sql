-- ============================================================================
-- SUMIOS — RBAC (owner, admin, sales, ops), STATUS DE MEMBRO E WORKSPACES
-- Migration aditiva e não destrutiva: preserva todos os dados existentes.
-- ============================================================================

-- 1. Suporte a soft-delete em organizations
alter table public.organizations
  add column if not exists deleted_at timestamptz;

-- 2. Novos campos em organization_members
alter table public.organization_members
  add column if not exists status text not null default 'active';

alter table public.organization_members
  add column if not exists permissions jsonb not null default '{}'::jsonb;

alter table public.organization_members
  add column if not exists joined_at timestamptz not null default now();

-- Garantir check de status
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organization_members_status_check'
  ) then
    alter table public.organization_members
      add constraint organization_members_status_check
      check (status in ('active', 'suspended'));
  end if;
end $$;

-- 3. Migrar papéis legados (member -> sales, viewer -> ops) e atualizar constraint de role
alter table public.organization_members
  drop constraint if exists organization_members_role_check;

update public.organization_members
set role = case
  when role = 'member' then 'sales'
  when role = 'viewer' then 'ops'
  else role
end
where role in ('member', 'viewer');

alter table public.organization_members
  add constraint organization_members_role_check
  check (role in ('owner', 'admin', 'sales', 'ops'));

-- 4. Atualizar papéis em organization_invites
alter table public.organization_invites
  drop constraint if exists organization_invites_role_check;

update public.organization_invites
set role = case
  when role = 'member' then 'sales'
  when role = 'viewer' then 'ops'
  else role
end
where role in ('member', 'viewer');

alter table public.organization_invites
  add constraint organization_invites_role_check
  check (role in ('admin', 'sales', 'ops'));

-- 5. Atualizar funções auxiliares de RLS para exigir membro ativo (status = 'active')
create or replace function public.user_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid()
    and status = 'active';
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
      and status = 'active'
      and role = any(allowed_roles)
  );
$$;
