-- ============================================================================
-- SUMIOS — ISOLAMENTO 100% NÃO-DESTRUTIVO ENTRE WORKSPACES
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- Apenas vincula registros órfãos (organization_id IS NULL) ao workspace principal
-- e substitui políticas RLS legadas baseadas em user_id = auth.uid().
-- ============================================================================

-- 1. Vincular registros órfãos (WHERE organization_id IS NULL) ao workspace principal (mais antigo)
do $$
declare
  v_primary_org_id uuid;
begin
  select o.id into v_primary_org_id
  from public.organizations o
  order by o.created_at asc
  limit 1;

  if v_primary_org_id is not null then
    -- workspace_kv
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='workspace_kv' and column_name='organization_id') then
      update public.workspace_kv
      set organization_id = coalesce(
        (select om.organization_id from public.organization_members om where om.user_id = workspace_kv.user_id order by om.created_at asc limit 1),
        v_primary_org_id
      )
      where organization_id is null;
    end if;

    -- whatsapp_connections
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='whatsapp_connections' and column_name='organization_id') then
      update public.whatsapp_connections
      set organization_id = coalesce(
        (select om.organization_id from public.organization_members om where om.user_id = whatsapp_connections.user_id order by om.created_at asc limit 1),
        v_primary_org_id
      )
      where organization_id is null;
    end if;

    -- email_connections
    if exists (select 1 from information_schema.columns where table_schema='public' and table_name='email_connections' and column_name='organization_id') then
      update public.email_connections
      set organization_id = coalesce(
        (select om.organization_id from public.organization_members om where om.user_id = email_connections.user_id order by om.created_at asc limit 1),
        v_primary_org_id
      )
      where organization_id is null;
    end if;

    -- Tabelas operacionais
    update public.leads set organization_id = v_primary_org_id where organization_id is null;
    update public.clients set organization_id = v_primary_org_id where organization_id is null;
    update public.crm_deals set organization_id = v_primary_org_id where organization_id is null;
    update public.projects set organization_id = v_primary_org_id where organization_id is null;
    update public.calendar_events set organization_id = v_primary_org_id where organization_id is null;
  end if;
end $$;

-- 2. Remover políticas RLS legadas baseadas apenas em user_id = auth.uid()
--    e garantir políticas estritas verificando membro ativo em organization_members
drop policy if exists "Users can manage own workspace_kv" on public.workspace_kv;
drop policy if exists "workspace_kv_org_policy" on public.workspace_kv;
create policy "workspace_kv_org_policy" on public.workspace_kv
  for all using (organization_id in (select public.user_org_ids()))
  with check (organization_id in (select public.user_org_ids()));

drop policy if exists "Users can manage own email_connections" on public.email_connections;
drop policy if exists "email_connections_org_manage" on public.email_connections;
create policy "email_connections_org_manage" on public.email_connections
  for all using (organization_id in (select public.user_org_ids()))
  with check (organization_id in (select public.user_org_ids()));

drop policy if exists "Users can manage own whatsapp_connections" on public.whatsapp_connections;
drop policy if exists "whatsapp_connections_org_select" on public.whatsapp_connections;
drop policy if exists "whatsapp_connections_org_manage" on public.whatsapp_connections;
create policy "whatsapp_connections_org_select" on public.whatsapp_connections
  for select using (organization_id in (select public.user_org_ids()));
create policy "whatsapp_connections_org_manage" on public.whatsapp_connections
  for all using (organization_id in (select public.user_org_ids()))
  with check (organization_id in (select public.user_org_ids()));
