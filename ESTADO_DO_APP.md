# ESTADO_DO_APP.md — Oly / SumiOS (CRM SaaS)

> **Documento de referência viva do projeto.**
> Consulte este arquivo antes de qualquer alteração para preservar fluxos críticos, regras multi-tenant, RBAC e integrações existentes.

---

## 1. Tudo que Já Funciona Hoje no CRM

### 1.1. App Shell, Autenticação, Multi-Tenancy & RBAC
- **Layout & Navegação (`components/layout/app-shell.tsx`, `sidebar-dock.tsx`, `top-navbar.tsx`, `dynamic-calendar-pill.tsx`):**
  - Sidebar responsiva com prefetch no hover, indicador de status do WhatsApp (via `lib/whatsapp/status-store.ts`), pílula dinâmica de calendário/próximos compromissos, busca global e menu de perfil com troca de workspace (`switchWorkspace`).
  - Modo Privacidade (`olhinho` via `PrivacyProvider` / `maskCurrency()`) aplicado em Dashboard, Financeiro, Relatórios, Estúdio, Clientes e Ficha 360°.
  - `MotionRoot` com `<LazyMotion features={domAnimation}>`, `ScrollReveal` com `amount: "some"` + fallback de segurança e **zero animações** dentro de `/whatsapp` e `/email`.
- **Autenticação & Workspaces (`components/auth/auth-workspace-provider.tsx`, `lib/supabase/org.ts`, `lib/auth/rbac.ts`):**
  - Login (`/login`), Cadastro (`/cadastro`), Recuperação de Senha (`/recuperar-senha`) e Onboarding (`/onboarding`).
  - Multi-tenancy por `organization_id` (`organizations` + `organization_members` + `organization_invites`).
  - Troca hermética de workspace (`switchWorkspace`) cancelando timers pendentes, limpando `localStorage` relacional, `sessionStorage`, SWR cache (`lib/cache/org-swr-cache.ts`) e reinscrevendo canais Realtime filtrados por `organization_id`.
  - Papéis (`owner`, `admin`, `sales`, `ops`), permissões granulares por módulo (`allowedModules`) e escopo de dados (`dataScope: 'all' | 'own'`) validados tanto na UI quanto nas rotas `/api/**` via `requireOrgContext()` / `requireModuleOrgContext()`.

### 1.2. Dashboard Inicial (`/`, `app/page.tsx`, `lib/dashboard/summary-service.ts`)
- **Bento Financeiro & Resumo do Mês:** faturamento fechado, meta mensal editável, pipeline aberto, previsão ponderada, recebíveis do mês, mapa de calor diário (`FinancePeriodCalendar` com fuso `America/Sao_Paulo` e destaque de Hoje), seletor de modo (`mês` vs `6 meses`) e filtro por responsável.
- **Leads & Funil:** contagem por etapa, conversão, canais de aquisição, gargalos (sem primeiro contato / parados) e gráfico de performance.
- **Caixa de Atenção:** mensagens não lidas do WhatsApp (com tempo de espera), e-mails não lidos / follow-ups pendentes e tarefas do dia.
- **Projetos Ativos:** resumo de projetos do Estúdio com barra de progresso e valores mascaráveis.
- **Realtime:** assinatura filtrada por `organization_id` nas tabelas `calendar_events`, `whatsapp_chats`, `email_threads`, `crm_deals`, `leads`, `lead_columns`, `projects` e `project_tasks`.

