-- ============================================================================
-- SUMIOS — FASE 1 WHATSAPP: IDENTIDADE, IDEMPOTÊNCIA, SOFT DELETE E SANEAMENTO
-- ============================================================================

-- 1. Evoluir whatsapp_connections (Gap Recovery + segurança de webhook)
alter table public.whatsapp_connections
  add column if not exists last_message_timestamp bigint not null default 0,
  add column if not exists webhook_secret text;

-- 2. Evoluir whatsapp_contacts (normalização BR, @lid, hierarquia de nome e TTL avatar)
alter table public.whatsapp_contacts
  add column if not exists phone_canonical text,
  add column if not exists whatsapp_jid text,
  add column if not exists whatsapp_lid text,
  add column if not exists verified_name text,
  add column if not exists avatar_status text not null default 'none'
    check (avatar_status in ('ok', 'private', 'none')),
  add column if not exists avatar_checked_at timestamptz,
  add column if not exists deleted_at timestamptz;

create index if not exists idx_wpp_contacts_phone_canonical
  on public.whatsapp_contacts(connection_id, phone_canonical)
  where phone_canonical is not null;

create index if not exists idx_wpp_contacts_lid
  on public.whatsapp_contacts(connection_id, whatsapp_lid)
  where whatsapp_lid is not null;

-- 3. Evoluir whatsapp_chats (dono, bloqueio, direção da última msg, vínculo com lead)
alter table public.whatsapp_chats
  add column if not exists owner_id uuid references auth.users(id) on delete set null,
  add column if not exists is_blocked boolean not null default false,
  add column if not exists last_message_direction text not null default 'in'
    check (last_message_direction in ('in', 'out')),
  add column if not exists lead_id uuid;

-- 4. Evoluir whatsapp_messages (idempotência client_temp_id, reações, edição, mídia, notas internas)
alter table public.whatsapp_messages
  add column if not exists client_temp_id text,
  add column if not exists reactions jsonb not null default '{}'::jsonb,
  add column if not exists is_edited boolean not null default false,
  add column if not exists reply_to_message_id uuid,
  add column if not exists media_mime_type text,
  add column if not exists media_size bigint,
  add column if not exists duration_seconds integer,
  add column if not exists message_kind text not null default 'message'
    check (message_kind in ('message', 'internal_note')),
  add column if not exists message_timestamp bigint not null default 0;

create unique index if not exists uq_wpp_messages_conn_client_temp
  on public.whatsapp_messages(connection_id, client_temp_id)
  where client_temp_id is not null;

create index if not exists idx_wpp_messages_chat_ts
  on public.whatsapp_messages(chat_id, deleted_at, message_timestamp asc, created_at asc);

create index if not exists idx_wpp_messages_text_search
  on public.whatsapp_messages
  using gin (to_tsvector('portuguese', coalesce(text, '')));

-- 5. Backfill de campos canônicos em contatos e timestamps de mensagens
update public.whatsapp_contacts
set
  whatsapp_jid = coalesce(
    whatsapp_jid,
    case when canonical_jid like '%@s.whatsapp.net' then canonical_jid else null end
  ),
  whatsapp_lid = coalesce(
    whatsapp_lid,
    case when canonical_jid like '%@lid' then canonical_jid else null end
  ),
  phone_canonical = coalesce(
    phone_canonical,
    nullif(regexp_replace(coalesce(phone_e164, split_part(canonical_jid, '@', 1)), '\D', '', 'g'), '')
  ),
  avatar_status = case
    when coalesce(avatar_url, '') <> '' then 'ok'
    else coalesce(avatar_status, 'none')
  end
where whatsapp_jid is null
   or phone_canonical is null
   or (canonical_jid like '%@lid' and whatsapp_lid is null);

update public.whatsapp_messages
set message_timestamp = floor(extract(epoch from sent_at))::bigint
where message_timestamp = 0 and sent_at is not null;

-- 6. Saneamento seguro: unificar conversas duplicadas (9º dígito BR) na mesma conexão
do $$
declare
  rec record;
  v_winner_contact_id uuid;
  v_winner_chat_id uuid;
  v_dup_contact_id uuid;
  v_dup_chat_id uuid;
begin
  -- Agrupa contatos BR (55 + DDD + 8 últimos dígitos) com mais de 1 registro na mesma conexão
  for rec in
    select
      connection_id,
      '55' || substr(phone_canonical, 3, 2) || right(phone_canonical, 8) as br_core,
      array_agg(
        id order by
          (case when canonical_jid like '%@s.whatsapp.net' then 0 else 1 end),
          (case when coalesce(crm_name, '') <> '' then 0 else 1 end),
          updated_at desc
      ) as contact_ids
    from public.whatsapp_contacts
    where is_group = false
      and deleted_at is null
      and phone_canonical ~ '^55\d{10,11}$'
    group by connection_id, '55' || substr(phone_canonical, 3, 2) || right(phone_canonical, 8)
    having count(*) > 1
  loop
    v_winner_contact_id := rec.contact_ids[1];

    select id into v_winner_chat_id
    from public.whatsapp_chats
    where connection_id = rec.connection_id
      and contact_id = v_winner_contact_id
      and deleted_at is null
    limit 1;

    for i in 2 .. array_length(rec.contact_ids, 1) loop
      v_dup_contact_id := rec.contact_ids[i];

      -- Preservar crm_name / verified_name / whatsapp_lid / avatar_url se o vencedor não tiver
      update public.whatsapp_contacts w
      set
        crm_name = coalesce(nullif(w.crm_name, ''), nullif(d.crm_name, '')),
        verified_name = coalesce(nullif(w.verified_name, ''), nullif(d.verified_name, '')),
        wa_push_name = coalesce(nullif(w.wa_push_name, ''), nullif(d.wa_push_name, '')),
        whatsapp_lid = coalesce(w.whatsapp_lid, d.whatsapp_lid),
        avatar_url = coalesce(nullif(w.avatar_url, ''), nullif(d.avatar_url, ''))
      from public.whatsapp_contacts d
      where w.id = v_winner_contact_id
        and d.id = v_dup_contact_id;

      -- Mover identidades que não colidem
      update public.whatsapp_contact_identities
      set contact_id = v_winner_contact_id
      where connection_id = rec.connection_id
        and contact_id = v_dup_contact_id;

      select id into v_dup_chat_id
      from public.whatsapp_chats
      where connection_id = rec.connection_id
        and contact_id = v_dup_contact_id
        and deleted_at is null
      limit 1;

      if v_dup_chat_id is not null and v_winner_chat_id is not null and v_dup_chat_id <> v_winner_chat_id then
        -- Mover mensagens para o chat vencedor
        update public.whatsapp_messages
        set chat_id = v_winner_chat_id
        where chat_id = v_dup_chat_id;

        -- Mover etiquetas sem duplicar
        insert into public.whatsapp_chat_labels (organization_id, chat_id, label_id)
        select organization_id, v_winner_chat_id, label_id
        from public.whatsapp_chat_labels
        where chat_id = v_dup_chat_id
        on conflict (chat_id, label_id) do nothing;

        -- Soft delete no chat duplicado
        update public.whatsapp_chats
        set deleted_at = now()
        where id = v_dup_chat_id;
      end if;

      update public.whatsapp_contacts
      set deleted_at = now()
      where id = v_dup_contact_id;
    end loop;
  end loop;
end $$;
