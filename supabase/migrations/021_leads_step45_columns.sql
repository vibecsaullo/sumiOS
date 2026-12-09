-- ============================================================================
-- SUMIOS — MIGRATION 021: COLUNAS PASSO 4/5 DE LEADS & SOFT DELETE DE COLUNAS
-- ZERO DELETE, ZERO TRUNCATE, ZERO DROP DE DADOS.
-- ============================================================================

alter table if exists public.leads
  add column if not exists diagnostic_pain text,
  add column if not exists diagnostic_budget text,
  add column if not exists diagnostic_deadline text,
  add column if not exists discard_reason text,
  add column if not exists opt_in boolean not null default false,
  add column if not exists legal_basis text,
  add column if not exists consent_at timestamptz,
  add column if not exists do_not_disturb boolean not null default false;

alter table if exists public.lead_columns
  add column if not exists deleted_at timestamptz;
