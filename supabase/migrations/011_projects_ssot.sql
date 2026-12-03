-- ============================================================================
-- Migration 011: Projetos SSOT (Pós-Venda, Máquina de Estados, Tarefas,
-- Marcos, Templates, Entregáveis, Financeiro de Entrega e Auditoria)
-- ============================================================================

-- ─── 1. EVOLUIR TABELA public.projects ────────────────────────────────────────
alter table public.projects
  add column if not exists code text,
  add column if not exists description text not null default '',
  add column if not exists deal_id uuid,
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists status text not null default 'onboarding',
  add column if not exists stage_id text not null default 'iniciacao',
  add column if not exists priority text not null default 'medium',
  add column if not exists progress_mode text not null default 'auto',
  add column if not exists progress_percent integer not null default 0,
  add column if not exists contract_value_cents bigint not null default 0,
  add column if not exists tags jsonb not null default '[]'::jsonb,
  add column if not exists is_additional_phase boolean not null default false,
  add column if not exists paused_at timestamptz,
  add column if not exists waiting_client_since timestamptz,
  add column if not exists waiting_client_total_seconds integer not null default 0,
  add column if not exists completed_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'projects_status_check'
  ) then
    alter table public.projects
      add constraint projects_status_check
      check (status in ('onboarding', 'in_progress', 'waiting_client', 'in_review', 'paused', 'completed', 'cancelled'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'projects_priority_check'
  ) then
    alter table public.projects
      add constraint projects_priority_check
      check (priority in ('low', 'medium', 'high', 'urgent'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'projects_progress_mode_check'
  ) then
    alter table public.projects
      add constraint projects_progress_mode_check
      check (progress_mode in ('auto', 'manual'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'projects_progress_percent_check'
  ) then
    alter table public.projects
      add constraint projects_progress_percent_check
      check (progress_percent >= 0 and progress_percent <= 100);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'projects_deal_org_fkey'
  ) then
    alter table public.projects
      add constraint projects_deal_org_fkey
      foreign key (deal_id, organization_id)
      references public.crm_deals(id, organization_id) on delete set null;
  end if;
end $$;

-- Trava idempotente de handoff: 1 projeto principal ativo por deal_id
create unique index if not exists idx_projects_deal_idempotent
  on public.projects(organization_id, deal_id)
  where deal_id is not null and deleted_at is null and is_additional_phase = false;

create unique index if not exists idx_projects_org_code
  on public.projects(organization_id, code)
  where code is not null;

create index if not exists idx_projects_org_active_status
  on public.projects(organization_id, status, due_date)
  where deleted_at is null;

create index if not exists idx_projects_org_client
  on public.projects(organization_id, client_id)
  where deleted_at is null;

create index if not exists idx_projects_org_owner
  on public.projects(organization_id, owner_id)
  where deleted_at is null;

create index if not exists idx_projects_org_deleted
  on public.projects(organization_id, deleted_at);

-- Backfill seguro de contract_value_cents e status para registros pré-existentes
update public.projects
set
  contract_value_cents = coalesce(round(amount * 100)::bigint, 0),
  stage_id = coalesce(nullif(stage_id, ''), column_id, 'iniciacao'),
  status = case
    when column_id = 'finalizado' then 'completed'
    when column_id = 'aguardando' then 'waiting_client'
    when column_id = 'desenvolvimento' then 'in_progress'
    else 'onboarding'
  end
where contract_value_cents = 0 and amount > 0;

-- ─── 2. MARCOS / ENTREGAS PRINCIPAIS (project_milestones) ─────────────────────
create table if not exists public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  title text not null,
  description text not null default '',
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  position integer not null default 0,
  completed_at timestamptz,
  calendar_event_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_milestones_project
  on public.project_milestones(organization_id, project_id, position)
  where deleted_at is null;

-- ─── 3. TAREFAS E SUBTAREFAS (project_tasks) ─────────────────────────────────
create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  milestone_id uuid,
  parent_task_id uuid,
  title text not null,
  description text not null default '',
  assignee_id uuid references auth.users(id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'waiting_client', 'done', 'cancelled')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  due_at timestamptz,
  completed_at timestamptz,
  position integer not null default 0,
  is_client_dependency boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade,
  foreign key (milestone_id, organization_id)
    references public.project_milestones(id, organization_id) on delete set null,
  foreign key (parent_task_id, organization_id)
    references public.project_tasks(id, organization_id) on delete cascade
);

create index if not exists idx_project_tasks_project
  on public.project_tasks(organization_id, project_id, position)
  where deleted_at is null;

create index if not exists idx_project_tasks_milestone
  on public.project_tasks(organization_id, milestone_id)
  where deleted_at is null;

-- ─── 4. HISTÓRICO IMUTÁVEL (project_status_history) ───────────────────────────
create table if not exists public.project_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  field_name text not null check (field_name in ('status', 'stage_id', 'owner_id', 'due_date', 'archived_at', 'deleted_at', 'created')),
  old_value text,
  new_value text,
  reason text not null default '',
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_history_project
  on public.project_status_history(organization_id, project_id, changed_at desc);

-- ─── 5. TEMPLATES DE PROJETO (project_templates) ──────────────────────────────
create table if not exists public.project_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text not null default '',
  project_type text not null default 'other' check (project_type in ('design', 'dev', 'branding', 'other')),
  default_priority text not null default 'medium' check (default_priority in ('low', 'medium', 'high', 'urgent')),
  default_stage_id text not null default 'iniciacao',
  estimated_business_days integer not null default 10,
  milestones_schema jsonb not null default '[]'::jsonb,
  tasks_schema jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_project_templates_org
  on public.project_templates(organization_id)
  where deleted_at is null;

-- ─── 6. LINKS DO PROJETO (project_links) ──────────────────────────────────────
create table if not exists public.project_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  category text not null default 'other' check (category in ('staging', 'production', 'figma', 'drive', 'repo', 'contract', 'other')),
  label text not null,
  url text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_links_project
  on public.project_links(organization_id, project_id)
  where deleted_at is null;

-- ─── 7. ANEXOS EM STORAGE PRÓPRIO (project_attachments) ────────────────────────
create table if not exists public.project_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  storage_bucket text not null default 'project-files',
  storage_path text not null,
  file_name text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, organization_id),
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_attachments_project
  on public.project_attachments(organization_id, project_id)
  where deleted_at is null;

