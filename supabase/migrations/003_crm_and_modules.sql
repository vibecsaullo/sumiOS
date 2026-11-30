-- ============================================================================
-- SUMIOS FASES 3 & 4 — MÓDULOS CORE E COMPLEMENTARES RELACIONAIS + STORAGE
-- Integridade referencial estrita por organização via FKs compostas (id, organization_id).
-- ============================================================================

-- ─── 1. CLIENTES ─────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  name text not null,
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  document text not null default '',
  segment text not null default 'Outro',
  status text not null default 'ativo' check (status in ('ativo', 'negociacao', 'pausado', 'inativo')),
  manual_billed numeric not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id)
);

create index if not exists idx_clients_org_status on public.clients(organization_id, status);

-- ─── 2. LEADS & PIPELINE ─────────────────────────────────────────────────────
create table if not exists public.lead_columns (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null,
  subtitle text not null default '',
  dot_color text not null default '#6c63ff',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id)
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  column_id uuid not null,
  client_id uuid,
  assigned_to uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  client_name text not null default '',
  value numeric not null default 0,
  source text not null default 'WhatsApp',
  phone text not null default '',
  whatsapp_chat_jid text,
  notes text not null default '',
  updated_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id),
  foreign key (column_id, organization_id)
    references public.lead_columns(id, organization_id) on delete restrict,
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null
);

create index if not exists idx_leads_org_col on public.leads(organization_id, column_id);

-- ─── 3. PROJETOS & ENTREGÁVEIS (ESTÚDIO) ─────────────────────────────────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid,
  source_lead_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  client_name text not null default '',
  column_id text not null default 'iniciacao' check (column_id in ('iniciacao', 'desenvolvimento', 'aguardando', 'finalizado')),
  project_type text not null default 'other' check (project_type in ('design', 'dev', 'branding', 'other')),
  amount numeric not null default 0,
  paid_amount numeric not null default 0,
  payment_status text not null default 'pendente' check (payment_status in ('pago', 'pendente', 'parcelado')),
  start_date date,
  due_date date,
  priority_tag text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null,
  foreign key (source_lead_id, organization_id)
    references public.leads(id, organization_id) on delete set null
);

create table if not exists public.project_deliverables (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  project_id uuid not null,
  text text not null,
  done boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, project_id, external_id),
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete cascade
);

-- ─── 4. FINANCEIRO ───────────────────────────────────────────────────────────
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid,
  source_project_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  kind text not null default 'income' check (kind in ('income', 'expense')),
  client_name text not null default '',
  description text not null,
  category text not null default 'Projeto',
  amount numeric not null default 0,
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'received', 'overdue')),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, external_id),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null,
  foreign key (source_project_id, organization_id)
    references public.projects(id, organization_id) on delete set null
);

create index if not exists idx_invoices_org_status on public.invoices(organization_id, status, due_date);

-- ─── 5. CALENDÁRIO ───────────────────────────────────────────────────────────
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid,
  project_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  client_name text not null default '',
  event_type text not null default 'meeting' check (event_type in ('call', 'delivery', 'meeting', 'payment')),
  event_date date not null,
  event_time text not null default '09:00',
  meeting_link text,
  notes text not null default '',
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete set null
);

-- ─── 6. CONTRATOS ────────────────────────────────────────────────────────────
create table if not exists public.contracts (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid,
  project_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  client_name text not null default '',
  status text not null default 'draft',
  value numeric not null default 0,
  content jsonb not null default '{}'::jsonb,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete set null
);

-- ─── 7. DOCUMENTOS (METADADOS + SUPABASE STORAGE) ────────────────────────────
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid,
  project_id uuid,
  uploaded_by uuid references auth.users(id) on delete set null,
  name text not null,
  category text not null default 'assets' check (category in ('contracts_signed', 'drafts', 'receipts', 'assets')),
  file_type text not null default 'other',
  size_label text not null default '',
  size_bytes bigint,
  mime_type text,
  client_name text not null default '',
  storage_bucket text default 'sumios-documents',
  storage_path text,
  checksum_sha256 text,
  migrated_from_idb boolean not null default false,
  uploaded_at_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete set null,
  foreign key (project_id, organization_id)
    references public.projects(id, organization_id) on delete set null
);

