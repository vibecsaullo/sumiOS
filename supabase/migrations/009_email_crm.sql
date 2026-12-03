-- ============================================================================
-- SUMIOS — MÓDULO DE E-MAIL (GMAIL + CRM): SCHEMA INICIAL COMPLETO
-- Suporta multi-conta, historyId, idempotência, soft delete (deleted_at),
-- snoozed_until, scheduled_at, follow_up_if_no_reply_at, templates,
-- signatures, blocked_senders, labels e rastreamento opcional.
-- ============================================================================

-- 1. Contas de E-mail conectadas
create table if not exists public.email_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  provider text not null check (provider in ('google', 'microsoft')),
  email_address text not null,
  display_name text,
  avatar_url text,
  access_token text not null default '',
  refresh_token text not null default '',
  expires_at bigint not null default 0,
  history_id text,
  watch_expiration timestamptz,
  tracking_enabled_default boolean not null default false,
  undo_send_seconds integer not null default 7,
  is_active boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_email_accounts_user_email
  on public.email_accounts(user_id, lower(email_address))
  where deleted_at is null;

-- 2. Threads de E-mail (única fonte de verdade no CRM)
create table if not exists public.email_threads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  email_account_id uuid not null references public.email_accounts(id) on delete cascade,
  external_thread_id text not null,
  subject text not null default '(Sem assunto)',
  snippet text not null default '',
  last_message_at timestamptz not null default now(),
  last_message_direction text not null default 'in' check (last_message_direction in ('in', 'out')),
  unread_count integer not null default 0,
  folder text not null default 'inbox'
    check (folder in ('inbox', 'sent', 'archived', 'spam', 'trash', 'drafts')),
  previous_folder text,
  is_starred boolean not null default false,
  is_pinned boolean not null default false,
  has_attachments boolean not null default false,
  snoozed_until timestamptz,
  follow_up_if_no_reply_at timestamptz,
  follow_up_notified_at timestamptz,
  contact_id uuid,
  lead_id uuid,
  owner_id uuid references auth.users(id) on delete set null,
  owner_name text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_email_threads_account_external
  on public.email_threads(email_account_id, external_thread_id);

create index if not exists idx_email_threads_inbox_order
  on public.email_threads(email_account_id, folder, is_pinned desc, last_message_at desc)
  where deleted_at is null;

create index if not exists idx_email_threads_snoozed
  on public.email_threads(email_account_id, snoozed_until)
  where deleted_at is null and snoozed_until is not null;

create index if not exists idx_email_threads_followup
  on public.email_threads(email_account_id, follow_up_if_no_reply_at)
  where deleted_at is null and follow_up_if_no_reply_at is not null;

-- 3. Mensagens, Notas Internas e Eventos de Sistema
create table if not exists public.email_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  email_account_id uuid not null references public.email_accounts(id) on delete cascade,
  thread_id uuid not null references public.email_threads(id) on delete cascade,
  external_message_id text,
  client_temp_id text,
  rfc_message_id text,
  in_reply_to text,
  references_header text,
  message_kind text not null default 'email'
    check (message_kind in ('email', 'internal_note', 'system')),
  sender_name text not null default '',
  sender_email text not null default '',
  to_recipients jsonb not null default '[]'::jsonb,
  cc_recipients jsonb not null default '[]'::jsonb,
  bcc_recipients jsonb not null default '[]'::jsonb,
  subject text not null default '',
  snippet text not null default '',
  body_text text not null default '',
  body_html text,
  raw_eml_storage_path text,
  list_unsubscribe_url text,
  is_read boolean not null default true,
  is_draft boolean not null default false,
  scheduled_at timestamptz,
  scheduled_status text not null default 'none'
    check (scheduled_status in ('none', 'pending', 'processing', 'sent', 'cancelled', 'failed')),
  undo_send_until timestamptz,
  tracking_enabled boolean not null default false,
  tracking_token text,
  open_count integer not null default 0,
  click_count integer not null default 0,
  last_opened_at timestamptz,
  sent_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_email_messages_account_external
  on public.email_messages(email_account_id, external_message_id)
  where external_message_id is not null;

create index if not exists idx_email_messages_thread_time
  on public.email_messages(thread_id, sent_at asc, created_at asc)
  where deleted_at is null;

create index if not exists idx_email_messages_scheduled
  on public.email_messages(email_account_id, scheduled_at)
  where deleted_at is null and scheduled_status = 'pending' and scheduled_at is not null;

create index if not exists idx_email_messages_fts
  on public.email_messages
  using gin (to_tsvector('portuguese', coalesce(subject, '') || ' ' || coalesce(sender_email, '') || ' ' || coalesce(body_text, '')));

-- 4. Anexos
create table if not exists public.email_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  message_id uuid not null references public.email_messages(id) on delete cascade,
  external_attachment_id text,
  filename text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  storage_path text,
  is_inline boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Labels / Marcadores sincronizados com Gmail (users.labels)
create table if not exists public.email_labels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  email_account_id uuid not null references public.email_accounts(id) on delete cascade,
  external_label_id text not null,
  name text not null,
  color text not null default '#6c63ff',
  label_type text not null default 'user' check (label_type in ('system', 'user')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_email_labels_account_external
  on public.email_labels(email_account_id, external_label_id)
  where deleted_at is null;

create table if not exists public.email_thread_labels (
  thread_id uuid not null references public.email_threads(id) on delete cascade,
  label_id uuid not null references public.email_labels(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (thread_id, label_id)
);

-- 6. Templates / Modelos de E-mail
create table if not exists public.email_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  title text not null,
  subject text not null default '',
  body_html text not null default '',
  body_text text not null default '',
  category text not null default 'Geral',
  default_attachments jsonb not null default '[]'::jsonb,
  variables jsonb not null default '[]'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Assinaturas por Conta
create table if not exists public.email_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  email_account_id uuid not null references public.email_accounts(id) on delete cascade,
  name text not null default 'Assinatura Padrão',
  html_content text not null default '',
  auto_insert_new boolean not null default true,
  auto_insert_reply boolean not null default true,
  is_default boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Remetentes / Domínios Bloqueados
create table if not exists public.blocked_senders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  email_account_id uuid not null references public.email_accounts(id) on delete cascade,
  match_type text not null default 'email' check (match_type in ('email', 'domain')),
  pattern text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_blocked_senders_account_pattern
  on public.blocked_senders(email_account_id, lower(pattern));

-- 9. Eventos de Rastreamento (Aberturas e Cliques)
create table if not exists public.email_tracking_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  message_id uuid not null references public.email_messages(id) on delete cascade,
  event_type text not null check (event_type in ('open', 'click')),
  target_url text,
  ip_hash text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_tracking_message
  on public.email_tracking_events(message_id, created_at desc);
