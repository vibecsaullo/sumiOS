-- ============================================================================
-- Migration 012: Suporte a Tarefas no Calendário (kind = 'task')
-- ============================================================================

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.calendar_events'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%kind%';

  if c_name is not null then
    execute format('alter table public.calendar_events drop constraint %I', c_name);
  end if;

  alter table public.calendar_events
    add constraint calendar_events_kind_check
    check (kind in ('appointment', 'block', 'task'));
end $$;
