-- ============================================================================
-- SUMIOS — FASE 1: BLINDAGEM DE DADOS, SOFT DELETE, HISTÓRICO E SNAPSHOTS
-- ============================================================================

-- ─── 0. GARANTIR TABELAS BASE DE CRM CASO 005 NÃO TENHA SIDO EXECUTADA ───────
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

-- ─── 1. SOFT DELETE (deleted_at) EM ENTIDADES DO CRM ──────────────────────────
alter table public.leads
  add column if not exists deleted_at timestamptz,
  add column if not exists attribution_channel text not null default '',
  add column if not exists utm_source text not null default '',
  add column if not exists owner_name text not null default '',
  add column if not exists lead_status text not null default 'novo';

alter table public.clients
  add column if not exists deleted_at timestamptz;

alter table public.crm_activities
  add column if not exists deleted_at timestamptz;

alter table public.crm_companies
  add column if not exists deleted_at timestamptz;

alter table public.lead_columns
  add column if not exists deleted_at timestamptz,
  add column if not exists stage_probability numeric(5,2) not null default 0.35;

-- ─── 2. DATAS DE CORTE ESTRITAS E NORMALIZAÇÃO EM LEADS ───────────────────────
alter table public.leads
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists won_at timestamptz,
  add column if not exists lost_at timestamptz,
  add column if not exists qualified_at timestamptz,
  add column if not exists discarded_at timestamptz,
  add column if not exists first_contact_at timestamptz,
  add column if not exists loss_reason text not null default '',
  add column if not exists origin_channel_norm text not null default 'nao_informado',
  add column if not exists amount_cents bigint;

create index if not exists idx_leads_org_created_active
  on public.leads(organization_id, created_at)
  where deleted_at is null;

create index if not exists idx_leads_org_owner_id
  on public.leads(organization_id, owner_id)
  where deleted_at is null;

create index if not exists idx_leads_org_won_at
  on public.leads(organization_id, won_at)
  where deleted_at is null and won_at is not null;

create index if not exists idx_leads_org_lost_at
  on public.leads(organization_id, lost_at)
  where deleted_at is null and lost_at is not null;

-- ─── 3. TABELA DE NEGÓCIOS (crm_deals) EM CENTAVOS ────────────────────────────
create table if not exists public.crm_deals (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid,
  company_id uuid,
  owner_id uuid references auth.users(id) on delete set null,
  title text not null,
  amount_cents bigint not null default 0,
  funnel_name text not null default 'Funil Principal',
  stage_name text not null default 'Chegou',
  stage_probability numeric(5,2) not null default 0.35,
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  loss_reason text not null default '',
  expected_close_date date,
  won_at timestamptz,
  lost_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id),
  foreign key (lead_id, organization_id)
    references public.leads(id, organization_id) on delete set null,
  foreign key (company_id, organization_id)
    references public.crm_companies(id, organization_id) on delete set null
);

create index if not exists idx_crm_deals_org_status_active
  on public.crm_deals(organization_id, status)
  where deleted_at is null;

create index if not exists idx_crm_deals_org_won_at
  on public.crm_deals(organization_id, won_at)
  where deleted_at is null and won_at is not null;

create index if not exists idx_crm_deals_org_lost_at
  on public.crm_deals(organization_id, lost_at)
  where deleted_at is null and lost_at is not null;

-- ─── 4. METAS MENSAIS VERSIONADAS (monthly_goals) ─────────────────────────────
create table if not exists public.monthly_goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  year_month text not null check (year_month ~ '^\d{4}-\d{2}$'),
  owner_id uuid references auth.users(id) on delete set null,
  pipeline_id text not null default '',
  target_amount_cents bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_monthly_goals_scope
  on public.monthly_goals(
    organization_id,
    year_month,
    coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid),
    pipeline_id
  );

-- ─── 5. HISTÓRICO IMUTÁVEL DE ETAPAS (deal_stage_history) ─────────────────────
create table if not exists public.deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entity_type text not null default 'lead' check (entity_type in ('lead', 'deal')),
  entity_id uuid not null,
  from_stage text not null default '',
  to_stage text not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  value_snapshot_cents bigint not null default 0
);

