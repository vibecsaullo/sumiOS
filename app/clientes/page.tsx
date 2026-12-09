"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  Download,
  Check,
  Upload,
  RotateCcw,
  GitMerge,
  Archive,
  Ban,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Phone,
  Search,
  MoreHorizontal,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { DarkCard } from "@/components/ui/dark-card";
import { ScrollReveal } from "@/components/motion";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { PastelCard } from "@/components/ui/pastel-card";
import { StudioProject } from "@/components/estudio/types";
import {
  ClientItem,
  ClientStatus,
  CLIENT_STATUS_META,
  formatClientBRL,
} from "@/components/clientes/types";
import { ClientModal } from "@/components/clientes/client-modal";
import { ClientDetailsModal } from "@/components/clientes/client-details-modal";
import { ImportClientsModal } from "@/components/clientes/import-clients-modal";

const STORAGE_KEY = "@sumios:clients-v2";

export default function ClientesPage() {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalActive, setTotalActive] = useState(0);
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [newInPeriod, setNewInPeriod] = useState(0);

  const [studioProjects, setStudioProjects] = useState<StudioProject[]>([]);
  const [contractsList, setContractsList] = useState<Array<{ id: string; clientName?: string }>>([]);

  // Filtros e paginação sincronizados com URL
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [sortBy, setSortBy] = useState("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [isTrashView, setIsTrashView] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [hasWhatsapp, setHasWhatsapp] = useState<"all" | "yes" | "no">("all");
  const [hasEmail, setHasEmail] = useState<"all" | "yes" | "no">("all");
  const [inactiveDays, setInactiveDays] = useState(0);
  const [originChannel, setOriginChannel] = useState("all");
  const [tagFilter, setTagFilter] = useState("");
  const [tagMode, setTagMode] = useState<"any" | "all">("any");

  // Modais & Seleção
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [duplicateConflict, setDuplicateConflict] = useState<{
    field: string;
    existingClient: ClientItem;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [detailsClient, setDetailsClient] = useState<ClientItem | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [allFilterSelected, setAllFilterSelected] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [undoDeleteIds, setUndoDeleteIds] = useState<string[] | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [rowMenuPos, setRowMenuPos] = useState<{ top: number; left: number } | null>(null);
  const confirm = useConfirm();
  const router = useRouter();

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  // Ler estado inicial da URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    if (p.get("q")) {
      setSearch(p.get("q")!);
      setDebouncedSearch(p.get("q")!);
    }
    if (p.get("status")) setStatusFilter(p.get("status")!);
    if (p.get("sortBy")) setSortBy(p.get("sortBy")!);
    if (p.get("sortDir") === "asc") setSortDir("asc");
    if (p.get("page")) setPage(Math.max(1, Number(p.get("page")) || 1));
    if (p.get("pageSize")) setPageSize(Number(p.get("pageSize")) || 25);
    if (p.get("trash") === "1") setIsTrashView(true);
    if (p.get("hasWhatsapp")) setHasWhatsapp(p.get("hasWhatsapp") as any);
    if (p.get("hasEmail")) setHasEmail(p.get("hasEmail") as any);
    if (p.get("inactiveDays")) setInactiveDays(Number(p.get("inactiveDays")) || 0);
    if (p.get("originChannel")) setOriginChannel(p.get("originChannel")!);
    if (p.get("tags")) setTagFilter(p.get("tags")!);
  }, []);

  // Debounce busca
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  // Persistir filtros/página na URL
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams();
    if (debouncedSearch) p.set("q", debouncedSearch);
    if (statusFilter !== "todos") p.set("status", statusFilter);
    if (sortBy !== "created_at") p.set("sortBy", sortBy);
    if (sortDir !== "desc") p.set("sortDir", sortDir);
    if (page > 1) p.set("page", String(page));
    if (pageSize !== 25) p.set("pageSize", String(pageSize));
    if (isTrashView) p.set("trash", "1");
    if (hasWhatsapp !== "all") p.set("hasWhatsapp", hasWhatsapp);
    if (hasEmail !== "all") p.set("hasEmail", hasEmail);
    if (inactiveDays > 0) p.set("inactiveDays", String(inactiveDays));
    if (originChannel !== "all") p.set("originChannel", originChannel);
    if (tagFilter.trim()) p.set("tags", tagFilter.trim());
    const qs = p.toString();
    window.history.replaceState({}, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  }, [
    debouncedSearch,
    statusFilter,
    sortBy,
    sortDir,
    page,
    pageSize,
    isTrashView,
    hasWhatsapp,
    hasEmail,
    inactiveDays,
    originChannel,
    tagFilter,
  ]);

  const buildFilterQueryString = useCallback(
    (extra?: Record<string, string>) => {
      const p = new URLSearchParams();
      p.set("page", String(page));
      p.set("pageSize", String(pageSize));
      if (debouncedSearch) p.set("q", debouncedSearch);
      if (statusFilter !== "todos") p.set("status", statusFilter);
      p.set("sortBy", sortBy);
      p.set("sortDir", sortDir);
      if (isTrashView) p.set("trash", "1");
      if (hasWhatsapp !== "all") p.set("hasWhatsapp", hasWhatsapp);
      if (hasEmail !== "all") p.set("hasEmail", hasEmail);
      if (inactiveDays > 0) p.set("inactiveDays", String(inactiveDays));
      if (originChannel !== "all") p.set("originChannel", originChannel);
      if (tagFilter.trim()) {
        p.set("tags", tagFilter.trim());
        p.set("tagMode", tagMode);
      }
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => p.set(k, v));
      }
      return p.toString();
    },
    [
      page,
      pageSize,
      debouncedSearch,
      statusFilter,
      sortBy,
      sortDir,
      isTrashView,
      hasWhatsapp,
      hasEmail,
      inactiveDays,
      originChannel,
      tagFilter,
      tagMode,
    ]
  );

  const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

  const readLocalClients = useCallback((): ClientItem[] => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((c: any) => c && typeof c.name === "string" && c.name.trim())
        : [];
    } catch {
      return [];
    }
  }, []);

  const clientMatchesKey = (a: ClientItem, b: ClientItem): boolean => {
    if (a.id && b.id && a.id === b.id) return true;
    const normEmail = (v?: string) => (v || "").trim().toLowerCase();
    const normPhone = (v?: string) => (v || "").replace(/\D/g, "");
    const normName = (v?: string) => (v || "").trim().toLowerCase();
    if (normEmail(a.email) && normEmail(a.email) === normEmail(b.email)) return true;
    if (normPhone(a.phone).length >= 8 && normPhone(a.phone) === normPhone(b.phone)) return true;
    if (normName(a.name) && normName(a.name) === normName(b.name)) return true;
    return false;
  };

  const fetchClients = useCallback(async () => {
    setLoading(true);
    try {
      const localClients = readLocalClients();
      if (!isTrashView && localClients.length > 0) {
        setClients((prev) => (prev.length === 0 ? localClients : prev));
      }

      const res = await fetch(`/api/clientes?${buildFilterQueryString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const serverClients: ClientItem[] = Array.isArray(data.clients) ? data.clients : [];

      const isUnfilteredActiveView =
        !isTrashView &&
        !debouncedSearch.trim() &&
        (statusFilter === "todos" || statusFilter === "ativo") &&
        hasWhatsapp === "all" &&
        hasEmail === "all" &&
        inactiveDays === 0 &&
        originChannel === "all" &&
        !tagFilter.trim();

      const missingLocal = isTrashView
        ? []
        : localClients.filter((lc) => {
            if (lc.deletedAt || lc.isArchived || lc.status === "arquivado") return false;
            if (statusFilter !== "todos" && lc.status !== statusFilter) return false;
            if (debouncedSearch.trim()) {
              const q = debouncedSearch.trim().toLowerCase();
              const hay = `${lc.name} ${lc.contact || ""} ${lc.email || ""} ${lc.phone || ""}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return !serverClients.some((sc) => clientMatchesKey(sc, lc));
          });

      const merged = [...missingLocal, ...serverClients];
      setClients(merged);
      setTotalActive(
        Math.max(Number(data.totalActive || 0), merged.filter((c) => c.status === "ativo").length)
      );
      setFilteredTotal(Number(data.filteredTotal || 0) + missingLocal.length);
      setNewInPeriod(Number(data.newInPeriod || 0));

      if (isUnfilteredActiveView) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        } catch {}
      }

      // Se houver clientes locais ainda não persistidos no Postgres (ex: id não-UUID vindo de handoff/cache), sincroniza em background
      const unsyncedToDb = missingLocal.filter((c) => !isUuid(c.id));
      if (unsyncedToDb.length > 0) {
        fetch("/api/clientes/sanitize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ legacyClients: unsyncedToDb }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((summary) => {
            if (summary && (summary.inserted > 0 || summary.updated > 0)) {
              void fetch(`/api/clientes?${buildFilterQueryString()}`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((fresh) => {
                  if (fresh && Array.isArray(fresh.clients)) {
                    setClients(fresh.clients);
                    setTotalActive(Number(fresh.totalActive || 0));
                    setFilteredTotal(Number(fresh.filteredTotal || 0));
                    setNewInPeriod(Number(fresh.newInPeriod || 0));
                    if (isUnfilteredActiveView) {
                      try {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh.clients));
                      } catch {}
                    }
                  }
                })
                .catch(() => null);
            }
          })
          .catch(() => null);
      }
    } finally {
      setLoading(false);
    }
  }, [
    buildFilterQueryString,
    readLocalClients,
    isTrashView,
    debouncedSearch,
    statusFilter,
    hasWhatsapp,
    hasEmail,
    inactiveDays,
    originChannel,
    tagFilter,
  ]);

  // Saneamento inicial automático de clientes legados (@sumios:clients-v2 -> Postgres)
  useEffect(() => {
    const runInit = async () => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const migratedFlag = localStorage.getItem("@sumios:clients-migrated-ssot");
        if (raw && !migratedFlag) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            await fetch("/api/clientes/sanitize", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ legacyClients: parsed }),
            });
            localStorage.setItem("@sumios:clients-migrated-ssot", "1");
          }
        }
      } catch {}
      fetchClients();
    };
    runInit();
  }, [fetchClients]);

  // Carregar projetos e contratos vinculados e escutar eventos de sincronização (handoff / workspace_kv)
  useEffect(() => {
    const readLinkedData = () => {
      try {
        const rawProj = localStorage.getItem("@sumios:studio-projects-v2");
        if (rawProj) setStudioProjects(JSON.parse(rawProj) || []);
        const rawContracts = localStorage.getItem("@sumios:contracts-v2");
        if (rawContracts) setContractsList(JSON.parse(rawContracts) || []);
      } catch {}
    };
    readLinkedData();

    const onSync = (ev?: Event) => {
      const detail = (ev as CustomEvent | undefined)?.detail;
      if (detail?.source === "clientes-page") return;
      if (
        ev instanceof StorageEvent &&
        ev.key &&
        ev.key !== STORAGE_KEY &&
        ev.key !== "@sumios:studio-projects-v2" &&
        ev.key !== "@sumios:contracts-v2"
      ) {
        return;
      }
      const scope = detail?.scope;
      if (!scope || scope === "bootstrap" || scope === "clients" || scope === "projects" || scope === "leads") {
        readLinkedData();
        void fetchClients();
      }
    };

    window.addEventListener("sumios:data-sync", onSync);
    window.addEventListener("storage", onSync);
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      ch = new BroadcastChannel("sumios-data-sync");
      ch.onmessage = (msg) => {
        if (
          msg?.data?.scope === "clients" ||
          msg?.data?.scope === "projects" ||
          msg?.data?.scope === "leads"
        ) {
          onSync(new CustomEvent("sumios:data-sync", { detail: msg.data }));
        }
      };
    }
    return () => {
      window.removeEventListener("sumios:data-sync", onSync);
      window.removeEventListener("storage", onSync);
      ch?.close();
    };
  }, [fetchClients]);

  const getClientStats = useCallback(
    (c: ClientItem) => {
      const linkedProj = studioProjects.filter(
        (p) =>
          p.clientName.toLowerCase() === c.name.toLowerCase() ||
          (c.contact && p.clientName.toLowerCase() === c.contact.toLowerCase())
      );
      const activeProjectsCount = linkedProj.filter((p) => p.columnId !== "finalizado").length;
      const projBilled = linkedProj.reduce((acc, p) => acc + (p.amount || 0), 0);
      const totalBilled = projBilled > 0 ? projBilled : c.manualBilled || 0;
      const linkedContracts = contractsList.filter(
        (ct) => ct.clientName && ct.clientName.toLowerCase() === c.name.toLowerCase()
      ).length;
      return { linkedProj, activeProjectsCount, totalBilled, linkedContracts };
    },
    [studioProjects, contractsList]
  );

  const handleSaveClient = async (data: Omit<ClientItem, "id" | "createdAt" | "updatedAt">) => {
    setDuplicateConflict(null);
    setModalError(null);
    const method = editingClient ? "PATCH" : "POST";
    const res = await fetch("/api/clientes", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editingClient ? { ...data, id: editingClient.id } : data),
    });
    const json = await res.json();
    if (!res.ok) {
      setModalError(json.error || "Erro ao salvar cliente.");
      if (json.duplicateConflict) setDuplicateConflict(json.duplicateConflict);
      return;
    }
    setIsModalOpen(false);
    setEditingClient(null);
    showToast(editingClient ? "Cliente atualizado!" : "Cliente cadastrado com sucesso!");
    fetchClients();
  };

  const runBulkAction = async (
    action: string,
    payload?: Record<string, any>,
    idsOverride?: string[]
  ) => {
    const ids = idsOverride || selectedClientIds;
    if (ids.length === 0) return;

    if (action === "softDelete" || action === "hardDelete") {
      const ok = await confirm({
        title: action === "hardDelete" ? "Excluir permanentemente?" : "Mover para Lixeira?",
        description:
          action === "hardDelete"
            ? `Deseja apagar definitivamente ${ids.length} cliente(s) da Lixeira?`
            : `Deseja mover ${ids.length} cliente(s) para a Lixeira? Negócios e relatórios históricos serão preservados.`,
        confirmLabel: action === "hardDelete" ? "Sim, apagar" : "Sim, mover para Lixeira",
      });
      if (!ok) return;
    }

    const res = await fetch("/api/clientes/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientIds: ids, action, payload }),
    });
    if (res.ok) {
      if (action === "softDelete") {
        setUndoDeleteIds(ids);
        showToast(`${ids.length} cliente(s) movido(s) para a Lixeira.`);
      } else {
        setUndoDeleteIds(null);
        showToast(`Ação aplicada em ${ids.length} cliente(s).`);
      }
      setSelectedClientIds([]);
      setAllFilterSelected(false);
      fetchClients();
    }
  };

  const handleSelectAllMatchingFilter = async () => {
    const res = await fetch(`/api/clientes?${buildFilterQueryString({ allIds: "1" })}`);
    const data = await res.json();
    if (Array.isArray(data.matchingIds)) {
      setSelectedClientIds(data.matchingIds);
      setAllFilterSelected(true);
    }
  };

  const handleMergeSelected = async () => {
    if (selectedClientIds.length < 2) return;
    const primaryId = selectedClientIds[0];
    const secondaryIds = selectedClientIds.slice(1);
    const primaryObj = clients.find((c) => c.id === primaryId);
    const ok = await confirm({
      title: "Mesclar clientes selecionados?",
      description: `O cadastro principal será "${primaryObj?.name || primaryId}". Todos os negócios, conversas e histórico dos outros ${secondaryIds.length} registro(s) serão transferidos para ele.`,
      confirmLabel: "Confirmar mesclagem",
      tone: "primary",
    });
    if (!ok) return;

    const res = await fetch("/api/clientes/merge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ primaryId, secondaryIds }),
    });
    if (res.ok) {
      showToast(`${secondaryIds.length + 1} registros mesclados com segurança!`);
      setSelectedClientIds([]);
      fetchClients();
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredTotal / pageSize));

  const metrics = useMemo(() => {
    const totalBilledAll = clients.reduce((acc, c) => acc + getClientStats(c).totalBilled, 0);
    return { totalBilledAll };
  }, [clients, getClientStats]);

  const activeCountOnPage = clients.filter((c) => c.status === "ativo").length;
  const negCountOnPage = clients.filter((c) => c.status === "negociacao").length;
  const otherCountOnPage = Math.max(0, clients.length - activeCountOnPage - negCountOnPage);
  const recurringCount = Math.max(0, totalActive - newInPeriod);

  return (
    <div className="space-y-5 pb-12 select-none">
      {/* 1. TOP 4-CARD SUMMARY ROW (SEM SOMBREAMENTO — BORDA 1px #eef0f6) */}
      <ScrollReveal>
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* Card 1: Total de clientes */}
          <div className="bg-white border border-[#eef0f6] rounded-[18px] p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <span className="text-xs font-semibold text-[#64748b]">Total de clientes</span>
            <div className="flex items-end justify-between gap-2 mt-2">
              <span className="text-3xl font-extrabold text-[#18181b] tracking-tight tabular-nums leading-none">
                <AnimatedNumber value={totalActive} format={(v) => String(Math.round(v))} />
              </span>
              <span className="text-xs font-bold text-[#6c63ff] tabular-nums whitespace-nowrap">
                <AnimatedNumber value={filteredTotal} format={(v) => `${Math.round(v)} filtrados`} />
              </span>
            </div>
          </div>

          {/* Card 2: Base por status */}
          <div className="bg-white border border-[#eef0f6] rounded-[18px] p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <span className="text-xs font-semibold text-[#64748b]">Status na página</span>
            <div className="flex items-end justify-between gap-2 mt-2">
              <span className="text-3xl font-extrabold text-[#18181b] tracking-tight tabular-nums leading-none">
                <AnimatedNumber value={clients.length} format={(v) => String(Math.round(v))} />
              </span>
              <div className="flex items-center gap-2.5 text-xs font-bold text-[#18181b] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#16a34a]" />
                  {activeCountOnPage}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#6c63ff]" />
                  {negCountOnPage}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
                  {otherCountOnPage}
                </span>
              </div>
            </div>
          </div>

          {/* Card 3: Novos / Recorrentes */}
          <div className="bg-white border border-[#eef0f6] rounded-[18px] p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <span className="text-xs font-semibold text-[#64748b]">Novos / Recorrentes</span>
            <div className="flex items-end justify-between gap-2 mt-2">
              <div className="text-3xl font-extrabold tracking-tight tabular-nums leading-none">
                <span className="text-[#94a3b8]">
                  <AnimatedNumber value={newInPeriod} format={(v) => String(Math.round(v))} />
                </span>
                <span className="text-[#18181b]">
                  /<AnimatedNumber value={recurringCount} format={(v) => String(Math.round(v))} />
                </span>
              </div>
              <span className="text-[11px] font-bold text-[#14532d] bg-[#d8f3e5] px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap">
                <AnimatedNumber value={metrics.totalBilledAll} format={(v) => formatClientBRL(Math.round(v))} />
              </span>
            </div>
          </div>

          {/* Card 4: Ativos agora + Avatares sobrepostos */}
          <div className="bg-white border border-[#eef0f6] rounded-[18px] p-4 sm:p-5 flex flex-col justify-between min-w-0">
            <span className="text-xs font-semibold text-[#64748b]">Clientes ativos</span>
            <div className="flex items-end justify-between gap-2 mt-2">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold text-[#18181b] tracking-tight tabular-nums leading-none">
                  <AnimatedNumber value={activeCountOnPage} format={(v) => String(Math.round(v))} />
                </span>
                <span className="text-xs font-semibold text-[#64748b]">agora</span>
              </div>
              <div className="flex items-center -space-x-2 overflow-hidden">
                {clients.slice(0, 6).map((c) => (
                  <div
                    key={`av-${c.id}`}
                    title={c.name}
                    className="w-7 h-7 rounded-full ring-2 ring-white bg-[#f1effe] text-[#6c63ff] text-[10px] font-extrabold flex items-center justify-center shrink-0"
                  >
                    {c.name.slice(0, 2).toUpperCase()}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* 2. MAIN WHITE TABLE CONTAINER (SEM SOMBREAMENTO) */}
      <div className="bg-white border border-[#eef0f6] rounded-[20px] overflow-hidden">
        {/* Toolbar interna no topo da tabela (igual à referência) */}
        <div className="px-5 py-4 border-b border-[#eef0f6] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h1 className="text-lg font-extrabold text-[#18181b] tracking-tight mr-1">
              {isTrashView ? "Lixeira de clientes" : "Todos os clientes"}
            </h1>

            {/* Busca rápida */}
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Busca rápida"
                className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#18181b] placeholder-[#94a3b8] outline-none transition-colors"
              />
            </div>

            {/* Dropdown Status */}
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="appearance-none bg-white border border-[#eef0f6] hover:border-[#d8dce8] rounded-lg pl-3 pr-7 py-1.5 text-xs font-semibold text-[#18181b] outline-none cursor-pointer"
              >
                <option value="todos">Todos os status</option>
                <option value="ativo">Ativo</option>
                <option value="negociacao">Em negociação</option>
                <option value="pausado">Pausado</option>
                <option value="inativo">Inativo</option>
                <option value="arquivado">Arquivado</option>
                <option value="bloqueado">Bloqueado</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748b] absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedFilters((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                showAdvancedFilters
                  ? "bg-[#f1effe] border-[#6c63ff] text-[#6c63ff]"
                  : "bg-white border-[#eef0f6] text-[#475569] hover:bg-[#f8f9fc]"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsTrashView((v) => !v);
                setPage(1);
                setSelectedClientIds([]);
              }}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isTrashView
                  ? "bg-[#ffdcd5] border-[#fca5a5] text-[#991b1b]"
                  : "bg-white border-[#eef0f6] text-[#475569] hover:bg-[#f8f9fc]"
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isTrashView ? "Ver Ativos" : "Lixeira"}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] hover:bg-[#f8f9fc] text-xs font-semibold text-[#18181b] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#64748b]" />
              <span>Importar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const qs =
                  selectedClientIds.length > 0
                    ? `ids=${encodeURIComponent(selectedClientIds.join(","))}`
                    : buildFilterQueryString();
                window.location.href = `/api/clientes/export?${qs}`;
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] hover:bg-[#f8f9fc] text-xs font-semibold text-[#18181b] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#64748b]" />
              <span>Exportar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingClient(null);
                setDuplicateConflict(null);
                setModalError(null);
                setIsModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo cliente</span>
            </button>
          </div>
        </div>

        {/* Filtros avançados expansíveis */}
        {showAdvancedFilters && (
          <div className="px-5 py-3 border-b border-[#eef0f6] bg-[#f8f9fc] flex flex-wrap items-center gap-2 text-xs">
            <select
              value={hasWhatsapp}
              onChange={(e) => setHasWhatsapp(e.target.value as any)}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none"
            >
              <option value="all">WhatsApp: Todos</option>
              <option value="yes">Com WhatsApp</option>
              <option value="no">Sem WhatsApp</option>
            </select>
            <select
              value={hasEmail}
              onChange={(e) => setHasEmail(e.target.value as any)}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none"
            >
              <option value="all">E-mail: Todos</option>
              <option value="yes">Com E-mail</option>
              <option value="no">Sem E-mail</option>
            </select>
            <select
              value={inactiveDays}
              onChange={(e) => setInactiveDays(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none"
            >
              <option value={0}>Qualquer interação</option>
              <option value={7}>Sem interação +7d</option>
              <option value={15}>Sem interação +15d</option>
              <option value={30}>Sem interação +30d</option>
            </select>
            <input
              type="text"
              value={originChannel === "all" ? "" : originChannel}
              onChange={(e) => setOriginChannel(e.target.value || "all")}
              placeholder="Canal de origem..."
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none w-36"
            />
            <input
              type="text"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              placeholder="Tags (ex: vip)"
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none w-32"
            />
            <select
              value={tagMode}
              onChange={(e) => setTagMode(e.target.value as any)}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none"
            >
              <option value="any">Qualquer tag</option>
              <option value="all">Todas tags</option>
            </select>
          </div>
        )}

        {/* Banner seleção 2 níveis */}
        {selectedClientIds.length > 0 && filteredTotal > clients.length && !allFilterSelected && (
          <div className="px-5 py-2 border-b border-[#e2defc] bg-[#f1effe] text-xs font-bold text-[#1e1b4b] flex flex-wrap items-center justify-between gap-2">
            <span>{selectedClientIds.length} cliente(s) selecionado(s) nesta página.</span>
            <button
              type="button"
              onClick={handleSelectAllMatchingFilter}
              className="text-[#6c63ff] hover:underline cursor-pointer"
            >
              Selecionar todos os {filteredTotal} clientes que correspondem ao filtro atual
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-12 text-center text-xs text-[#64748b]">Carregando clientes...</div>
        ) : clients.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#64748b]">
            Nenhum cliente encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-[13px]">
              <thead className="bg-white text-[#64748b] font-semibold text-[11.5px] border-b border-[#eef0f6]">
                <tr>
                  <th className="pl-5 pr-2 py-3.5 w-10">
                    <button
                      type="button"
                      onClick={() => {
                        setAllFilterSelected(false);
                        setSelectedClientIds(
                          selectedClientIds.length === clients.length
                            ? []
                            : clients.map((c) => c.id)
                        );
                      }}
                      className={`w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                        clients.length > 0 && selectedClientIds.length >= clients.length
                          ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                          : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={3} />
                    </button>
                  </th>
                  <th
                    className="px-3 py-3.5 cursor-pointer hover:text-[#18181b]"
                    onClick={() => {
                      setSortBy("name");
                      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                    }}
                  >
                    Nome
                  </th>
                  <th
                    className="px-4 py-3.5 cursor-pointer hover:text-[#18181b] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("last_interaction_at");
                      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
                    }}
                  >
                    Última interação ▾
                  </th>
                  <th className="px-4 py-3.5">Segmento</th>
                  <th className="px-4 py-3.5">Origem</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th
                    className="px-4 py-3.5 cursor-pointer hover:text-[#18181b] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("manual_billed");
                      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
                    }}
                  >
                    Valor do cliente
                  </th>
                  <th className="px-4 py-3.5">Responsável</th>
                  <th className="px-5 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef0f6]">
                {clients.map((c) => {
                  const stats = getClientStats(c);
                  const statusMeta = CLIENT_STATUS_META[c.status] || CLIENT_STATUS_META.ativo;
                  const isSelected = selectedClientIds.includes(c.id);
                  const dateRef = c.lastInteractionAt || c.createdAt;
                  const formattedDate = dateRef
                    ? new Date(dateRef).toLocaleDateString("pt-BR", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "—";

                  return (
                    <tr
                      key={c.id}
                      onClick={() => setDetailsClient(c)}
                      className={`hover:bg-[#f8f9fc] transition-colors cursor-pointer ${
                        isSelected ? "bg-[#f1effe]/60" : "bg-white"
                      }`}
                    >
                      <td className="pl-5 pr-2 py-3 w-10" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedClientIds((prev) =>
                              prev.includes(c.id) ? prev.filter((i) => i !== c.id) : [...prev, c.id]
                            )
                          }
                          className={`w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                              : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                          }`}
                        >
                          <Check className="w-2.5 h-2.5" strokeWidth={3} />
                        </button>
                      </td>

                      {/* Nome + Avatar circular + bolinha status */}
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative shrink-0">
                            <div className="w-8 h-8 rounded-full bg-[#f1effe] text-[#6c63ff] font-extrabold text-[11px] flex items-center justify-center">
                              {c.name.slice(0, 2).toUpperCase()}
                            </div>
                            {c.status === "ativo" && (
                              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#16a34a] ring-2 ring-white" />
                            )}
                          </div>
                          <span className="font-bold text-[#18181b] truncate max-w-[170px]">
                            {c.name}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-[#475569] whitespace-nowrap">
                        {formattedDate}
                      </td>

                      <td className="px-4 py-3 text-[#475569] truncate max-w-[130px]">
                        {c.segment || "Outro"}
                      </td>

                      <td className="px-4 py-3 text-[#475569] truncate max-w-[110px]">
                        {c.originChannel || "nao_informado"}
                      </td>

                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-semibold text-[#18181b] tabular-nums whitespace-nowrap">
                        {formatClientBRL(stats.totalBilled)}
                      </td>

                      <td className="px-4 py-3 text-[#475569] truncate max-w-[120px]">
                        {c.ownerName || "—"}
                      </td>

                      {/* Ações: Ligar / Acompanhar / ... (idêntico à referência, sem sombras) */}
                      <td className="px-5 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {isTrashView ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => runBulkAction("restore", undefined, [c.id])}
                              className="px-2.5 py-1 rounded-lg bg-[#d8f3e5] text-[#14532d] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restaurar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => runBulkAction("hardDelete", undefined, [c.id])}
                              className="px-2 py-1 rounded-lg bg-red-50 text-red-600 text-xs font-bold cursor-pointer"
                            >
                              Excluir
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 relative">
                            <button
                              type="button"
                              onClick={() => {
                                const digits = (c.phoneCanonical || c.phone || "").replace(/\D/g, "");
                                router.push(
                                  digits
                                    ? `/whatsapp?phone=${encodeURIComponent(digits)}&name=${encodeURIComponent(c.name)}`
                                    : "/whatsapp"
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#eef0f6] hover:border-[#6c63ff] text-[#18181b] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Phone className="w-3 h-3 text-[#64748b]" />
                              <span>Ligar</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setDetailsClient(c)}
                              className="px-2.5 py-1 rounded-lg bg-[#18181b] hover:bg-[#6c63ff] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Acompanhar</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (openRowMenuId === c.id) {
                                  setOpenRowMenuId(null);
                                  setRowMenuPos(null);
                                  return;
                                }
                                const rect = e.currentTarget.getBoundingClientRect();
                                const menuHeight = 88;
                                const openUp = rect.bottom + menuHeight + 12 > window.innerHeight;
                                setRowMenuPos({
                                  top: openUp ? rect.top - menuHeight - 6 : rect.bottom + 6,
                                  left: Math.max(12, rect.right - 160),
                                });
                                setOpenRowMenuId(c.id);
                              }}
                              className="w-7 h-7 rounded-lg hover:bg-[#f4f5f9] text-[#64748b] hover:text-[#18181b] inline-flex items-center justify-center cursor-pointer"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Menu flutuante fixo para não ser cortado pelo overflow da tabela */}
        {openRowMenuId && rowMenuPos && (() => {
          const targetClient = clients.find((item) => item.id === openRowMenuId);
          if (!targetClient) return null;
          return (
            <>
              <div
                className="fixed inset-0 z-[9998]"
                onClick={() => {
                  setOpenRowMenuId(null);
                  setRowMenuPos(null);
                }}
              />
              <div
                style={{ top: rowMenuPos.top, left: rowMenuPos.left }}
                className="fixed z-[9999] w-40 bg-white border border-[#eef0f6] rounded-xl p-1 text-left text-xs font-semibold"
              >
                <button
                  type="button"
                  onClick={() => {
                    setOpenRowMenuId(null);
                    setRowMenuPos(null);
                    setEditingClient(targetClient);
                    setDuplicateConflict(null);
                    setModalError(null);
                    setIsModalOpen(true);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg hover:bg-[#f8f9fc] flex items-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#6c63ff]" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenRowMenuId(null);
                    setRowMenuPos(null);
                    runBulkAction("softDelete", undefined, [targetClient.id]);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg hover:bg-red-50 text-red-600 flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Mover p/ Lixeira</span>
                </button>
              </div>
            </>
          );
        })()}

        {/* Paginação Server-Side */}
        <div className="px-5 py-3 border-t border-[#eef0f6] bg-[#f8f9fc] flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-[#64748b] font-semibold">
            Página {page} de {totalPages} · {filteredTotal} registro(s)
          </span>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1 rounded-lg bg-white border border-[#eef0f6] font-semibold outline-none"
            >
              <option value={25}>25 / pág</option>
              <option value={50}>50 / pág</option>
              <option value={100}>100 / pág</option>
            </select>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="w-8 h-8 rounded-lg bg-white border border-[#eef0f6] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="w-8 h-8 rounded-lg bg-white border border-[#eef0f6] disabled:opacity-40 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Barra de Ações em Massa Completas */}
      <BulkActionBar
        selectedCount={selectedClientIds.length}
        totalCount={filteredTotal}
        onSelectAll={handleSelectAllMatchingFilter}
        onClear={() => {
          setSelectedClientIds([]);
          setAllFilterSelected(false);
        }}
      >
        {isTrashView ? (
          <>
            <button
              type="button"
              onClick={() => runBulkAction("restore")}
              className="px-3 py-1 rounded-full bg-[#16a34a] text-white text-xs font-bold cursor-pointer"
            >
              Restaurar
            </button>
            <button
              type="button"
              onClick={() => runBulkAction("hardDelete")}
              className="px-3 py-1 rounded-full bg-red-600 text-white text-xs font-bold cursor-pointer"
            >
              Excluir Definitivo
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                const ownerName = window.prompt("Definir responsável para os selecionados:");
                if (ownerName !== null) runBulkAction("editFields", { ownerName });
              }}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              Responsável
            </button>
            <button
              type="button"
              onClick={() => {
                const tagsRaw = window.prompt("Adicionar tags (separadas por vírgula):");
                if (tagsRaw) {
                  runBulkAction("addTags", {
                    tags: tagsRaw.split(",").map((t) => t.trim()).filter(Boolean),
                  });
                }
              }}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              + Tags
            </button>
            <button
              type="button"
              onClick={() => runBulkAction("createOrMoveDeals", { columnId: "chegou" })}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              Funil
            </button>
            <button
              type="button"
              onClick={() => runBulkAction("archive")}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Archive className="w-3 h-3" />
              <span>Arquivar</span>
            </button>
            <button
              type="button"
              onClick={() => runBulkAction("block")}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Ban className="w-3 h-3" />
              <span>Bloquear</span>
            </button>
            {selectedClientIds.length >= 2 && (
              <button
                type="button"
                onClick={handleMergeSelected}
                className="px-2.5 py-1 rounded-full bg-[#6c63ff] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <GitMerge className="w-3 h-3" />
                <span>Mesclar ({selectedClientIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                window.location.href = `/api/clientes/export?ids=${encodeURIComponent(
                  selectedClientIds.join(",")
                )}`;
              }}
              className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => runBulkAction("softDelete")}
              className="px-2.5 py-1 rounded-full bg-red-500/80 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
            >
              Excluir
            </button>
          </>
        )}
      </BulkActionBar>

      {/* Toast com opção Desfazer */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-[120] bg-[#18181b] text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 text-xs font-semibold">
          <span>{toastMsg}</span>
          {undoDeleteIds && (
            <button
              type="button"
              onClick={() => runBulkAction("restore", undefined, undoDeleteIds)}
              className="px-3 py-1 rounded-full bg-[#6c63ff] text-white font-bold cursor-pointer"
            >
              Desfazer
            </button>
          )}
        </div>
      )}

      {/* Modais */}
      <ClientModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setDuplicateConflict(null);
          setModalError(null);
        }}
        onSave={handleSaveClient}
        clientToEdit={editingClient}
        duplicateConflict={duplicateConflict}
        errorMessage={modalError}
        onOpenExisting={(existing) => {
          setIsModalOpen(false);
          setDetailsClient(existing);
        }}
        onMergeWithExisting={async (existing) => {
          if (!editingClient) return;
          await fetch("/api/clientes/merge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              primaryId: existing.id,
              secondaryIds: [editingClient.id],
            }),
          });
          setIsModalOpen(false);
          showToast("Clientes mesclados com sucesso!");
          fetchClients();
        }}
      />

      <ClientDetailsModal
        client={detailsClient}
        onClose={() => setDetailsClient(null)}
        onEdit={(c) => {
          setEditingClient(c);
          setDuplicateConflict(null);
          setModalError(null);
          setIsModalOpen(true);
        }}
        onDelete={(c) => {
          setDetailsClient(null);
          runBulkAction("softDelete", undefined, [c.id]);
        }}
        onStatusChange={async (id, status) => {
          await runBulkAction("editFields", { status }, [id]);
        }}
        linkedProjects={detailsClient ? getClientStats(detailsClient).linkedProj : []}
        linkedContractsCount={detailsClient ? getClientStats(detailsClient).linkedContracts : 0}
        totalBilled={detailsClient ? getClientStats(detailsClient).totalBilled : 0}
      />

      <ImportClientsModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onSuccess={fetchClients}
      />
    </div>
  );
}
