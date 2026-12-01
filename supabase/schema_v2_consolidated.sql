-- ============================================================================
-- SUMIOS FASE 1 â€” FUNDAÃ‡ÃƒO MULTI-TENANT (ORGANIZATIONS, MEMBERS, INVITES, RLS)
-- Aditiva e nÃ£o destrutiva: preserva integralmente profiles, workspace_kv,
-- email_connections e whatsapp_connections existentes.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. OrganizaÃ§Ãµes (Tenants)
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

-- 2. Membros por organizaÃ§Ã£o e papÃ©is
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

-- 3. Convites para mÃºltiplos usuÃ¡rios na organizaÃ§Ã£o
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

-- 4. Vincular organizaÃ§Ã£o padrÃ£o ao perfil do usuÃ¡rio (aditivo)
alter table public.profiles
  add column if not exists default_organization_id uuid references public.organizations(id) on delete set null;

-- 5. Tabela de controle e auditoria de migraÃ§Ãµes + snapshot para rollback real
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
-- Apenas service_role acessa migration_runs diretamente (sem policy pÃºblica)

-- ============================================================================
-- FUNÃ‡Ã•ES AUXILIARES DE AUTORIZAÃ‡ÃƒO (ANTI-RECURSÃƒO E ANTI-ESCALONAMENTO)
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
-- TRIGGER AUTOMÃTICO DE ORGANIZAÃ‡ÃƒO PADRÃƒO PARA NOVOS USUÃRIOS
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

  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'studio_name'), ''), 'EstÃºdio Principal');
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


-- ============================================================================
-- SUMIOS FASE 2 â€” WHATSAPP RELACIONAL, IDEMPOTENTE E MULTI-TENANT
-- CorreÃ§Ã£o obrigatÃ³ria #1: whatsapp_connections nÃ£o usa mais user_id como PK.
-- CorreÃ§Ã£o obrigatÃ³ria #2: FKs compostas (id, organization_id) impedem
-- relacionamentos entre organizaÃ§Ãµes diferentes.
-- ============================================================================

-- 1. Evoluir whatsapp_connections de forma nÃ£o destrutiva
alter table public.whatsapp_connections
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade,
  add column if not exists provider text not null default 'evolution',
  add column if not exists label text not null default 'Principal',
  add column if not exists is_active boolean not null default true,
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();

update public.whatsapp_connections
set id = coalesce(id, gen_random_uuid()),
    created_by = coalesce(created_by, user_id)
where id is null or created_by is null;

-- Remover PK antiga em user_id e promover id como PK (permitindo mÃºltiplas conexÃµes por org/usuÃ¡rio)
do $$
declare
  v_pk_name text;
begin
  select tc.constraint_name into v_pk_name
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
  where tc.table_schema = 'public'
    and tc.table_name = 'whatsapp_connections'
    and tc.constraint_type = 'PRIMARY KEY'
    and kcu.column_name = 'user_id'
  limit 1;

  if v_pk_name is not null then
    execute format('alter table public.whatsapp_connections drop constraint %I', v_pk_name);
    alter table public.whatsapp_connections add primary key (id);
  end if;
end $$;

alter table public.whatsapp_connections
  alter column user_id drop not null;

-- Garantir constraint composta para FK multi-tenant
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'uq_whatsapp_connections_id_org'
  ) then
    alter table public.whatsapp_connections
      add constraint uq_whatsapp_connections_id_org unique (id, organization_id);
  end if;
end $$;

create index if not exists idx_whatsapp_connections_org on public.whatsapp_connections(organization_id);

-- Atualizar RLS de whatsapp_connections para suportar organization_id + fallback legado user_id
drop policy if exists "Users can manage own whatsapp_connections" on public.whatsapp_connections;
drop policy if exists "whatsapp_connections_org_select" on public.whatsapp_connections;
create policy "whatsapp_connections_org_select"
  on public.whatsapp_connections for select
  using (
    (organization_id is not null and organization_id in (select public.user_org_ids()))
    or (organization_id is null and auth.uid() = user_id)
  );

drop policy if exists "whatsapp_connections_org_manage" on public.whatsapp_connections;
create policy "whatsapp_connections_org_manage"
  on public.whatsapp_connections for all
  using (
    (organization_id is not null and public.has_org_role(organization_id, array['owner', 'admin', 'member']))
    or (organization_id is null and auth.uid() = user_id)
  )
  with check (
    (organization_id is not null and public.has_org_role(organization_id, array['owner', 'admin', 'member']))
    or (organization_id is null and auth.uid() = user_id)
  );

