-- ============================================================================
-- SUMIOS — MIGRATION 018: HARDENING DE RLS, CASCATAS NÃO-DESTRUTIVAS & LEDGER
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- ============================================================================

-- 1. Adicionar data_scope ('all' | 'own') em organization_members
alter table if exists public.organization_members
  add column if not exists data_scope text not null default 'all';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'organization_members_data_scope_check'
  ) then
    alter table public.organization_members
      add constraint organization_members_data_scope_check
      check (data_scope in ('all', 'own'));
  end if;
end $$;

-- 2. Proteger Foreign Keys contra cascata destrutiva
-- 2a. crm_deals.lead_id -> ON DELETE SET NULL (nunca apagar deal/ledger ao arquivar/remover lead)
do $$
declare
  v_con text;
begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='crm_deals') then
    alter table public.crm_deals alter column lead_id drop not null;
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.crm_deals'::regclass
        and contype = 'f'
        and confrelid = 'public.leads'::regclass
    loop
      execute format('alter table public.crm_deals drop constraint if exists %I', v_con);
    end loop;
    alter table public.crm_deals
      add constraint crm_deals_lead_org_fkey
      foreign key (lead_id, organization_id) references public.leads(id, organization_id)
      on delete set null;
  end if;
end $$;

-- 2b. sales_ledger.deal_id -> ON DELETE RESTRICT (livro-razão nunca pode ser apagado em cascata)
do $$
declare
  v_con text;
begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='sales_ledger') then
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.sales_ledger'::regclass
        and contype = 'f'
        and confrelid = 'public.crm_deals'::regclass
    loop
      execute format('alter table public.sales_ledger drop constraint if exists %I', v_con);
    end loop;
    alter table public.sales_ledger
      add constraint sales_ledger_deal_id_fkey
      foreign key (deal_id) references public.crm_deals(id)
      on delete restrict;
  end if;
end $$;

-- 2c. whatsapp_connections.user_id e workspace_kv.user_id -> ON DELETE SET NULL
do $$
declare
  v_con text;
begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='whatsapp_connections') then
    alter table public.whatsapp_connections alter column user_id drop not null;
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.whatsapp_connections'::regclass
        and contype = 'f'
        and confrelid = 'auth.users'::regclass
    loop
      execute format('alter table public.whatsapp_connections drop constraint if exists %I', v_con);
    end loop;
    alter table public.whatsapp_connections
      add constraint whatsapp_connections_user_id_fkey
      foreign key (user_id) references auth.users(id)
      on delete set null;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='workspace_kv') then
    for v_con in
      select conname from pg_constraint
      where conrelid = 'public.workspace_kv'::regclass
        and contype = 'f'
        and confrelid = 'auth.users'::regclass
    loop
      execute format('alter table public.workspace_kv drop constraint if exists %I', v_con);
    end loop;
    alter table public.workspace_kv
      add constraint workspace_kv_user_id_fkey
      foreign key (user_id) references auth.users(id)
      on delete no action;
  end if;
end $$;

-- 3. Habilitar RLS + Policies ativas por organization_id nas tabelas que estavam sem RLS
do $$
declare
  v_tbl text;
  v_crm_tables text[] := array[
    'crm_companies',
    'crm_custom_field_definitions',
    'crm_activities',
    'crm_timeline_events',
    'client_audit_logs'
  ];
