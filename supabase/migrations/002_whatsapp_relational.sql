-- ============================================================================
-- SUMIOS FASE 2 — WHATSAPP RELACIONAL, IDEMPOTENTE E MULTI-TENANT
-- Correção obrigatória #1: whatsapp_connections não usa mais user_id como PK.
-- Correção obrigatória #2: FKs compostas (id, organization_id) impedem
-- relacionamentos entre organizações diferentes.
-- ============================================================================

-- 1. Evoluir whatsapp_connections de forma não destrutiva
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

-- Remover PK antiga em user_id e promover id como PK (permitindo múltiplas conexões por org/usuário)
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

-- 2. Contatos do WhatsApp (identidade canônica única por conexão/organização)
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

-- 4. Conversas (1 conversa por contato canônico por conexão)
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

-- 5. Mensagens (idempotentes via external_id, soft delete, status monotônico)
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

-- 6. Etiquetas e associação conversa <-> etiqueta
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

-- 7. Idempotência de webhooks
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

-- 8. Log de auditoria de ações WhatsApp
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