### 1.3. CRM, Funil de Leads & Relatórios (`/leads`, `/relatorios`, `/formularios`)
- **Kanban de Leads (`app/leads/page.tsx`, `app/api/leads/route.ts`):**
  - Colunas customizáveis (`lead_columns`) com criação, edição, reordenação e exclusão persistidas no Postgres.
  - Cards de Leads (`leads`) com criação/edição progressiva em 5 etapas (`LeadModal`), enriquecimento por CNPJ (`/api/leads/enrich-cnpj`), vínculo com chat do WhatsApp (`whatsapp_chat_jid`), movimentação por drag-and-drop ou botão, exclusão lógica (`deleted_at`) com rollback em erro e cache SWR por `organization_id`.
  - Ponte automática `leads` → `crm_deals` → `sales_ledger` no Postgres ao criar, mover para etapa ganha (`Fechou`) ou excluir leads.
  - Aba Operacional da Ficha do Lead (`lib/leads/crm-store.ts`, `components/leads/lead-operational-panel.tsx`) com atividades (sincronizadas com `/api/calendar/events`), timeline e negócios vinculados (`crm_deals`).
  - Botão **"Enviar para Projetos"** (`POST /api/projetos/handoff`): cria o projeto em `projects` preservando valor (`contract_value_cents` / `amount`) e promove/faz upsert automático do contato para `public.clients` (`status = 'ativo'`).
- **Relatórios CRM (`components/leads/crm-reports-view.tsx`, `lib/leads/reports-service.ts`):**
  - Funil, receita fechada vs. perdida, ticket médio, motivos de perda, performance por canal e ranking de vendedores, com fuso `America/Sao_Paulo` (`lib/date/timezone.ts`) e suporte a `dataScope = 'own'`.

### 1.4. Clientes & Ficha 360° (`/clientes`, `/contratos`, `lib/clients/repository.ts`)
- Listagem server-side paginada com busca, filtros avançados (status, responsável, canal, tags, inatividade, Lixeira), seleção em massa (`/api/clientes/bulk`), importação (`/api/clientes/import`), exportação CSV (`/api/clientes/export`) e mesclagem de duplicados (`/api/clientes/merge`).
- Ficha 360° (`/api/clientes/[id]`) isolada por `organization_id`, reunindo resumo financeiro, projetos vinculados, negócios, compromissos, histórico de WhatsApp, e-mails e trilha de auditoria (`client_audit_logs`).

### 1.5. Projetos / Estúdio (`/estudio`, `lib/projects/**`)
- Visualizações em **Cards**, **Quadro (Kanban)**, **Lista** e **Linha do Tempo**, filtros por etapa/tipo/pagamento/busca e aba de Lixeira (`?trash=1`).
- CRUD completo de projetos (`/api/projetos`, `/api/projetos/[id]`), entregáveis (`/deliverables`), tarefas (`/tasks`), marcos (`/milestones`), notas (`/notes`), links (`/links`), anexos (`/attachments`), cobranças (`/billing`), templates (`/templates`, `/from-template`), ações em massa (`/bulk`) e exportação CSV (`/export`).
- Exclusão lógica para Lixeira e exclusão permanente da Lixeira (`?permanent=1`) com confirmação `.select('id')`, guarda contra mutação concorrente e feedback explícito em caso de erro.

### 1.6. WhatsApp (`/whatsapp`, `app/api/whatsapp/**`, `lib/whatsapp/**`)
- Conexão multi-tenant por `organization_id` via QR Code (`whatsapp_connections`), sincronização e webhook (`POST /api/whatsapp/webhook` com `await handleEvolutionWebhook(body)` e persistência de `CONNECTION_UPDATE`).
- Inbox de conversas, envio de texto/mídia, notas internas, etiquetas (`whatsapp_labels`), busca, histórico, arquivamento, criação/edição/vinculação de cards de Leads diretamente pela ficha lateral do contato.

### 1.7. E-mail (`/email`, `app/api/email/**`, `lib/email/**`)
- Conexão OAuth com Google (Gmail API) e Microsoft Graph por `organization_id` + `user_id`, troca entre múltiplas contas conectadas.
- Leitura por pastas (`inbox`, `sent`, `drafts`, `snoozed`, `awaiting_reply`), composição (`ComposeModal` com `next/dynamic`), ações (arquivar, excluir, responder, soneca, follow-up), rótulos, modelos, assinaturas, rastreio de abertura/clique (`/api/email/track/*`), ações em massa ligadas ao Postgres (`/api/leads`) e detecção explícita de token expirado (`needsReconnect: true` / HTTP `401`).

