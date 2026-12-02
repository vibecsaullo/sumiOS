-- ============================================================================
-- SUMIOS — FICHA DO LEAD STEP-BY-STEP + ENTIDADES RELACIONAIS (B2B / CRM)
-- Separação relacional: Empresas (crm_companies), Contatos/Leads (leads),
-- Negócios (crm_deals), Atividades (crm_activities), Timeline e Campos Custom.
-- ============================================================================

-- 1. EMPRESAS (Entidade B2B vinculada aos contatos/leads)
create table if not exists public.crm_companies (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  legal_name text not null default '',
  trade_name text not null default '',
  domain text not null default '',
  cnpj text not null default '',
  segment text not null default '',
  size text not null default '',
  city text not null default '',
  state text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id)
);

create index if not exists idx_crm_companies_org_cnpj on public.crm_companies(organization_id, cnpj);

-- 2. EXPANSÃO RELACIONAL DA TABELA LEADS (Contato + Origem + Qualificação + LGPD)
alter table public.leads
  add column if not exists company_id uuid,
  add column if not exists email text not null default '',
  add column if not exists phone_ddi text not null default '+55',
  add column if not exists role_title text not null default '',
  add column if not exists linkedin_url text not null default '',
  add column if not exists attribution_channel text not null default '',
  add column if not exists utm_source text not null default '',
  add column if not exists utm_medium text not null default '',
  add column if not exists utm_campaign text not null default '',
  add column if not exists entry_form text not null default '',
  add column if not exists timezone text not null default 'America/Sao_Paulo',
  add column if not exists owner_name text not null default '',
  add column if not exists lead_status text not null default 'novo' check (lead_status in ('novo', 'em_contato', 'qualificado', 'descartado')),
  add column if not exists temperature text not null default 'morno' check (temperature in ('frio', 'morno', 'quente')),
  add column if not exists lead_score integer not null default 50,
  add column if not exists diagnostic_pain text not null default '',
  add column if not exists diagnostic_budget text not null default '',
  add column if not exists diagnostic_deadline text not null default '',
  add column if not exists discard_reason text not null default '',
  add column if not exists opt_in boolean not null default false,
  add column if not exists legal_basis text not null default '',
  add column if not exists consent_at timestamptz,
  add column if not exists do_not_disturb boolean not null default false,
  add column if not exists tags jsonb not null default '[]'::jsonb,
  add column if not exists custom_fields jsonb not null default '{}'::jsonb;

-- 3. DEFINIÇÕES DE CAMPOS PERSONALIZADOS POR ORGANIZAÇÃO
create table if not exists public.crm_custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  label text not null,
  field_type text not null check (field_type in ('text', 'number', 'currency', 'date', 'single_select', 'multi_select')),
  options jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (organization_id, external_id)
);

-- 4. PRÓXIMAS ATIVIDADES DO LEAD
create table if not exists public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  activity_type text not null check (activity_type in ('call', 'whatsapp', 'email', 'meeting')),
  title text not null default '',
  due_date date not null,
  due_time text not null default '09:00',
  status text not null default 'pending' check (status in ('pending', 'completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (lead_id, organization_id)
    references public.leads(id, organization_id) on delete cascade
);

create index if not exists idx_crm_activities_lead on public.crm_activities(organization_id, lead_id, status);

-- 5. HISTÓRICO (TIMELINE CRONOLÓGICA E FILTRÁVEL)
create table if not exists public.crm_timeline_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  event_type text not null check (event_type in ('note', 'email', 'message', 'call', 'status_change', 'owner_change', 'system')),
  author_name text not null default 'Sistema',
  content text not null,
  mentions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (lead_id, organization_id)
    references public.leads(id, organization_id) on delete cascade
);

create index if not exists idx_crm_timeline_lead on public.crm_timeline_events(organization_id, lead_id, created_at desc);

-- 6. NEGÓCIOS / OPORTUNIDADES VINCULADAS AO LEAD & EMPRESA
create table if not exists public.crm_deals (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid not null,
  company_id uuid,
  title text not null,
  amount numeric not null default 0,
  funnel_name text not null default 'Funil Principal',
  stage_name text not null default 'Qualificação',
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  expected_close_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, organization_id)
    references public.leads(id, organization_id) on delete cascade
);

create index if not exists idx_crm_deals_lead on public.crm_deals(organization_id, lead_id, status);
