-- ============================================================================
-- SUMIOS / OLY — FASE 1: ABA EQUIPE (RBAC team), EXCLUSIVIDADE DE WHATSAPP,
-- LIVRO-RAZÃO IMUTÁVEL (sales_ledger), TRANSFERÊNCIAS E AUDITORIA ANTI-FRAUDE
-- ============================================================================

-- 1. Função determinística de normalização de telefone brasileiro E.164
create or replace function public.normalize_phone_canonical(raw_phone text)
returns text
language plpgsql
immutable
as $$
declare
  digits text;
begin
  if raw_phone is null then
    return null;
  end if;
  digits := regexp_replace(raw_phone, '\D', '', 'g');
  if length(digits) < 10 then
    return null;
  end if;
  if length(digits) in (10, 11) then
    return '55' || digits;
  end if;
  return digits;
end;
$$;

-- 2. Permissão granular allowed_modules.team (obrigatória para owner, opcional para admin)
update public.organization_members
set allowed_modules = coalesce(allowed_modules, '{}'::jsonb) || jsonb_build_object(
  'team',
  case when role = 'owner' then true else coalesce((allowed_modules->>'team')::boolean, false) end
);

create or replace function public.enforce_team_module_permission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.allowed_modules is null then
    new.allowed_modules := '{}'::jsonb;
  end if;

  if new.role = 'owner' then
    new.allowed_modules := new.allowed_modules || '{"team": true}'::jsonb;
  elsif new.role = 'admin' then
    new.allowed_modules := new.allowed_modules || jsonb_build_object(
      'team',
      coalesce((new.allowed_modules->>'team')::boolean, false)
    );
  else
    new.allowed_modules := new.allowed_modules || '{"team": false}'::jsonb;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_team_module_permission on public.organization_members;
create trigger trg_enforce_team_module_permission
  before insert or update on public.organization_members
  for each row execute function public.enforce_team_module_permission();

-- Helper SQL para verificar se usuário atual tem acesso à aba Equipe
create or replace function public.has_team_access(target_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = target_org_id
      and om.user_id = auth.uid()
      and om.status = 'active'
      and (
        om.role = 'owner'
        or (om.role = 'admin' and coalesce((om.allowed_modules->>'team')::boolean, false) = true)
      )
  );
$$;

-- 3. Normalização + Índice Único de WhatsApp por Workspace em public.clients
update public.clients
set phone_canonical = public.normalize_phone_canonical(phone)
where phone is not null and trim(phone) <> '';

-- Deduplicar eventuais contatos ativos repetidos antes de criar índice único (preserva o mais antigo)
with ranked as (
  select id,
         row_number() over (partition by organization_id, phone_canonical order by created_at asc, id asc) as rn
  from public.clients
  where phone_canonical is not null and deleted_at is null
)
update public.clients c
set phone_canonical = null
from ranked r
where c.id = r.id and r.rn > 1;

drop index if exists public.idx_clients_workspace_phone_unique;
create unique index idx_clients_workspace_phone_unique
  on public.clients (organization_id, phone_canonical)
  where phone_canonical is not null and deleted_at is null;

-- 4. Solicitações de Transferência de Carteira
create table if not exists public.lead_transfer_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  from_owner_id uuid references auth.users(id) on delete set null,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reason text not null default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_lead_transfer_requests_org_status
  on public.lead_transfer_requests(organization_id, status, created_at desc);

alter table public.lead_transfer_requests enable row level security;
drop policy if exists "lead_transfer_requests_org_select" on public.lead_transfer_requests;
create policy "lead_transfer_requests_org_select" on public.lead_transfer_requests
  for select using (
    organization_id in (select public.user_org_ids())
    and (
      requested_by = auth.uid()
      or from_owner_id = auth.uid()
      or public.has_team_access(organization_id)
    )
  );

drop policy if exists "lead_transfer_requests_org_insert" on public.lead_transfer_requests;
create policy "lead_transfer_requests_org_insert" on public.lead_transfer_requests
  for insert with check (
    organization_id in (select public.user_org_ids())
    and requested_by = auth.uid()
  );

drop policy if exists "lead_transfer_requests_team_update" on public.lead_transfer_requests;
create policy "lead_transfer_requests_team_update" on public.lead_transfer_requests
  for update using (public.has_team_access(organization_id));