-- ─── 8. SOPS & CATEGORIAS ────────────────────────────────────────────────────
create table if not exists public.sop_categories (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null default '01',
  title text not null,
  sort_order integer not null default 0,
  unique (id, organization_id),
  unique (organization_id, external_id)
);

create table if not exists public.sops (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  title text not null,
  estimated_time text not null default '15 min',
  area_tag text not null default 'Operacional',
  tag_color text not null default 'lavender',
  description text not null default '',
  alert_note text,
  steps jsonb not null default '[]'::jsonb,
  detailed_content text,
  updated_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id),
  foreign key (category_id, organization_id)
    references public.sop_categories(id, organization_id) on delete set null
);

-- ─── 9. WHITEBOARDS & FLUXOGRAMAS ────────────────────────────────────────────
create table if not exists public.whiteboards (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null default 'Quadro sem título',
  board_data jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id)
);

-- ─── 10. CONFIGURAÇÕES DE WORKSPACE (TIMER, ONBOARDING, PREFERÊNCIAS) ─────────
create table if not exists public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (organization_id, setting_key)
);

-- ─── 11. EVOLUIR EMAIL_CONNECTIONS PARA MULTIEMPRESA ─────────────────────────
alter table public.email_connections
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

drop policy if exists "Users can manage own email_connections" on public.email_connections;
create policy "email_connections_org_manage"
  on public.email_connections for all
  using (
    (organization_id is not null and public.has_org_role(organization_id, array['owner', 'admin', 'member']))
    or (organization_id is null and auth.uid() = user_id)
  )
  with check (
    (organization_id is not null and public.has_org_role(organization_id, array['owner', 'admin', 'member']))
    or (organization_id is null and auth.uid() = user_id)
  );

-- ============================================================================
-- RLS PARA TODAS AS TABELAS DE MÓDULOS
-- ============================================================================

do $$
declare
  t text;
  tables text[] := array[
    'clients', 'lead_columns', 'leads', 'projects', 'project_deliverables',
    'invoices', 'calendar_events', 'contracts', 'documents',
    'sop_categories', 'sops', 'whiteboards', 'workspace_settings'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %I on public.%I', t || '_org_select', t);
    execute format(
      'create policy %I on public.%I for select using (organization_id in (select public.user_org_ids()))',
      t || '_org_select', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_org_write', t);
    execute format(
      'create policy %I on public.%I for all using (public.has_org_role(organization_id, array[''owner'', ''admin'', ''member''])) with check (public.has_org_role(organization_id, array[''owner'', ''admin'', ''member'']))',
      t || '_org_write', t
    );
  end loop;
end $$;

-- ============================================================================
-- BUCKET PRIVADO DE DOCUMENTOS NO SUPABASE STORAGE
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('sumios-documents', 'sumios-documents', false)
on conflict (id) do nothing;

drop policy if exists "sumios_docs_org_read" on storage.objects;
create policy "sumios_docs_org_read"
  on storage.objects for select
  using (
    bucket_id = 'sumios-documents'
    and (storage.foldername(name))[1] in (select id::text from public.organizations where id in (select public.user_org_ids()))
  );

drop policy if exists "sumios_docs_org_write" on storage.objects;
create policy "sumios_docs_org_write"
  on storage.objects for insert
  with check (
    bucket_id = 'sumios-documents'
    and (storage.foldername(name))[1] in (
      select organization_id::text from public.organization_members
      where user_id = auth.uid() and role in ('owner', 'admin', 'member')
    )
  );

drop policy if exists "sumios_docs_org_delete" on storage.objects;
create policy "sumios_docs_org_delete"
  on storage.objects for delete
  using (
    bucket_id = 'sumios-documents'
    and (storage.foldername(name))[1] in (
      select organization_id::text from public.organization_members
      where user_id = auth.uid() and role in ('owner', 'admin', 'member')
    )
  );