-- 2. Contatos do WhatsApp (identidade canÃ´nica Ãºnica por conexÃ£o/organizaÃ§Ã£o)
create table if not exists public.whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  canonical_jid text not null,
  phone_e164 text,
  crm_name text,
  wa_push_name text,
  avatar_url text,
  is_group boolean not null default false,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, canonical_jid),
  unique (id, organization_id),
  foreign key (connection_id, organization_id)
    references public.whatsapp_connections(id, organization_id) on delete cascade
);

create index if not exists idx_wpp_contacts_org on public.whatsapp_contacts(organization_id);
create index if not exists idx_wpp_contacts_phone on public.whatsapp_contacts(organization_id, phone_e164);

-- 3. Identidades e aliases de JID (@s.whatsapp.net, @lid, @g.us)
create table if not exists public.whatsapp_contact_identities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  contact_id uuid not null,
  raw_jid text not null,
  kind text not null check (kind in ('phone', 'lid', 'group', 'other')),
  created_at timestamptz not null default now(),
  unique (connection_id, raw_jid),
  foreign key (connection_id, organization_id)
    references public.whatsapp_connections(id, organization_id) on delete cascade,
  foreign key (contact_id, organization_id)
    references public.whatsapp_contacts(id, organization_id) on delete cascade
);

create index if not exists idx_wpp_identities_contact on public.whatsapp_contact_identities(contact_id);

-- 4. Conversas (1 conversa por contato canÃ´nico por conexÃ£o)
create table if not exists public.whatsapp_chats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  contact_id uuid not null,
  chat_jid text not null,
  is_group boolean not null default false,
  archived boolean not null default false,
  pinned boolean not null default false,
  is_favorite boolean not null default false,
  muted_until timestamptz,
  unread_count integer not null default 0,
  read_at timestamptz,
  cleared_at timestamptz,
  deleted_at timestamptz,
  last_message_at timestamptz,
  last_message_preview text not null default '',
  last_message_from_me boolean not null default false,
  last_message_status text not null default 'sent' check (last_message_status in ('pending', 'sent', 'delivered', 'read', 'failed')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, chat_jid),
  unique (connection_id, contact_id),
  unique (id, organization_id),
  foreign key (connection_id, organization_id)
    references public.whatsapp_connections(id, organization_id) on delete cascade,
  foreign key (contact_id, organization_id)
    references public.whatsapp_contacts(id, organization_id) on delete cascade
);

create index if not exists idx_wpp_chats_org_inbox
  on public.whatsapp_chats(organization_id, deleted_at, archived, pinned desc, last_message_at desc);

-- 5. Mensagens (idempotentes via external_id, soft delete, status monotÃ´nico)
create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  chat_id uuid not null,
  external_id text not null,
  sender text not null check (sender in ('me', 'client')),
  text text not null default '',
  media_type text,
  file_name text,
  media_url text,
  reply_to jsonb,
  contact_card jsonb,
  status text not null default 'sent' check (status in ('pending', 'sent', 'delivered', 'read', 'failed')),
  status_rank smallint not null default 1,
  error_text text,
  sent_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users(id) on delete set null,
  deleted_scope text check (deleted_scope in ('everyone', 'local', 'provider')),
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_id),
  unique (id, organization_id),
  foreign key (connection_id, organization_id)
    references public.whatsapp_connections(id, organization_id) on delete cascade,
  foreign key (chat_id, organization_id)
    references public.whatsapp_chats(id, organization_id) on delete cascade
);

create index if not exists idx_wpp_messages_chat_sent
  on public.whatsapp_messages(chat_id, deleted_at, sent_at asc);

-- 6. Etiquetas e associaÃ§Ã£o conversa <-> etiqueta
create table if not exists public.whatsapp_labels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null,
  external_label_id text not null,
  name text not null,
  color text not null default '#6c63ff',
  predefined_id text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (connection_id, external_label_id),
  unique (id, organization_id),
  foreign key (connection_id, organization_id)
    references public.whatsapp_connections(id, organization_id) on delete cascade
);