-- 5. Livro-Razão Imutável de Vendas (sales_ledger)
create table if not exists public.sales_ledger (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  deal_id uuid not null unique references public.crm_deals(id) on delete cascade,
  contact_id uuid references public.clients(id) on delete set null,
  seller_user_id uuid references auth.users(id) on delete set null,
  amount_cents bigint not null default 0,
  closed_at timestamptz not null default now(),
  audit_status text not null default 'verified' check (audit_status in ('verified', 'pending_review', 'disputed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sales_ledger_org_closed
  on public.sales_ledger(organization_id, closed_at desc);

alter table public.sales_ledger enable row level security;
drop policy if exists "sales_ledger_select" on public.sales_ledger;
create policy "sales_ledger_select" on public.sales_ledger
  for select using (
    public.has_team_access(organization_id)
    or (organization_id in (select public.user_org_ids()) and seller_user_id = auth.uid())
  );

drop policy if exists "sales_ledger_team_update" on public.sales_ledger;
create policy "sales_ledger_team_update" on public.sales_ledger
  for update using (public.has_team_access(organization_id));

-- Trigger automático em crm_deals para popular e proteger sales_ledger
create or replace function public.sync_crm_deal_to_sales_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Fechamento -> insere no sales_ledger (anti-duplicação via UNIQUE deal_id)
  if new.status = 'won' and (tg_op = 'INSERT' or old.status <> 'won') then
    insert into public.sales_ledger (
      organization_id,
      deal_id,
      seller_user_id,
      amount_cents,
      closed_at,
      audit_status
    )
    values (
      new.organization_id,
      new.id,
      new.owner_id,
      greatest(0, coalesce(new.amount_cents, 0)),
      now(),
      'verified'
    )
    on conflict (deal_id) do nothing;
  end if;

  -- Se um negócio já fechado for reaberto ou perdido, sinaliza para revisão do gestor
  if tg_op = 'UPDATE' and old.status = 'won' and new.status <> 'won' then
    update public.sales_ledger
    set audit_status = 'disputed',
        review_note = coalesce(review_note, 'Negócio reaberto ou alterado após fechamento')
    where deal_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_crm_deals_sales_ledger on public.crm_deals;
create trigger trg_crm_deals_sales_ledger
  after insert or update on public.crm_deals
  for each row execute function public.sync_crm_deal_to_sales_ledger();

-- Trava pós-fechamento e obrigatoriedade de loss_reason em crm_deals
create or replace function public.guard_crm_deals_antifraud()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_manager boolean := false;
begin
  if new.status = 'lost' and coalesce(trim(new.loss_reason), '') = '' then
    if v_uid is not null then
      raise exception 'loss_reason é obrigatório ao marcar negócio como perdido';
    end if;
  end if;

  if tg_op = 'UPDATE' and old.status = 'won' and v_uid is not null then
    v_is_manager := public.has_org_role(old.organization_id, array['owner', 'admin']);
    if not v_is_manager then
      if new.amount_cents <> old.amount_cents
         or new.won_at is distinct from old.won_at
         or new.owner_id is distinct from old.owner_id then
        raise exception 'Apenas owner ou admin podem alterar valor, data ou responsável de um negócio fechado';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_crm_deals_antifraud on public.crm_deals;
create trigger trg_crm_deals_antifraud
  before update on public.crm_deals
  for each row execute function public.guard_crm_deals_antifraud();

-- 6. Bloqueio de Auto-Lead (Anti-Simulação) em public.clients
create or replace function public.prevent_self_lead_contact()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_email text;
  v_conflict boolean := false;
begin
  v_phone := public.normalize_phone_canonical(coalesce(new.phone_canonical, new.phone));
  if v_phone is not null then
    new.phone_canonical := v_phone;
  end if;
  v_email := nullif(lower(trim(coalesce(new.email_canonical, new.email))), '');
  if v_email is not null then
    new.email_canonical := v_email;
  end if;

  if auth.uid() is not null and new.deleted_at is null then
    select exists (
      select 1
      from public.organization_members om
      join public.profiles p on p.id = om.user_id
      where om.organization_id = new.organization_id
        and om.status = 'active'
        and (
          (v_phone is not null and p.phone_canonical = v_phone)
          or (v_email is not null and lower(trim(p.email)) = v_email)
        )
    ) into v_conflict;

    if v_conflict then
      raise exception 'SELF_LEAD_BLOCKED: Não é permitido cadastrar telefone ou e-mail de membro da própria equipe como lead/cliente';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_self_lead_contact on public.clients;
create trigger trg_prevent_self_lead_contact
  before insert or update on public.clients
  for each row execute function public.prevent_self_lead_contact();

-- 7. Bloqueio de DELETE para membros comuns (apenas owner/admin podem deletar; nunca em sales_ledger)
create or replace function public.prevent_non_manager_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if tg_table_name = 'sales_ledger' then
      raise exception 'Registros de sales_ledger são imutáveis e não podem ser excluídos';
    end if;
    if not public.has_org_role(old.organization_id, array['owner', 'admin']) then
      raise exception 'Membros comuns não podem excluir registros diretamente';
    end if;
  end if;
  return old;
end;
$$;

drop trigger if exists trg_prevent_delete_clients on public.clients;
create trigger trg_prevent_delete_clients
  before delete on public.clients
  for each row execute function public.prevent_non_manager_delete();

drop trigger if exists trg_prevent_delete_deals on public.crm_deals;
create trigger trg_prevent_delete_deals
  before delete on public.crm_deals
  for each row execute function public.prevent_non_manager_delete();

drop trigger if exists trg_prevent_delete_wpp_messages on public.whatsapp_messages;
create trigger trg_prevent_delete_wpp_messages
  before delete on public.whatsapp_messages
  for each row execute function public.prevent_non_manager_delete();

drop trigger if exists trg_prevent_delete_sales_ledger on public.sales_ledger;
create trigger trg_prevent_delete_sales_ledger
  before delete on public.sales_ledger
  for each row execute function public.prevent_non_manager_delete();

-- 8. Log de Auditoria Imutável (workspace_audit_logs - append-only)
create table if not exists public.workspace_audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action_type text not null,
  entity_type text not null,
  entity_id uuid,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_workspace_audit_logs_org_created
  on public.workspace_audit_logs(organization_id, created_at desc);

alter table public.workspace_audit_logs enable row level security;
drop policy if exists "workspace_audit_logs_team_select" on public.workspace_audit_logs;
create policy "workspace_audit_logs_team_select" on public.workspace_audit_logs
  for select using (public.has_team_access(organization_id));

-- Bloquear UPDATE e DELETE em workspace_audit_logs para todos
create or replace function public.block_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'workspace_audit_logs é append-only e não permite UPDATE ou DELETE';
end;
$$;

drop trigger if exists trg_block_audit_log_mutation on public.workspace_audit_logs;
create trigger trg_block_audit_log_mutation
  before update or delete on public.workspace_audit_logs
  for each row execute function public.block_audit_log_mutation();

create or replace function public.record_workspace_audit_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_entity_id uuid;
begin
  v_org_id := coalesce(new.organization_id, old.organization_id);
  v_entity_id := coalesce(new.id, old.id);

  insert into public.workspace_audit_logs (
    organization_id,
    actor_user_id,
    action_type,
    entity_type,
    entity_id,
    old_data,
    new_data
  )
  values (
    v_org_id,
    auth.uid(),
    tg_op,
    tg_table_name,
    v_entity_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_audit_crm_deals on public.crm_deals;
create trigger trg_audit_crm_deals
  after insert or update or delete on public.crm_deals
  for each row execute function public.record_workspace_audit_log();

drop trigger if exists trg_audit_clients on public.clients;
create trigger trg_audit_clients
  after insert or update or delete on public.clients
  for each row execute function public.record_workspace_audit_log();

drop trigger if exists trg_audit_sales_ledger on public.sales_ledger;
create trigger trg_audit_sales_ledger
  after insert or update on public.sales_ledger
  for each row execute function public.record_workspace_audit_log();

drop trigger if exists trg_audit_org_members on public.organization_members;
create trigger trg_audit_org_members
  after insert or update or delete on public.organization_members
  for each row execute function public.record_workspace_audit_log();
