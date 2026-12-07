-- ============================================================================
-- SUMIOS — MIGRATION 020: COLUNAS COMPLETAS DA FICHA DO LEAD EM public.leads
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- ============================================================================

alter table if exists public.leads
  add column if not exists email text,
  add column if not exists phone_ddi text,
  add column if not exists role_title text,
  add column if not exists linkedin_url text,
  add column if not exists company_id text,
  add column if not exists company_name text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists entry_form text,
  add column if not exists timezone text,
  add column if not exists temperature text,
  add column if not exists lead_score integer,
  add column if not exists next_step text,
  add column if not exists next_step_at timestamptz,
  add column if not exists funnel_name text,
  add column if not exists loss_notes text,
  add column if not exists tags jsonb not null default '[]'::jsonb,
  add column if not exists custom_fields jsonb not null default '{}'::jsonb,
  add column if not exists opt_out boolean not null default false,
  add column if not exists whatsapp_opt_in boolean not null default true,
  add column if not exists email_opt_in boolean not null default true;
