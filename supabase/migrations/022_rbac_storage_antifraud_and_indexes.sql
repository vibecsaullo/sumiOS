-- ============================================================================
-- SUMIOS — MIGRATION 022: RBAC RLS, STORAGE BUCKET, ANTIFRAUDE & ÍNDICES
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- ============================================================================

-- 1. Helper para verificar se o usuário tem data_scope = 'own' (não-gestor)
create or replace function public.user_has_own_scope(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_org_id
      and om.user_id = auth.uid()
      and om.status = 'active'
      and om.role not in ('owner', 'admin')
      and om.data_scope = 'own'
  );
$$;

-- 2. Atualizar RLS das tabelas core (002, 003, 004) para usar roles atuais
-- ('owner', 'admin', 'sales', 'ops') via user_org_ids() e DELETE restrito a owner/admin
do $$
declare
  v_tbl text;
  v_legacy_tables text[] := array[
    'clients',
    'lead_columns',
    'leads',
    'projects',
    'project_deliverables',
    'invoices',
    'calendar_events',
    'contracts',
    'documents',
    'sop_categories',
    'sops',
    'whiteboards',
    'workspace_settings',
    'document_versions',
    'document_backups',
    'whatsapp_contacts',
    'whatsapp_contact_identities',
    'whatsapp_chats',
    'whatsapp_messages',
    'whatsapp_labels',
    'whatsapp_chat_labels'
  ];
begin
  foreach v_tbl in array v_legacy_tables loop
    if exists (select 1 from information_schema.tables where table_schema='public' and table_name=v_tbl) then
      -- Remover policies antigas que exigiam role legada 'member' ou eram FOR ALL
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_policy', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_access', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_manage', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_select', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_insert', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_update', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_delete', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_delete_admin', v_tbl);

      -- SELECT com suporte a data_scope = 'own' nas tabelas com carteira individual
      if v_tbl = 'leads' then
        execute format(
          'create policy %I on public.%I for select using (
            organization_id in (select public.user_org_ids())
            and (
              not public.user_has_own_scope(organization_id)
              or owner_id = auth.uid()
              or assigned_to = auth.uid()
              or (owner_id is null and assigned_to is null)
            )
          )',
          v_tbl || '_org_select', v_tbl
        );
      elsif v_tbl in ('clients', 'projects', 'whatsapp_chats') then
        execute format(
          'create policy %I on public.%I for select using (
            organization_id in (select public.user_org_ids())
            and (
              not public.user_has_own_scope(organization_id)
              or owner_id = auth.uid()
              or owner_id is null
            )
          )',
          v_tbl || '_org_select', v_tbl
        );
      else
        execute format(
          'create policy %I on public.%I for select using (organization_id in (select public.user_org_ids()))',
          v_tbl || '_org_select', v_tbl
        );
      end if;

      execute format(
        'create policy %I on public.%I for insert with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_insert', v_tbl
      );
      execute format(
        'create policy %I on public.%I for update using (organization_id in (select public.user_org_ids())) with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_update', v_tbl
      );
      execute format(
        'create policy %I on public.%I for delete using (public.has_org_role(organization_id, array[''owner'', ''admin'']))',
        v_tbl || '_org_delete_admin', v_tbl
      );
    end if;
  end loop;
end $$;

-- Reforçar data_scope = 'own' em crm_deals também
drop policy if exists "crm_deals_org_select" on public.crm_deals;
create policy "crm_deals_org_select" on public.crm_deals
  for select using (
    organization_id in (select public.user_org_ids())
    and (
      not public.user_has_own_scope(organization_id)
      or owner_id = auth.uid()
      or owner_id is null
    )
  );

-- 3. Corrigir policy de Storage para o bucket real 'sumios-documents' com guarda segura de UUID
drop policy if exists "sumios_docs_org_write" on storage.objects;
create policy "sumios_docs_org_write" on storage.objects
  for insert with check (
    bucket_id = 'sumios-documents'
    and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.has_org_role((split_part(name, '/', 1))::uuid, array['owner', 'admin', 'sales', 'ops'])
  );

drop policy if exists "sumios_docs_org_delete" on storage.objects;
create policy "sumios_docs_org_delete" on storage.objects
  for delete using (
    bucket_id = 'sumios-documents'
    and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.has_org_role((split_part(name, '/', 1))::uuid, array['owner', 'admin'])
  );

