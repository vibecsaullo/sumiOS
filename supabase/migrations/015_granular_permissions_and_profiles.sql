-- ============================================================================
-- SUMIOS — PERFIS CANÔNICOS (EMAIL/TELEFONE) + PERMISSÕES GRANULARES (JSONB)
-- Migration aditiva e segura: protege integralmente os owners atuais.
-- ============================================================================

-- 1. Espelho público em profiles: email normalizado + phone_canonical único
alter table public.profiles
  add column if not exists phone_canonical text;

update public.profiles
set email = lower(trim(email))
where email is not null and email <> lower(trim(email));

create unique index if not exists idx_profiles_email_lower_unique
  on public.profiles (lower(trim(email)))
  where email is not null and trim(email) <> '';

create unique index if not exists idx_profiles_phone_canonical_unique
  on public.profiles (phone_canonical)
  where phone_canonical is not null and phone_canonical <> '';

-- 2. Atualizar trigger handle_new_user() para normalizar email e gravar phone_canonical
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_org_id uuid;
  v_slug text;
  v_name text;
  v_phone text;
begin
  v_phone := nullif(regexp_replace(coalesce(new.raw_user_meta_data->>'phone_canonical', ''), '\D', '', 'g'), '');

  insert into public.profiles (id, email, full_name, phone_canonical, onboarding_done)
  values (
    new.id,
    lower(trim(coalesce(new.email, ''))),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    v_phone,
    false
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name),
    phone_canonical = coalesce(excluded.phone_canonical, public.profiles.phone_canonical);

  v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'studio_name'), ''), 'Estúdio Principal');
  v_slug := 'org-' || replace(new.id::text, '-', '');

  insert into public.organizations (name, slug, created_by)
  values (v_name, v_slug, new.id)
  on conflict (slug) do update set name = excluded.name
  returning id into v_org_id;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_org_id, new.id, 'owner', 'active', new.id)
  on conflict (organization_id, user_id) do nothing;

  update public.profiles
  set default_organization_id = coalesce(default_organization_id, v_org_id)
  where id = new.id;

  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- 3. Coluna allowed_modules (JSONB) em organization_members e organization_invites
alter table public.organization_members
  add column if not exists allowed_modules jsonb not null default '{
    "dashboard": true,
    "finance": false,
    "reports": false,
    "funnel": true,
    "clients": true,
    "whatsapp": true,
    "email": true,
    "projects": true,
    "calendar": true,
    "team_settings": false
  }'::jsonb;

alter table public.organization_invites
  add column if not exists allowed_modules jsonb not null default '{
    "dashboard": true,
    "finance": false,
    "reports": false,
    "funnel": true,
    "clients": true,
    "whatsapp": true,
    "email": true,
    "projects": true,
    "calendar": true,
    "team_settings": false
  }'::jsonb;

-- Proteger 100% dos owners atuais com todos os módulos habilitados
update public.organization_members
set allowed_modules = '{
  "dashboard": true,
  "finance": true,
  "reports": true,
  "funnel": true,
  "clients": true,
  "whatsapp": true,
  "email": true,
  "projects": true,
  "calendar": true,
  "team_settings": true
}'::jsonb
where role = 'owner';

-- Popular padrões coerentes para admins existentes
update public.organization_members
set allowed_modules = '{
  "dashboard": true,
  "finance": true,
  "reports": true,
  "funnel": true,
  "clients": true,
  "whatsapp": true,
  "email": true,
  "projects": true,
  "calendar": true,
  "team_settings": true
}'::jsonb
where role = 'admin';