begin
  foreach v_tbl in array v_crm_tables loop
    if exists (select 1 from information_schema.tables where table_schema='public' and table_name=v_tbl) then
      execute format('alter table public.%I enable row level security', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_select', v_tbl);
      execute format(
        'create policy %I on public.%I for select using (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_select', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_insert', v_tbl);
      execute format(
        'create policy %I on public.%I for insert with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_insert', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_update', v_tbl);
      execute format(
        'create policy %I on public.%I for update using (organization_id in (select public.user_org_ids())) with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_update', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_delete_admin', v_tbl);
      execute format(
        'create policy %I on public.%I for delete using (public.has_org_role(organization_id, array[''owner'', ''admin'']))',
        v_tbl || '_org_delete_admin', v_tbl
      );
    end if;
  end loop;
end $$;

-- 3b. Tabelas de E-mail (009_email_crm.sql): adicionar organization_id em email_thread_labels e habilitar RLS em todas
do $$
declare
  v_tbl text;
  v_email_tables text[] := array[
    'email_accounts',
    'email_threads',
    'email_messages',
    'email_attachments',
    'email_labels',
    'email_thread_labels',
    'email_templates',
    'email_signatures',
    'blocked_senders',
    'email_tracking_events'
  ];
begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='email_thread_labels') then
    alter table public.email_thread_labels
      add column if not exists organization_id uuid references public.organizations(id) on delete cascade;
    update public.email_thread_labels etl
    set organization_id = et.organization_id
    from public.email_threads et
    where etl.thread_id = et.id and etl.organization_id is null;
  end if;

  foreach v_tbl in array v_email_tables loop
    if exists (select 1 from information_schema.tables where table_schema='public' and table_name=v_tbl) then
      execute format('alter table public.%I enable row level security', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_select', v_tbl);
      execute format(
        'create policy %I on public.%I for select using (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_select', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_insert', v_tbl);
      execute format(
        'create policy %I on public.%I for insert with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_insert', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_update', v_tbl);
      execute format(
        'create policy %I on public.%I for update using (organization_id in (select public.user_org_ids())) with check (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_update', v_tbl
      );
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_delete_admin', v_tbl);
      execute format(
        'create policy %I on public.%I for delete using (public.has_org_role(organization_id, array[''owner'', ''admin'']))',
        v_tbl || '_org_delete_admin', v_tbl
      );
    end if;
  end loop;
end $$;

-- 4. Restringir DELETE apenas a owner/admin ativos e exigir status = 'active' nas tabelas operacionais
do $$
declare
  v_tbl text;
  v_org_tables text[] := array[
    'workspace_kv',
    'funnel_stages',
    'whatsapp_connections',
    'email_connections',
    'availability_rules',
    'calendar_waitlist',
    'crm_deals',
    'monthly_goals',
    'deal_stage_history',
    'monthly_report_snapshots',
    'project_milestones',
    'project_tasks',
    'project_status_history',
    'project_templates',
    'project_links',
    'project_attachments',
    'project_billing_items',
    'project_notes'
  ];
begin
  foreach v_tbl in array v_org_tables loop
    if exists (select 1 from information_schema.tables where table_schema='public' and table_name=v_tbl) then
      -- Remover policies antigas permissivas (FOR ALL / sem status='active')
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_policy', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_access', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_manage', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_select', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_insert', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_update', v_tbl);
      execute format('drop policy if exists %I on public.%I', v_tbl || '_org_delete_admin', v_tbl);

      execute format(
        'create policy %I on public.%I for select using (organization_id in (select public.user_org_ids()))',
        v_tbl || '_org_select', v_tbl
      );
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

-- 4b. Atualizar policies de storage.objects (sumios-docs) para usar 'sales' e status = 'active'
drop policy if exists "sumios_docs_org_write" on storage.objects;
create policy "sumios_docs_org_write" on storage.objects
  for insert with check (
    bucket_id = 'sumios-docs'
    and public.has_org_role((split_part(name, '/', 1))::uuid, array['owner', 'admin', 'sales'])
  );

drop policy if exists "sumios_docs_org_delete" on storage.objects;
create policy "sumios_docs_org_delete" on storage.objects
  for delete using (
    bucket_id = 'sumios-docs'
    and public.has_org_role((split_part(name, '/', 1))::uuid, array['owner', 'admin'])
  );

-- 5. Corrigir triggers de sales_ledger e trava antifraude em crm_deals
create or replace function public.sync_crm_deal_to_sales_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Fechamento, re-fechamento ou alteração de valor/vendedor por gestor em negócio já ganho
  if new.status = 'won' and (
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
      if new.status <> 'won'
         or new.amount_cents <> old.amount_cents
         or new.won_at is distinct from old.won_at
         or new.owner_id is distinct from old.owner_id then
        raise exception 'Apenas owner ou admin podem reabrir ou alterar valor, data ou responsável de um negócio fechado';
      end if;
    end if;
  end if;

  return new;
end;
$$;