-- 4. Blindagem antifraude em crm_deals (BEFORE INSERT OR UPDATE) e sales_ledger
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

  if v_uid is not null then
    v_is_manager := public.has_org_role(coalesce(new.organization_id, old.organization_id), array['owner', 'admin']);

    if tg_op = 'INSERT' and new.status = 'won' and not v_is_manager then
      raise exception 'Apenas owner ou admin podem criar um negócio diretamente como fechado (won)';
    end if;

    if tg_op = 'UPDATE' and old.status = 'won' and not v_is_manager then
      if new.status <> 'won'
         or new.amount_cents <> old.amount_cents
         or new.won_at is distinct from old.won_at
         or new.owner_id is distinct from old.owner_id
         or new.deleted_at is distinct from old.deleted_at then
        raise exception 'Apenas owner ou admin podem reabrir, excluir ou alterar valor, data ou responsável de um negócio fechado';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_crm_deals_antifraud on public.crm_deals;
create trigger trg_crm_deals_antifraud
  before insert or update on public.crm_deals
  for each row execute function public.guard_crm_deals_antifraud();

create or replace function public.sync_crm_deal_to_sales_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'won' and new.deleted_at is null and (
    tg_op = 'INSERT'
    or old.status <> 'won'
    or new.amount_cents is distinct from old.amount_cents
    or new.owner_id is distinct from old.owner_id
    or new.won_at is distinct from old.won_at
  ) then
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
      coalesce(new.won_at, now()),
      'verified'
    )
    on conflict (deal_id) do update set
      seller_user_id = excluded.seller_user_id,
      amount_cents = excluded.amount_cents,
      closed_at = excluded.closed_at,
      audit_status = 'verified',
      review_note = case
        when public.sales_ledger.audit_status = 'disputed' then 'Negócio re-fechado e atualizado'
        else public.sales_ledger.review_note
      end;
  end if;

  if tg_op = 'UPDATE' and old.status = 'won' and (
    new.status <> 'won' or (old.deleted_at is null and new.deleted_at is not null)
  ) then
    update public.sales_ledger
    set audit_status = 'disputed',
        review_note = coalesce(review_note, 'Negócio reaberto, perdido ou arquivado após fechamento')
    where deal_id = new.id;
  end if;

  return new;
end;
$$;

create or replace function public.guard_sales_ledger_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null and not public.has_org_role(old.organization_id, array['owner', 'admin']) then
    if new.amount_cents is distinct from old.amount_cents
       or new.seller_user_id is distinct from old.seller_user_id
       or new.closed_at is distinct from old.closed_at then
      raise exception 'Apenas owner ou admin podem alterar valor, vendedor ou data no sales_ledger';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_sales_ledger_update on public.sales_ledger;
create trigger trg_guard_sales_ledger_update
  before update on public.sales_ledger
  for each row execute function public.guard_sales_ledger_update();

-- 5. Corrigir limpeza de phone_canonical/email_canonical em clients e aplicar anti-auto-lead em leads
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
  v_phone := public.normalize_phone_canonical(coalesce(nullif(trim(new.phone), ''), new.phone_canonical));
  new.phone_canonical := v_phone;

  v_email := nullif(lower(trim(coalesce(nullif(trim(new.email), ''), new.email_canonical))), '');
  new.email_canonical := v_email;

  if auth.uid() is not null and new.deleted_at is null then
    select exists (
      select 1
      from public.organization_members om
      join public.profiles p on p.id = om.user_id
      where om.organization_id = new.organization_id
        and om.status = 'active'
        and (
          (v_email is not null and lower(trim(coalesce(p.email, ''))) = v_email)
          or (v_phone is not null and public.normalize_phone_canonical(p.phone) = v_phone)
        )
    ) into v_conflict;

    if v_conflict then
      raise exception 'Não é permitido cadastrar o telefone ou e-mail de um membro da equipe como lead/cliente';
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.prevent_self_lead_on_leads()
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
  v_phone := public.normalize_phone_canonical(new.phone);
  v_email := nullif(lower(trim(coalesce(new.email, ''))), '');

  if auth.uid() is not null and new.deleted_at is null and (v_phone is not null or v_email is not null) then
    select exists (
      select 1
      from public.organization_members om
      join public.profiles p on p.id = om.user_id
      where om.organization_id = new.organization_id
        and om.status = 'active'
        and (
          (v_email is not null and lower(trim(coalesce(p.email, ''))) = v_email)
          or (v_phone is not null and public.normalize_phone_canonical(p.phone) = v_phone)
        )
    ) into v_conflict;

    if v_conflict then
      raise exception 'Não é permitido cadastrar o telefone ou e-mail de um membro da equipe como lead';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_leads_prevent_self_contact on public.leads;