### 1.8. Calendário (`/calendario`, `app/api/calendar/**`, `lib/calendar/**`)
- Visualizações de agenda, criação/edição de eventos (`EventModal`), detalhes (`EventDetailDrawer`), regras de disponibilidade (`/availability`), lista de espera (`WaitlistDrawer`) e conclusão de compromissos.

### 1.9. Equipe, Convites & Configurações (`/equipe`, `/convite/[token]`, `/configuracoes`, `/perfil`)
- Painel de Equipe (`app/equipe/page.tsx`, `lib/equipe/metrics-service.ts`) com KPIs, ranking, auditoria de vendas (`sales_ledger`), solicitações de transferência (`/api/equipe/transfers`) e gaveta de inspeção 360° por membro.
- Convites por E-mail e/ou WhatsApp (`app/api/organizations/members/route.ts`, `lib/whatsapp/send-invite-whatsapp.ts` com `runWithWhatsAppInstance`) e fluxo de aceite (`/convite/[token]`) suportando usuários existentes (inclusive convites WhatsApp-only) e novos cadastros.
- Configurações de Perfil, Equipe, Backup/Exportação CSV (`/api/organizations/backup`) e módulos auxiliares (`/documentos`, `/fluxograma`, `/quadros`, `/ajuda`, `/motionbox`).

---

## 2. Estrutura do Banco de Dados & Integrações

### 2.1. Banco de Dados (Supabase PostgreSQL — Projeto `SumiOS - beta 1.0`)
- **Migrations em `supabase/migrations/` (`001` a `022`):**
  - `001_multi_tenant.sql` a `004_documents_versioning_backup.sql`: estrutura base multi-tenant, WhatsApp relacional, CRM/módulos e versionamento de documentos.
  - `005_lead_profile_step_by_step.sql` a `012_calendar_tasks.sql`: ficha progressiva de leads, calendário pro, integridade de relatórios, endurecimento WhatsApp, e-mail CRM, SSOT de `clients` e `projects`, tarefas de calendário.
  - `013_rbac_workspaces.sql` a `016_team_antifraud_and_exclusivity.sql`: papéis (`owner`, `admin`, `sales`, `ops`), isolamento de workspaces/backups, permissões granulares, `sales_ledger`, travas antifraude e exclusividade de contatos/WhatsApp.
  - `017_non_destructive_rls_and_orphan_link.sql` e `018_security_rls_and_cascade_hardening.sql`: RLS não-destrutiva, `ON DELETE RESTRICT` em `sales_ledger.deal_id`, triggers antifraude.
  - `019_performance_indexes_and_dashboard_rpc.sql`: índices compostos iniciais e RPC `get_dashboard_bundle`.
  - `020_leads_profile_columns.sql` e `021_leads_step45_columns.sql`: colunas estendidas da ficha do lead.
  - `022_rbac_storage_antifraud_and_indexes.sql`: RLS atualizada nas 21 tabelas core para roles atuais, `user_has_own_scope` (`data_scope = 'own'`), bucket Storage `'sumios-documents'`, `trg_crm_deals_antifraud` em `INSERT OR UPDATE`, proteção de `sales_ledger`, `prevent_self_lead_on_leads` e 8 índices compostos.
