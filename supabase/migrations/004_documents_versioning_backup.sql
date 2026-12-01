-- ============================================================================
-- SUMIOS — VERSIONAMENTO, LIXEIRA SEGURA E BACKUP INDEPENDENTE DE DOCUMENTOS
-- Aditiva e não destrutiva: reutiliza public.documents e bucket sumios-documents.
-- ============================================================================

-- 1. Evoluir public.documents sem perda de dados
alter table public.documents
  add column if not exists current_version integer not null default 1,
  add column if not exists sync_status text not null default 'synced'
    check (sync_status in ('pending', 'uploading', 'synced', 'error')),
  add column if not exists last_sync_error text,
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'uq_documents_id_org'
  ) then
    alter table public.documents
      add constraint uq_documents_id_org unique (id, organization_id);
  end if;
end $$;

create index if not exists idx_documents_org_deleted
  on public.documents(organization_id, deleted_at, updated_at desc);

-- 2. Histórico imutável de versões de documentos
create table if not exists public.document_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null,
  version_number integer not null,
  storage_bucket text not null default 'sumios-documents',
  storage_path text not null,
  size_bytes bigint not null default 0,
  mime_type text not null default 'application/octet-stream',
  checksum_sha256 text not null,
  change_note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, version_number),
  unique (id, organization_id),
  foreign key (document_id, organization_id)
    references public.documents(id, organization_id) on delete cascade
);

create index if not exists idx_doc_versions_doc
  on public.document_versions(organization_id, document_id, version_number desc);

-- 3. Registro de backups independentes (R2 / S3 / B2 fora do projeto Supabase)
create table if not exists public.document_backups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_id uuid not null,
  version_id uuid not null,
  provider text not null check (provider in ('r2', 's3', 'b2')),
  bucket text not null,
  object_key text not null,
  checksum_sha256 text not null,
  size_bytes bigint not null default 0,
  etag text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'failed')),
  verified_at timestamptz,
  error_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, provider, object_key),
  foreign key (document_id, organization_id)
    references public.documents(id, organization_id) on delete cascade,
  foreign key (version_id, organization_id)
    references public.document_versions(id, organization_id) on delete cascade
);

create index if not exists idx_doc_backups_org_status
  on public.document_backups(organization_id, status, verified_at desc);

-- 4. RLS estrito por organization_id
alter table public.document_versions enable row level security;
alter table public.document_backups enable row level security;

drop policy if exists "doc_versions_org_select" on public.document_versions;
create policy "doc_versions_org_select"
  on public.document_versions for select
  using (organization_id in (select public.user_org_ids()));

drop policy if exists "doc_versions_org_write" on public.document_versions;
create policy "doc_versions_org_write"
  on public.document_versions for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

drop policy if exists "doc_backups_org_select" on public.document_backups;
create policy "doc_backups_org_select"
  on public.document_backups for select
  using (organization_id in (select public.user_org_ids()));

drop policy if exists "doc_backups_org_write" on public.document_backups;
create policy "doc_backups_org_write"
  on public.document_backups for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));