create trigger trg_leads_prevent_self_contact
  before insert or update on public.leads
  for each row execute function public.prevent_self_lead_on_leads();

-- 6. Aplicar data_scope = 'own' dentro da RPC get_dashboard_bundle
create or replace function public.get_dashboard_bundle(
  p_org_id uuid,
  p_owner_id uuid default null,
  p_target_month text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month text := coalesce(nullif(p_target_month, ''), to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'));
  v_effective_owner_id uuid := p_owner_id;
  v_result jsonb;
begin
  if auth.uid() is not null then
    if not exists (
      select 1 from public.organization_members om
      where om.organization_id = p_org_id
        and om.user_id = auth.uid()
        and om.status = 'active'
    ) then
      raise exception 'Acesso negado ao workspace';
    end if;

    if public.user_has_own_scope(p_org_id) then
      v_effective_owner_id := auth.uid();
    end if;
  end if;

  select jsonb_build_object(
    'deals', coalesce((
      select jsonb_agg(row_to_json(d))
      from (
        select id, lead_id, owner_id, title, amount_cents, stage_name, stage_probability, status, won_at, lost_at, created_at, updated_at
        from public.crm_deals
        where organization_id = p_org_id
          and deleted_at is null
          and (v_effective_owner_id is null or owner_id = v_effective_owner_id)
      ) d
    ), '[]'::jsonb),
    'leads', coalesce((
      select jsonb_agg(row_to_json(l))
      from (
        select id, title, client_name, value, amount_cents, column_id, source, owner_id, assigned_to, lead_status, first_contact_at, won_at, lost_at, discarded_at, created_at, updated_at
        from public.leads
        where organization_id = p_org_id
          and deleted_at is null
          and (v_effective_owner_id is null or owner_id = v_effective_owner_id or assigned_to = v_effective_owner_id)
      ) l
    ), '[]'::jsonb),
    'lead_columns', coalesce((
      select jsonb_agg(row_to_json(c))
      from (
        select id, title, dot_color, sort_order, stage_probability
        from public.lead_columns
        where organization_id = p_org_id
          and deleted_at is null
        order by sort_order asc
      ) c
    ), '[]'::jsonb),
    'monthly_goals', coalesce((
      select jsonb_agg(row_to_json(g))
      from (
        select id, target_amount_cents, year_month, owner_id, pipeline_id
        from public.monthly_goals
        where organization_id = p_org_id
          and year_month = v_month
      ) g
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- 7. Índices compostos de performance (sem bloqueio e idempotentes)
create index if not exists idx_leads_org_assigned_to
  on public.leads (organization_id, assigned_to)
  where deleted_at is null;

create index if not exists idx_leads_org_status_created
  on public.leads (organization_id, lead_status, created_at desc)
  where deleted_at is null;

create index if not exists idx_crm_deals_org_stage_status
  on public.crm_deals (organization_id, stage_name, status)
  where deleted_at is null;

create index if not exists idx_projects_org_stage
  on public.projects (organization_id, stage_id)
  where deleted_at is null;

create index if not exists idx_project_tasks_org_status_due
  on public.project_tasks (organization_id, status, due_at)
  where deleted_at is null;

create index if not exists idx_wpp_chats_org_last_msg
  on public.whatsapp_chats (organization_id, last_message_at desc)
  where deleted_at is null;

create index if not exists idx_sales_ledger_org_audit_closed
  on public.sales_ledger (organization_id, audit_status, closed_at desc);

create index if not exists idx_calendar_events_org_status_start
  on public.calendar_events (organization_id, status, start_at);