-- ─── 8. EVOLUÇÃO DE ENTREGÁVEIS & RODADAS DE REVISÃO (project_deliverables) ────
alter table public.project_deliverables
  add column if not exists title text,
  add column if not exists description text not null default '',
  add column if not exists version integer not null default 1,
  add column if not exists attachment_id uuid,
  add column if not exists external_url text not null default '',
  add column if not exists approval_status text not null default 'draft',
  add column if not exists sent_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by_name text not null default '',
  add column if not exists review_notes text not null default '',
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists deleted_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'project_deliverables_approval_check'
  ) then
    alter table public.project_deliverables
      add constraint project_deliverables_approval_check
      check (approval_status in ('draft', 'sent_for_review', 'changes_requested', 'approved'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'project_deliverables_attachment_fkey'
  ) then
    alter table public.project_deliverables
      add constraint project_deliverables_attachment_fkey
      foreign key (attachment_id, organization_id)
      references public.project_attachments(id, organization_id) on delete set null;
  end if;
end $$;

-- ─── 9. FINANCEIRO DO PROJETO (project_billing_items) ─────────────────────────
-- Mantido separado de crm_deals.won_at para evitar contagem dupla em Relatórios
create table if not exists public.project_billing_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  kind text not null default 'installment' check (kind in ('installment', 'extra', 'direct_cost')),
  title text not null,
  amount_cents bigint not null default 0,
  due_date date,
  paid_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_billing_project
  on public.project_billing_items(organization_id, project_id)
  where deleted_at is null;

-- ─── 10. NOTAS INTERNAS DO PROJETO (project_notes) ────────────────────────────
create table if not exists public.project_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default 'Equipe',
  content text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

create index if not exists idx_project_notes_project
  on public.project_notes(organization_id, project_id, created_at desc)
  where deleted_at is null;

-- ─── 11. RLS MULTI-TENANT NAS NOVAS TABELAS ───────────────────────────────────
alter table public.project_milestones enable row level security;
alter table public.project_tasks enable row level security;
alter table public.project_status_history enable row level security;
alter table public.project_templates enable row level security;
alter table public.project_links enable row level security;
alter table public.project_attachments enable row level security;
alter table public.project_billing_items enable row level security;
alter table public.project_notes enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'project_milestones',
    'project_tasks',
    'project_status_history',
    'project_templates',
    'project_links',
    'project_attachments',
    'project_billing_items',
    'project_notes'
  ] loop
    if not exists (
      select 1 from pg_policies where tablename = tbl and policyname = tbl || '_org_access'
    ) then
      execute format(
        'create policy %I on public.%I for all using (organization_id in (select organization_id from public.organization_members where user_id = auth.uid())) with check (organization_id in (select organization_id from public.organization_members where user_id = auth.uid()))',
        tbl || '_org_access',
        tbl
      );
    end if;
  end loop;
end $$;