- **Principais Tabelas (`public.*`):**
  - **Multi-Tenant & Auth:** `profiles`, `organizations`, `organization_members`, `organization_invites`, `workspace_backups`, `workspace_audit_logs`, `workspace_kv` (restrito a preferências leves de UI).
  - **CRM & Vendas:** `lead_columns`, `leads`, `crm_companies`, `crm_deals`, `funnel_stages`, `deal_stage_history`, `monthly_goals`, `monthly_report_snapshots`, `sales_ledger`, `lead_transfer_requests`.
  - **Clientes & Pós-Venda:** `clients`, `client_audit_logs`, `projects`, `project_deliverables`, `project_milestones`, `project_tasks`, `project_billing_items`, `project_links`, `project_attachments`, `project_notes`, `project_status_history`, `project_templates`.
  - **Comunicação & Agenda:** `whatsapp_connections`, `whatsapp_contacts`, `whatsapp_contact_identities`, `whatsapp_chats`, `whatsapp_messages`, `whatsapp_labels`, `whatsapp_chat_labels`, `email_connections`, `email_threads`, `email_messages`, `calendar_events`, `availability_rules`, `calendar_waitlist`.
  - **Documentos & Conteúdo:** `documents`, `document_versions`, `document_backups`, `sop_categories`, `sops`, `contracts`, `whiteboards`.
- **Storage:** bucket `'sumios-documents'` com policies RLS por prefixo `<organization_id>/...`.