create index if not exists idx_deal_stage_history_org_entity
  on public.deal_stage_history(organization_id, entity_id, changed_at);

create index if not exists idx_deal_stage_history_org_changed_at
  on public.deal_stage_history(organization_id, changed_at);

-- ─── 6. SNAPSHOTS MENSAIS CONGELADOS (monthly_report_snapshots) ───────────────
create table if not exists public.monthly_report_snapshots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  year_month text not null check (year_month ~ '^\d{4}-\d{2}$'),
  filters_hash text not null default 'global',
  status text not null default 'closed' check (status in ('closed')),
  metrics_payload jsonb not null,
  generated_at timestamptz not null default now(),
  recalculated_by uuid references auth.users(id) on delete set null,
  recalculated_at timestamptz,
  schema_version integer not null default 1,
  unique (organization_id, year_month, filters_hash)
);

create index if not exists idx_monthly_report_snapshots_lookup
  on public.monthly_report_snapshots(organization_id, year_month, filters_hash);

-- ─── 7. RLS MULTI-TENANT PARA AS NOVAS TABELAS ────────────────────────────────
alter table public.crm_deals enable row level security;
alter table public.monthly_goals enable row level security;
alter table public.deal_stage_history enable row level security;
alter table public.monthly_report_snapshots enable row level security;

drop policy if exists "crm_deals_org_policy" on public.crm_deals;
create policy "crm_deals_org_policy" on public.crm_deals
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = crm_deals.organization_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "monthly_goals_org_policy" on public.monthly_goals;
create policy "monthly_goals_org_policy" on public.monthly_goals
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = monthly_goals.organization_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "deal_stage_history_org_policy" on public.deal_stage_history;
create policy "deal_stage_history_org_policy" on public.deal_stage_history
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = deal_stage_history.organization_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "monthly_report_snapshots_org_policy" on public.monthly_report_snapshots;
create policy "monthly_report_snapshots_org_policy" on public.monthly_report_snapshots
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = monthly_report_snapshots.organization_id
        and m.user_id = auth.uid()
    )
  );

-- ─── 8. SANEAMENTO DE DADOS LEGADOS (VENDEDORES E CANAIS) ──────────────────────
-- 8.1 Backfill amount_cents a partir de value (em reais)
update public.leads
set amount_cents = round(coalesce(value, 0) * 100)::bigint
where amount_cents is null;

-- 8.2 Normalizar canal de origem em lowercase canônico
update public.leads
set origin_channel_norm = case
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) in ('whatsapp', 'wpp', 'zap') then 'whatsapp'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) in ('instagram', 'ig', 'insta') then 'instagram'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) ~ 'indic' then 'indicacao'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) ~ 'trafego|pago|ads|meta|google' then 'trafego_pago'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) ~ 'organ' then 'organico'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) ~ 'outbound|prospec' then 'outbound'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) ~ 'site|web|landing' then 'site'
  when lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), nullif(source, ''), ''))) = '' then 'nao_informado'
  else regexp_replace(lower(trim(coalesce(nullif(utm_source, ''), nullif(attribution_channel, ''), source))), '[^a-z0-9]+', '_', 'g')
end
where origin_channel_norm = 'nao_informado' or origin_channel_norm is null;

-- 8.3 Vincular owner_id canônico a partir de assigned_to ou profiles.full_name (case-insensitive)
update public.leads l
set owner_id = coalesce(
  l.assigned_to,
  (
    select p.id
    from public.profiles p
    join public.organization_members m on m.user_id = p.id and m.organization_id = l.organization_id
    where lower(trim(p.full_name)) = lower(trim(l.owner_name))
    limit 1
  )
)
where l.owner_id is null
  and (l.assigned_to is not null or trim(coalesce(l.owner_name, '')) <> '');

-- 8.4 Backfill de datas de corte em leads legados quando ausentes
update public.leads
set qualified_at = coalesce(qualified_at, updated_at)
where lead_status = 'qualificado' and qualified_at is null;

update public.leads
set discarded_at = coalesce(discarded_at, updated_at)
where lead_status = 'descartado' and discarded_at is null;

update public.leads
set first_contact_at = coalesce(first_contact_at, updated_at)
where lead_status in ('em_contato', 'qualificado') and first_contact_at is null;