create table if not exists public.whatsapp_chat_labels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  chat_id uuid not null,
  label_id uuid not null,
  created_at timestamptz not null default now(),
  unique (chat_id, label_id),
  foreign key (chat_id, organization_id)
    references public.whatsapp_chats(id, organization_id) on delete cascade,
  foreign key (label_id, organization_id)
    references public.whatsapp_labels(id, organization_id) on delete cascade
);

-- 7. IdempotÃªncia de webhooks
create table if not exists public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  connection_id uuid,
  instance_name text not null,
  event_type text not null,
  idempotency_key text not null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  error_text text,
  created_at timestamptz not null default now(),
  unique (instance_name, idempotency_key)
);

-- 8. Log de auditoria de aÃ§Ãµes WhatsApp
create table if not exists public.whatsapp_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  origin text not null check (origin in ('sumios_ui', 'provider_webhook', 'sync_job', 'migration')),
  result text not null check (result in ('success', 'error', 'ignored')),
  error_text text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_wpp_audit_org on public.whatsapp_audit_logs(organization_id, created_at desc);

-- ============================================================================
-- RLS PARA TODAS AS TABELAS DO WHATSAPP
-- ============================================================================

alter table public.whatsapp_contacts enable row level security;
alter table public.whatsapp_contact_identities enable row level security;
alter table public.whatsapp_chats enable row level security;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_labels enable row level security;
alter table public.whatsapp_chat_labels enable row level security;
alter table public.whatsapp_webhook_events enable row level security;
alter table public.whatsapp_audit_logs enable row level security;

create policy "wpp_contacts_select" on public.whatsapp_contacts for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_contacts_write" on public.whatsapp_contacts for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_identities_select" on public.whatsapp_contact_identities for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_identities_write" on public.whatsapp_contact_identities for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_chats_select" on public.whatsapp_chats for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_chats_write" on public.whatsapp_chats for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_messages_select" on public.whatsapp_messages for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_messages_write" on public.whatsapp_messages for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_labels_select" on public.whatsapp_labels for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_labels_write" on public.whatsapp_labels for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_chat_labels_select" on public.whatsapp_chat_labels for select
  using (organization_id in (select public.user_org_ids()));
create policy "wpp_chat_labels_write" on public.whatsapp_chat_labels for all
  using (public.has_org_role(organization_id, array['owner', 'admin', 'member']))
  with check (public.has_org_role(organization_id, array['owner', 'admin', 'member']));

create policy "wpp_audit_select" on public.whatsapp_audit_logs for select
  using (organization_id in (select public.user_org_ids()));


-- ============================================================================
-- SUMIOS FASES 3 & 4 â€” MÃ“DULOS CORE E COMPLEMENTARES RELACIONAIS + STORAGE
-- Integridade referencial estrita por organizaÃ§Ã£o via FKs compostas (id, organization_id).
-- ============================================================================

-- â”€â”€â”€ 1. CLIENTES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 2. LEADS & PIPELINE â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 3. PROJETOS & ENTREGÃVEIS (ESTÃšDIO) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 4. FINANCEIRO â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 5. CALENDÃRIO â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 6. CONTRATOS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 7. DOCUMENTOS (METADADOS + SUPABASE STORAGE) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 8. SOPS & CATEGORIAS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

-- â”€â”€â”€ 9. WHITEBOARDS & FLUXOGRAMAS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
create table if not exists public.whiteboards (
  id uuid primary key default gen_random_uuid(),
  external_id text,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null default 'Quadro sem tÃ­tulo',
  board_data jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, external_id)
);

-- â”€â”€â”€ 10. CONFIGURAÃ‡Ã•ES DE WORKSPACE (TIMER, ONBOARDING, PREFERÃŠNCIAS) â”€â”€â”€â”€â”€â”€â”€â”€â”€
create table if not exists public.workspace_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  setting_key text not null,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (organization_id, setting_key)
);

-- â”€â”€â”€ 11. EVOLUIR EMAIL_CONNECTIONS PARA MULTIEMPRESA â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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
-- RLS PARA TODAS AS TABELAS DE MÃ“DULOS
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


-- ============================================================================
-- SUMIOS â€” VERSIONAMENTO, LIXEIRA SEGURA E BACKUP INDEPENDENTE DE DOCUMENTOS
-- Aditiva e nÃ£o destrutiva: reutiliza public.documents e bucket sumios-documents.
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

-- 2. HistÃ³rico imutÃ¡vel de versÃµes de documentos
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