### 2.2. Integrações Externas & Variáveis Principais
- **Supabase (`@supabase/ssr`, `@supabase/supabase-js`):** Auth, PostgreSQL (via `createSupabaseBrowserClient` e `createSupabaseAdminClient` com `service_role` atrás de `requireOrgContext`), Realtime (`postgres_changes` filtrado por `organization_id`) e Storage.
- **Evolution API (WhatsApp):** `lib/whatsapp/evolution-client.ts`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_SECRET`, webhook em `/api/whatsapp/webhook`.
- **Google Gmail API & Microsoft Graph:** `lib/email/google.ts`, `lib/email/microsoft.ts`, `googleapis`, `@azure/msal-node`, callback OAuth em `/api/auth/email/callback`.
- **Utilitários de Domínio:**
  - Timezone único: `lib/date/timezone.ts` (`America/Sao_Paulo`).
  - Cache SWR em memória por org: `lib/cache/org-swr-cache.ts`.
  - Status compartilhado WhatsApp: `lib/whatsapp/status-store.ts`.

---

## Bugs Resolvidos e Regras de Negócio

<!-- Seção reservada para preenchimento manual com bugs resolvidos e regras de negócio -->
- **2026-12-09 — Exclusão em Projetos (`app/estudio/page.tsx`, `app/api/projetos/[id]/route.ts`, `lib/projects/repository.ts`):** adicionadas guardas contra race condition (`inFlightMutationsRef`, `lastMutationAtRef`, `AbortController`), remoção de releitura cega de `localStorage`, suporte a exclusão definitiva na Lixeira (`?permanent=1`) e toast explícito em caso de erro.
- **2026-12-09 — Calendário Período & Filtro de Datas no Bento Financeiro (`components/dashboard/finance-period-calendar.tsx`, `components/dashboard/finance-bento.tsx`, `app/page.tsx`):** fuso unificado para `America/Sao_Paulo`, marcação visual de Hoje (`ring-2 ring-[#6c63ff]`) e filtro real por `selectedRange` no KPI `Fechados` e no gráfico `Resumo do mês` (inclusive no mês atual).
- **2026-12-09 — Regra `crm_deals.loss_reason` (`app/api/leads/route.ts`, `lib/leads/crm-store.ts`):** a coluna `loss_reason` em `public.crm_deals` é `NOT NULL DEFAULT ''`; nunca enviar `null` em `INSERT`/`UPDATE` quando `status !== 'lost'` (usar sempre `""`).
- **2026-12-09 — Grid dinâmico do gráfico `Resumo do mês` (`components/dashboard/finance-bento.tsx`):** quando `selectedRange` tem mais de 6 dias, os buckets são agrupados em até 6 colunas e o grid usa `gridTemplateColumns` dinâmico (`repeat(series.length, minmax(0, 1fr))`) para nunca quebrar linha e vazar barras abaixo do gráfico.
- **2026-12-09 — Heatmap verde claro no `FinancePeriodCalendar` (`components/dashboard/finance-period-calendar.tsx`):** escala de temperatura (`Menor ... Maior`) alterada para verde claro (`#d1fae5`, `#a7f3d0`, `#6ee7b7`, `#34d399`) para não confundir com a seleção de data/Hoje em roxo (`#6c63ff`).
- **2026-12-09 — Sincronização `Resumo do mês` ↔ `Financeiro` ↔ `Projetos` (`components/dashboard/finance-bento.tsx`, `app/page.tsx`, `app/financeiro/page.tsx`, `lib/finance/sync.ts`):** `bigChartValueCents` no modo mensal agora usa `monthReceivedCents` (mesmo total de `Recebido em (mês)`), e tanto a Home quanto `/financeiro` hidratam projetos do Postgres automaticamente sem depender de abrir `/estudio` primeiro.
- **2026-12-09 — Hidratação síncrona 0ms entre abas (`app/page.tsx`, `app/estudio/page.tsx`, `app/clientes/page.tsx`, `app/financeiro/page.tsx`):** `useState` das listas/resumos agora inicializa sincronamente de `getOrgSwrCache` (`lib/cache/org-swr-cache.ts`), eliminando tela vazia e o flash `R$ 0,00` ao alternar entre abas.
- **2026-12-09 — Correção definitiva de `Resumo do mês` zerado (`lib/dashboard/summary-service.ts`, `app/page.tsx`, `components/dashboard/finance-bento.tsx`):** `summary-service.ts` agora seleciona `amount, paid_amount, payment_status, stage_id, project_type, start_date` na tabela `projects` (impedindo sobrescrita de `paymentStatus` para `"pendente"` na Home) e expõe `monthReceivedCents` server-side; `app/page.tsx` faz merge por `id` sem apagar projetos além do top 8; e `FinanceBento` soma todas as entradas recebidas (`received`/`pago`/`paid`) do mês com fallback seguro para `monthReceivedCents` / `closedRevenueCents`.
- **2026-12-09 — Blindagem de faturas de projetos pagos (`lib/finance/sync.ts`, `lib/dashboard/summary-service.ts`, `components/dashboard/finance-bento.tsx`, `app/financeiro/page.tsx`):** `syncStudioProjectsToInvoices()` não apaga mais `inv-proj-*` quando `@sumios:studio-projects-v2` está vazio ou parcial (`pruneMissing: true` só após `/api/projetos` completo); `summary-service.ts` inclui projetos com `payment_status = 'pago'` / `paid_amount > 0` em `receivedInvoices`, `monthReceivedCents` e `financeSeries`; e `FinanceBento` usa `Math.max` entre cache local e servidor tanto no total quanto nas barras diárias de entrada.
- **2026-12-14 — Coluna Descarte sem soma de valores e verificação em tempo real na ficha (`app/leads/page.tsx`, `components/leads/lead-modal.tsx`):** colunas de Descarte/Perda não somam mais valor no cabeçalho da coluna nem no KPI `Em jogo`; ao criar/editar uma ficha no `LeadModal`, informar WhatsApp/telefone ou CNPJ verifica em tempo real se o contato/CNPJ já está na lista de Descarte (exibindo status positivo ou alerta vermelho com nome e motivo).
- **2026-12-14 — Eventos do Calendário vinculados na ficha do Lead (`components/leads/lead-operational-panel.tsx`):** o painel operacional da ficha agora consulta `GET /api/calendar/events?leadId=...`, exibe eventos vinculados na aba **Atividade** com badge `Calendário`, atualiza o alerta de próxima atividade agendada e permite concluir o evento diretamente via `PATCH /api/calendar/events/[id]`.
- **2026-12-17 — Anexo de imagens no Fluxograma (`components/fluxograma/types.ts`, `components/fluxograma/whiteboard-canvas.tsx`):** adicionado `ImageElement` com suporte a upload via botão na barra inferior, drag & drop direto no canvas e `Ctrl+V` da área de transferência; compressão automática no cliente (`<= 1200px`), redimensionamento proporcional com conectores e exportação PNG preservando todas as animações e o visual existente.
