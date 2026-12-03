-- ============================================================================
-- SUMIOS — ISOLAMENTO MULTI-TENANT COMPLETO, FUNNEL_STAGES E WORKSPACE_BACKUPS
-- Migration aditiva e segura: preserva 100% dos dados do workspace principal.
-- ============================================================================

-- 1. Isolar workspace_kv por organization_id
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'workspace_kv'
  ) then
    alter table public.workspace_kv
      add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

    -- Vincular registros legados sem organization_id ao workspace principal (mais antigo) do usuário
    update public.workspace_kv kv
    set organization_id = coalesce(
      (
        select p.default_organization_id
        from public.profiles p
        where p.id = kv.user_id
        limit 1
      ),
      (
        select om.organization_id
        from public.organization_members om
        where om.user_id = kv.user_id
        order by om.created_at asc
        limit 1
      )
    )
    where kv.organization_id is null;

    alter table public.workspace_kv
      drop constraint if exists workspace_kv_user_id_storage_key_key;

    if not exists (
      select 1 from pg_constraint where conname = 'workspace_kv_org_user_key_unique'
    ) then
      alter table public.workspace_kv
        add constraint workspace_kv_org_user_key_unique
        unique (organization_id, user_id, storage_key);
    end if;

    create index if not exists idx_workspace_kv_org_user
      on public.workspace_kv(organization_id, user_id);

    alter table public.workspace_kv enable row level security;
    drop policy if exists "workspace_kv_org_policy" on public.workspace_kv;
    create policy "workspace_kv_org_policy" on public.workspace_kv
      for all using (organization_id in (select public.user_org_ids()))
      with check (organization_id in (select public.user_org_ids()));
  end if;
end $$;

-- 2. Garantir organization_id em whatsapp_connections e email_connections
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'whatsapp_connections'
  ) then
    alter table public.whatsapp_connections
      add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

    update public.whatsapp_connections wc
    set organization_id = (
      select om.organization_id
      from public.organization_members om
      where om.user_id = wc.user_id
      order by om.created_at asc
      limit 1
    )
    where wc.organization_id is null and wc.user_id is not null;

    create index if not exists idx_whatsapp_connections_org
      on public.whatsapp_connections(organization_id, user_id);

    alter table public.whatsapp_connections
      drop constraint if exists whatsapp_connections_user_id_key;

    if not exists (
      select 1 from pg_constraint where conname = 'whatsapp_connections_org_unique'
    ) then
      alter table public.whatsapp_connections
        add constraint whatsapp_connections_org_unique unique (organization_id);
    end if;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'email_connections'
  ) then
    alter table public.email_connections
      add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

    update public.email_connections ec
    set organization_id = (
      select om.organization_id
      from public.organization_members om
      where om.user_id = ec.user_id
      order by om.created_at asc
      limit 1
    )
    where ec.organization_id is null and ec.user_id is not null;

    create index if not exists idx_email_connections_org
      on public.email_connections(organization_id, user_id);
  end if;
end $$;

-- 3. Tabela funnel_stages (etapas padrão do funil isoladas por workspace)
create table if not exists public.funnel_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  slug text not null,
  title text not null,
  subtitle text not null default '',
  color text not null default '#6c63ff',
  order_index int not null default 0,
  is_closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, slug)
);

create index if not exists idx_funnel_stages_org_order
  on public.funnel_stages(organization_id, order_index);

alter table public.funnel_stages enable row level security;
drop policy if exists "funnel_stages_org_policy" on public.funnel_stages;
create policy "funnel_stages_org_policy" on public.funnel_stages
  for all using (organization_id in (select public.user_org_ids()))
  with check (organization_id in (select public.user_org_ids()));

-- 4. Tabela workspace_backups (backups individuais por workspace, restritos a owner/admin)
create table if not exists public.workspace_backups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  label text not null default 'Backup manual',
  size_bytes int not null default 0,
  record_counts jsonb not null default '{}'::jsonb,
  snapshot_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_backups_org_created
  on public.workspace_backups(organization_id, created_at desc);

alter table public.workspace_backups enable row level security;
drop policy if exists "workspace_backups_admin_policy" on public.workspace_backups;
create policy "workspace_backups_admin_policy" on public.workspace_backups
  for all using (public.has_org_role(organization_id, array['owner', 'admin']))
  with check (public.has_org_role(organization_id, array['owner', 'admin']));

-- 5. Índices compostos (organization_id, created_at) nas tabelas operacionais
create index if not exists idx_leads_org_created on public.leads(organization_id, created_at desc);
create index if not exists idx_crm_deals_org_created on public.crm_deals(organization_id, created_at desc);
create index if not exists idx_clients_org_created on public.clients(organization_id, created_at desc);
create index if not exists idx_projects_org_created on public.projects(organization_id, created_at desc);
create index if not exists idx_calendar_events_org_created on public.calendar_events(organization_id, created_at desc);
create index if not exists idx_whatsapp_chats_org_created on public.whatsapp_chats(organization_id, created_at desc);
create index if not exists idx_email_threads_org_created on public.email_threads(organization_id, created_at desc);

-- 6. Garantir etapas padrão em funnel_stages para todos os workspaces existentes
insert into public.funnel_stages (organization_id, slug, title, subtitle, color, order_index, is_closed)
select o.id, s.slug, s.title, s.subtitle, s.color, s.order_index, s.is_closed
from public.organizations o
cross join (
  values
    ('a-prospectar', 'A prospectar', 'Leads novos e não contatados', '#94a3b8', 0, false),
    ('conversando', 'Conversando', 'Primeiro contato realizado', '#3b82f6', 1, false),
    ('demo', 'Demo', 'Apresentação ou diagnóstico', '#8b5cf6', 2, false),
    ('proposta-enviada', 'Proposta enviada', 'Aguardando retorno da proposta', '#f59e0b', 3, false),
    ('reuniao', 'Reunião', 'Negociação e alinhamento final', '#ec4899', 4, false),
    ('fechou', 'Fechou', 'Negócio ganho no período', '#16a34a', 5, true),
    ('nutricao', 'Nutrição', 'Acompanhamento de médio prazo', '#06b6d4', 6, false)
) as s(slug, title, subtitle, color, order_index, is_closed)
on conflict (organization_id, slug) do nothing;

-- 7. Saneamento seguro exclusivo do workspace secundário "teste" (sem tocar no principal)
do $$
declare
  v_teste_id uuid;
begin
  select o.id into v_teste_id
  from public.organizations o
  where lower(trim(o.name)) = 'teste'
    and o.id <> (
      select o2.id from public.organizations o2
      order by o2.created_at asc
      limit 1
    )
  limit 1;

  if v_teste_id is not null then
    delete from public.workspace_kv where organization_id = v_teste_id;
    delete from public.whatsapp_connections where organization_id = v_teste_id;
    delete from public.email_connections where organization_id = v_teste_id;
    delete from public.crm_deals where organization_id = v_teste_id;
    delete from public.leads where organization_id = v_teste_id;
    delete from public.monthly_goals where organization_id = v_teste_id;
    delete from public.calendar_events where organization_id = v_teste_id;
    delete from public.projects where organization_id = v_teste_id;
    delete from public.clients where organization_id = v_teste_id;
  end if;
end $$;
