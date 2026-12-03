-- ============================================================================
-- SUMIOS — FASE 1 CLIENTES / CONTATOS: FONTE ÚNICA DE VERDADE (SSOT)
-- Identidade canônica, anti-duplicidade, soft delete, merge e auditoria.
-- ============================================================================

-- 1. Expandir public.clients mantendo 100% de compatibilidade com registros existentes
alter table public.clients
  drop constraint if exists clients_status_check;

alter table public.clients
  add column if not exists crm_name text not null default '',
  add column if not exists phone_canonical text,
  add column if not exists email_canonical text,
  add column if not exists document_canonical text,
  add column if not exists origin_channel text not null default 'nao_informado',
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists owner_name text not null default '',
  add column if not exists tags jsonb not null default '[]'::jsonb,
  add column if not exists is_archived boolean not null default false,
  add column if not exists is_blocked boolean not null default false,
  add column if not exists last_interaction_at timestamptz,
  add column if not exists merged_into_contact_id uuid references public.clients(id) on delete set null,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

alter table public.clients
  add constraint clients_status_check
  check (status in ('ativo', 'negociacao', 'pausado', 'inativo', 'arquivado', 'bloqueado'));

-- 2. Backfill canônico seguro dos registros já existentes
update public.clients
set
  crm_name = case when coalesce(crm_name, '') = '' then coalesce(nullif(contact_name, ''), name) else crm_name end,
  email_canonical = nullif(lower(trim(email)), ''),
  phone_canonical = nullif(regexp_replace(phone, '\D', '', 'g'), ''),
  document_canonical = nullif(regexp_replace(document, '\D', '', 'g'), '')
where
  phone_canonical is null
  or email_canonical is null
  or document_canonical is null
  or crm_name = '';

-- 3. Índices de deduplicação e busca rápida
create index if not exists idx_clients_org_phone_canonical
  on public.clients(organization_id, phone_canonical)
  where deleted_at is null and phone_canonical is not null;

create index if not exists idx_clients_org_email_canonical
  on public.clients(organization_id, email_canonical)
  where deleted_at is null and email_canonical is not null;

create index if not exists idx_clients_org_doc_canonical
  on public.clients(organization_id, document_canonical)
  where deleted_at is null and document_canonical is not null;

create index if not exists idx_clients_org_owner
  on public.clients(organization_id, owner_id)
  where deleted_at is null;

create index if not exists idx_clients_org_deleted
  on public.clients(organization_id, deleted_at);

create index if not exists idx_clients_fts
  on public.clients
  using gin (
    to_tsvector(
      'portuguese',
      coalesce(name, '') || ' ' ||
      coalesce(crm_name, '') || ' ' ||
      coalesce(contact_name, '') || ' ' ||
      coalesce(email_canonical, '') || ' ' ||
      coalesce(phone_canonical, '') || ' ' ||
      coalesce(document_canonical, '')
    )
  );

-- 4. Log de auditoria para clientes (criação, edição, soft delete, restauração e merge)
create table if not exists public.client_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_client_audit_client
  on public.client_audit_logs(client_id, created_at desc);
