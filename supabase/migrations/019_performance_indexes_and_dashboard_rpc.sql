-- ============================================================================
-- SUMIOS — MIGRATION 019: ÍNDICES COMPOSTOS DE PERFORMANCE & RPC DASHBOARD
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- ============================================================================

-- 1. Índices compostos para RLS (user_org_ids / has_org_role) e filtros multi-tenant
create index if not exists idx_org_members_user_org_status
  on public.organization_members (user_id, organization_id, status);

create index if not exists idx_crm_deals_org_owner_status_created
  on public.crm_deals (organization_id, owner_id, status, created_at desc)
  where deleted_at is null;

create index if not exists idx_sales_ledger_org_seller_closed
  on public.sales_ledger (organization_id, seller_user_id, closed_at desc);

create index if not exists idx_project_billing_org_due_status
  on public.project_billing_items (organization_id, due_date, status)
  where deleted_at is null;

create index if not exists idx_wpp_chats_org_owner_msg
  on public.whatsapp_chats (organization_id, owner_id, last_message_at desc)
  where deleted_at is null;

create index if not exists idx_wpp_messages_org_chat_sent
  on public.whatsapp_messages (organization_id, chat_id, sent_at desc)
  where deleted_at is null;

-- 2. RPC consolidada get_dashboard_bundle para reduzir round-trips no Dashboard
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
  v_result jsonb;
begin
  -- Se chamado via client autenticado, exige vínculo ativo no workspace
  if auth.uid() is not null and not exists (
    select 1 from public.organization_members om
    where om.organization_id = p_org_id
      and om.user_id = auth.uid()
      and om.status = 'active'
  ) then
    raise exception 'Acesso negado ao workspace';
  end if;

  select jsonb_build_object(
    'deals', coalesce((
      select jsonb_agg(row_to_json(d))
      from (
        select id, lead_id, owner_id, title, amount_cents, stage_name, stage_probability, status, won_at, lost_at, created_at, updated_at
        from public.crm_deals
        where organization_id = p_org_id
          and deleted_at is null
          and (p_owner_id is null or owner_id = p_owner_id)
      ) d
    ), '[]'::jsonb),
    'leads', coalesce((
      select jsonb_agg(row_to_json(l))
      from (
        select id, title, client_name, value, amount_cents, column_id, source, owner_id, assigned_to, lead_status, first_contact_at, won_at, lost_at, discarded_at, created_at, updated_at
        from public.leads
        where organization_id = p_org_id
          and deleted_at is null
          and (p_owner_id is null or owner_id = p_owner_id or assigned_to = p_owner_id)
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
