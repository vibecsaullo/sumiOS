-- ============================================================================
-- SUMIOS — FASE 1: AGENDA DE CRM PROFISSIONAL (UTC, ANTI-CONFLITO, EXPEDIENTE, WAITLIST)
-- ============================================================================

-- 1. EXPANSÃO DE public.calendar_events (preservando registros existentes)
alter table public.calendar_events
  add column if not exists start_at timestamptz,
  add column if not exists end_at timestamptz,
  add column if not exists kind text not null default 'appointment' check (kind in ('appointment', 'block')),
  add column if not exists status text not null default 'scheduled' check (status in ('scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'no_show')),
  add column if not exists category text not null default 'Reunião',
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists owner_name text not null default '',
  add column if not exists lead_id uuid,
  add column if not exists deal_id uuid,
  add column if not exists series_id uuid,
  add column if not exists session_number integer,
  add column if not exists total_sessions integer,
  add column if not exists reminder_at timestamptz,
  add column if not exists reminder_status text not null default 'none' check (reminder_status in ('none', 'pending', 'sent', 'cancelled'));

-- Backfill seguro de start_at / end_at (UTC) para registros legados que só têm event_date + event_time
update public.calendar_events
set
  start_at = coalesce(
    start_at,
    ((event_date::text || ' ' || coalesce(nullif(event_time, ''), '09:00') || ':00')::timestamp at time zone 'America/Sao_Paulo')
  ),
  end_at = coalesce(
    end_at,
    ((event_date::text || ' ' || coalesce(nullif(event_time, ''), '09:00') || ':00')::timestamp at time zone 'America/Sao_Paulo') + interval '60 minutes'
  ),
  status = case when completed then 'completed' else status end
where start_at is null or end_at is null;

-- Índices para consulta por janela visível e checagem rápida anti-conflito
create index if not exists idx_calendar_events_window
  on public.calendar_events(organization_id, start_at, end_at);

create index if not exists idx_calendar_events_owner_window
  on public.calendar_events(organization_id, owner_id, start_at, end_at);

create index if not exists idx_calendar_events_series
  on public.calendar_events(organization_id, series_id)
  where series_id is not null;

-- 2. REGRAS DE DISPONIBILIDADE / EXPEDIENTE (availability_rules)
create table if not exists public.availability_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  day_of_week integer not null check (day_of_week between 0 and 6),
  start_time text not null default '09:00',
  end_time text not null default '18:00',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, owner_id, day_of_week)
);

create index if not exists idx_availability_rules_org_owner
  on public.availability_rules(organization_id, owner_id);

-- 3. LISTA DE ESPERA (calendar_waitlist)
create table if not exists public.calendar_waitlist (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid,
  client_name text not null,
  contact_phone text not null default '',
  preferred_owner_id uuid references auth.users(id) on delete set null,
  preferred_owner_name text not null default '',
  category text not null default 'Reunião',
  desired_window text not null default 'Qualquer horário',
  notes text not null default '',
  status text not null default 'waiting' check (status in ('waiting', 'scheduled', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_calendar_waitlist_org_status
  on public.calendar_waitlist(organization_id, status);

-- 4. RLS MULTI-TENANT PARA AS NOVAS TABELAS
alter table public.availability_rules enable row level security;
alter table public.calendar_waitlist enable row level security;

drop policy if exists "availability_rules_org_policy" on public.availability_rules;
create policy "availability_rules_org_policy" on public.availability_rules
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = availability_rules.organization_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "calendar_waitlist_org_policy" on public.calendar_waitlist;
create policy "calendar_waitlist_org_policy" on public.calendar_waitlist
  for all using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = calendar_waitlist.organization_id
        and m.user_id = auth.uid()
    )
  );
