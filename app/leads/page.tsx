"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  Plus,
  Send,
  Flame,
  MoreVertical,
  Edit2,
  Trash2,
  LayoutGrid,
  ArrowRight,
  Check,
  GripVertical,
  BarChart3,
  SlidersHorizontal,
  MessageSquare,
  Paperclip,
  ChevronRight,
} from "lucide-react";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { getOrgSwrCache, setOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { StudioProject, ProjectType, getLocalDateStr } from "@/components/estudio/types";
import type { ClientItem } from "@/components/clientes/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Lead, Column } from "@/components/leads/types";
import { ScrollReveal } from "@/components/motion";
import { AnimatedNumber } from "@/components/ui/animated-number";

const LeadModal = dynamic(
  () => import("@/components/leads/lead-modal").then((m) => m.LeadModal),
  { ssr: false }
);
const ColumnModal = dynamic(
  () => import("@/components/leads/column-modal").then((m) => m.ColumnModal),
  { ssr: false }
);
const SendClientModal = dynamic(
  () => import("@/components/leads/send-client-modal").then((m) => m.SendClientModal),
  { ssr: false }
);
import { CrmReportsView } from "@/components/leads/crm-reports-view";

const DEFAULT_COLUMNS: Column[] = [
  {
    id: "chegou",
    title: "Chegou",
    subtitle: "Alguém te procurou",
    dotColor: "#6c63ff",
    order: 0,
  },
  {
    id: "conversando",
    title: "Conversando",
    subtitle: "Você já respondeu",
    dotColor: "#06b6d4",
    order: 1,
  },
  {
    id: "proposta",
    title: "Proposta enviada",
    subtitle: "A bola está com ela",
    dotColor: "#f59e0b",
    order: 2,
  },
  {
    id: "reuniao",
    title: "Reunião",
    subtitle: "Marcada ou acontecida",
    dotColor: "#ff6b3d",
    order: 3,
  },
  {
    id: "fechou",
    title: "Fechou",
    subtitle: "Virou trabalho",
    dotColor: "#16a34a",
    order: 4,
  },
];

const DEFAULT_LEADS: Lead[] = [];

const normalizeLeadValue = (raw: any): number => {
  if (typeof raw?.value === "number" && Number.isFinite(raw.value) && raw.value > 0) {
    return raw.value;
  }
  if (typeof raw?.value === "string" && raw.value.trim() !== "") {
    const parsed = Number(raw.value.replace(/[^\d.,-]/g, "").replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (typeof raw?.amount_cents === "number" && Number.isFinite(raw.amount_cents) && raw.amount_cents > 0) {
    return raw.amount_cents / 100;
  }
  if (typeof raw?.amount === "number" && Number.isFinite(raw.amount) && raw.amount > 0) {
    return raw.amount;
  }
  return Number(raw?.value) || 0;
};

const normalizeLeadRecord = (raw: any): Lead => ({
  ...raw,
  value: normalizeLeadValue(raw),
});

export default function LeadsPage() {
  const { profile, loading: authLoading, activeOrganizationId } = useAuthProfile();
  const [columns, setColumns] = useState<Column[]>(DEFAULT_COLUMNS);
  const [leads, setLeads] = useState<Lead[]>(DEFAULT_LEADS);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<"pipeline" | "reports">("pipeline");
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("todos");

  // Modals state
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [targetColumnId, setTargetColumnId] = useState<string>("");

  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState<Column | null>(null);

  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [sentToStudioIds, setSentToStudioIds] = useState<string[]>([]);
  const [studioToast, setStudioToast] = useState<string | null>(null);

  // Column Menu dropdown state
  const [openColumnMenuId, setOpenColumnMenuId] = useState<string | null>(null);

  // Drag & drop state
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [draggingColumnId, setDraggingColumnId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const kanbanRef = useRef<HTMLElement | null>(null);
  const panStateRef = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });
  const [isPanning, setIsPanning] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const inFlightMutationsRef = useRef(0);
  const lastMutationAtRef = useRef(0);
  const confirm = useConfirm();

  const toggleLeadSelection = (id: string) => {
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const persistLeadMutation = async (
    url: string,
    method: "POST" | "PATCH" | "DELETE",
    bodyPayload: Record<string, any>,
    rollbackLeads: Lead[],
    fallbackErrMsg: string
  ) => {
    inFlightMutationsRef.current += 1;
    lastMutationAtRef.current = Date.now();
    setSyncError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setLeads(rollbackLeads);
        setSyncError(json?.error || fallbackErrMsg);
        return false;
      }
      lastMutationAtRef.current = Date.now();
      return true;
    } catch (err: any) {
      setLeads(rollbackLeads);
      setSyncError(err?.message || fallbackErrMsg);
      return false;
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }
  };

  const handleBulkMoveLeads = async (columnId: string) => {
    const todayStr = new Date().toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
    });
    const movingIds = [...selectedLeadIds];
    const rollbackSnapshot = [...leads];
    setLeads((prev) =>
      prev.map((l) =>
        movingIds.includes(l.id) ? { ...l, columnId, updatedAt: todayStr } : l
      )
    );
    setSelectedLeadIds([]);
    const colObj = columns.find((c) => c.id === columnId);
    await persistLeadMutation(
      "/api/leads",
      "PATCH",
      {
        leadIds: movingIds,
        columnId,
        columnTitle: colObj?.title,
      },
      rollbackSnapshot,
      "Não foi possível mover os cards selecionados."
    );
  };

  const handleBulkDeleteLeads = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedLeadIds.length} oportunidade(s) selecionada(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    const deletingIds = [...selectedLeadIds];
    const rollbackSnapshot = [...leads];
    setLeads((prev) => prev.filter((l) => !deletingIds.includes(l.id)));
    setSelectedLeadIds([]);
    await persistLeadMutation(
      "/api/leads",
      "DELETE",
      { leadIds: deletingIds },
      rollbackSnapshot,
      "Não foi possível excluir os cards selecionados."
    );
  };

  const prevOrgIdRef = useRef<string | null | undefined>(undefined);

  // Load from localStorage + relational fallback (/api/leads) and listen for workspace hydration
  useEffect(() => {
    let cancelled = false;

    const readFromLocal = () => {
      try {
        const savedCols = localStorage.getItem("@sumios:leads-columns-v2");
        const savedLeads = localStorage.getItem("@sumios:leads-data-v2");
        if (savedCols) {
          const parsedCols = JSON.parse(savedCols);
          if (Array.isArray(parsedCols) && parsedCols.length > 0) {
            setColumns(parsedCols);
          }
        }
        if (savedLeads) {
          const parsedLeads = JSON.parse(savedLeads);
          if (Array.isArray(parsedLeads)) {
            setLeads(parsedLeads.map(normalizeLeadRecord));
          }
        }
        const savedStudio = localStorage.getItem("@sumios:studio-projects-v2");
        if (savedStudio) {
          const parsedStudio: StudioProject[] = JSON.parse(savedStudio);
          if (Array.isArray(parsedStudio)) {
            setSentToStudioIds(
              parsedStudio
                .map((p) => p.sourceLeadId)
                .filter((id): id is string => typeof id === "string")
            );
          }
        }
      } catch (e) {
        console.error("Erro ao carregar dados locais do pipeline:", e);
      }
    };

    const abortController = new AbortController();
    const orgSwitched =
      prevOrgIdRef.current !== undefined &&
      activeOrganizationId !== undefined &&
      prevOrgIdRef.current !== activeOrganizationId;
    prevOrgIdRef.current = activeOrganizationId;

    if (orgSwitched) {
      setLeads([]);
    } else {
      const swr = getOrgSwrCache<{ leads: Lead[]; columns: Column[] }>(activeOrganizationId, "leads");
      if (swr) {
        setLeads(swr.leads);
        if (swr.columns.length > 0) setColumns(swr.columns);
        setHasLoaded(true);
      } else {
        readFromLocal();
      }
    }

    const hydrateFromServer = async () => {
      try {
        const res = await fetch("/api/leads", {
          cache: "no-store",
          signal: abortController.signal,
        });
        if (res.ok && !cancelled) {
          const json = await res.json();
          if (json?.ok && Array.isArray(json.leads)) {
            if (inFlightMutationsRef.current === 0 && Date.now() - lastMutationAtRef.current >= 5000) {
              const normalizedLeads = json.leads.map(normalizeLeadRecord);
              const nextCols =
                Array.isArray(json.columns) && json.columns.length > 0 ? json.columns : columns;
              setLeads(normalizedLeads);
              if (Array.isArray(json.columns) && json.columns.length > 0) {
                setColumns(json.columns);
              }
              setOrgSwrCache(activeOrganizationId, "leads", {
                leads: normalizedLeads,
                columns: nextCols,
              });
            }
            if (!cancelled) setHasLoaded(true);
            return;
          }
        }
      } catch {}
      if (!cancelled) {
        if (inFlightMutationsRef.current === 0 && Date.now() - lastMutationAtRef.current >= 5000) {
          readFromLocal();
        }
        setHasLoaded(true);
      }
    };

    void hydrateFromServer();

    const onSync = (ev?: Event) => {
      const detail = (ev as CustomEvent | undefined)?.detail;
      if (detail?.source === "leads-page") return;
      if (inFlightMutationsRef.current > 0 || Date.now() - lastMutationAtRef.current < 5000) {
        return;
      }
      // Para eventos de bootstrap/storage do workspace_kv, revalida do servidor relacional (/api/leads)
      // em vez de sobrescrever os cards com snapshot antigo do workspace_kv
      if (!detail?.scope || detail?.scope === "bootstrap") {
        void hydrateFromServer();
        return;
      }
      if (detail?.scope === "leads") {
        readFromLocal();
      }
    };
    window.addEventListener("sumios:data-sync", onSync);
    return () => {
      cancelled = true;
      abortController.abort();
      window.removeEventListener("sumios:data-sync", onSync);
    };
  }, [authLoading, activeOrganizationId]);

  // Save to localStorage when state changes
  useEffect(() => {
    if (!hasLoaded) return;
    try {
      localStorage.setItem("@sumios:leads-columns-v2", JSON.stringify(columns));
      window.dispatchEvent(
        new CustomEvent("sumios:data-sync", { detail: { scope: "leads", source: "leads-page" } })
      );
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "leads", ts: Date.now() });
        ch.close();
      }
    } catch (e) {
      console.error(e);
    }
  }, [columns, hasLoaded]);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(leads));
      window.dispatchEvent(
        new CustomEvent("sumios:data-sync", { detail: { scope: "leads", source: "leads-page" } })
      );
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "leads", ts: Date.now() });
        ch.close();
      }
    } catch (e) {
      console.error(e);
    }
  }, [leads, hasLoaded]);

  // Click outside listener for column menu
  useEffect(() => {
    const handleGlobalClick = () => setOpenColumnMenuId(null);
    window.addEventListener("click", handleGlobalClick);
    return () => window.removeEventListener("click", handleGlobalClick);
  }, []);

  // Sorted columns by order
  const sortedColumns = useMemo(() => {
    return [...columns].sort((a, b) => a.order - b.order);
  }, [columns]);

  // Determine closed/won column
  const closedColumn = useMemo(() => {
    return (
      sortedColumns.find(
        (c) =>
          c.title.toLowerCase().includes("fechou") ||
          c.title.toLowerCase().includes("conclu") ||
          c.title.toLowerCase().includes("ganho")
      ) || sortedColumns[sortedColumns.length - 1]
    );
  }, [sortedColumns]);

  // Filtered Leads
  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      const matchesSearch =
        lead.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        lead.clientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (lead.notes && lead.notes.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesSource =
        sourceFilter === "todos" ||
        lead.source.toLowerCase() === sourceFilter.toLowerCase();

      return matchesSearch && matchesSource;
    });
  }, [leads, searchQuery, sourceFilter]);

  // Helper para identificar colunas de Descarte / Perda (não somam valor no funil)
  const isDiscardColumn = (col: Column) => {
    const norm = `${col.id} ${col.title} ${col.subtitle || ""}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return (
      norm.includes("descart") ||
      norm.includes("perda") ||
      norm.includes("perdido") ||
      norm.includes("lost") ||
      norm.includes("discard")
    );
  };

  // Metrics Calculations
  const metrics = useMemo(() => {
    const closedColId = closedColumn?.id;
    const discardColIds = new Set(columns.filter(isDiscardColumn).map((c) => c.id));

    const openLeads = leads.filter(
      (l) =>
        l.columnId !== closedColId &&
        !discardColIds.has(l.columnId) &&
        l.leadStatus !== "descartado"
    );
    const closedLeads = leads.filter((l) => l.columnId === closedColId);

    const emJogoSum = openLeads.reduce((acc, l) => acc + (l.value || 0), 0);
    const fechouSum = closedLeads.reduce((acc, l) => acc + (l.value || 0), 0);

    const totalLeadsCount = leads.length;
    const closedCount = closedLeads.length;

    const taxaFechamento =
      totalLeadsCount > 0
        ? `${Math.round((closedCount / totalLeadsCount) * 100)}%`
        : "—";

    let tempText = "Nenhuma conversa aberta.";
    let tempVariant = "subtle";
    if (openLeads.length >= 3) {
      tempText = "Alta atividade";
      tempVariant = "mint";
    } else if (openLeads.length > 0) {
      tempText = "Aquecendo";
      tempVariant = "ice";
    }

    return {
      emJogoSum,
      openCount: openLeads.length,
      fechouSum,
      closedCount,
      taxaFechamento,
      tempText,
      tempVariant,
    };
  }, [leads, closedColumn, columns]);

  // Currency Formatter
  const { maskCurrency } = usePrivacy();
  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(val);
  };

  // Lead CRUD handlers
  const handleSaveLead = (leadData: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => {
    const colObj = columns.find((c) => c.id === leadData.columnId);
    const rollbackSnapshot = [...leads];
    if (leadData.id) {
      const existingLead = leads.find((l) => l.id === leadData.id);
      const safeValue =
        typeof leadData.value === "number" && Number.isFinite(leadData.value) && leadData.value > 0
          ? leadData.value
          : existingLead && typeof existingLead.value === "number" && existingLead.value > 0
            ? existingLead.value
            : Number(leadData.value) || 0;
      const updatedLead: Lead = {
        ...(existingLead || ({} as Lead)),
        ...leadData,
        id: leadData.id,
        value: safeValue,
        updatedAt: "Atualizado agora",
      };
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadData.id ? { ...l, ...updatedLead } : l
        )
      );
      void persistLeadMutation(
        "/api/leads",
        "POST",
        { lead: updatedLead, columnTitle: colObj?.title },
        rollbackSnapshot,
        "Não foi possível salvar as alterações da ficha do lead."
      );

      // Sincroniza alterações com a aba Projetos (Estúdio) caso já tenha sido enviado
      try {
        const rawStudio = localStorage.getItem("@sumios:studio-projects-v2");
        if (rawStudio) {
          const parsedStudio: StudioProject[] = JSON.parse(rawStudio);
          if (Array.isArray(parsedStudio)) {
            let changed = false;
            const nextStudio = parsedStudio.map((p) => {
              if (p.sourceLeadId !== leadData.id) return p;
              changed = true;
              return {
                ...p,
                title: leadData.title,
                clientName: leadData.clientName,
                amount: safeValue > 0 ? safeValue : p.amount || 0,
                notes: leadData.notes ?? p.notes,
                updatedAt: new Date().toISOString(),
              };
            });
            if (changed) {
              localStorage.setItem("@sumios:studio-projects-v2", JSON.stringify(nextStudio));
              window.dispatchEvent(new Event("sumios:data-sync"));
            }
          }
        }
      } catch {}
    } else {
      const newLead: Lead = {
        ...leadData,
        id: `lead-${Date.now()}`,
        updatedAt: "Agora",
      };
      setLeads((prev) => [newLead, ...prev]);
      void persistLeadMutation(
        "/api/leads",
        "POST",
        { lead: newLead, columnTitle: colObj?.title },
        rollbackSnapshot,
        "Não foi possível criar o lead no banco de dados."
      );
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    const rollbackSnapshot = [...leads];
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    await persistLeadMutation(
      "/api/leads",
      "DELETE",
      { leadIds: [leadId] },
      rollbackSnapshot,
      "Não foi possível excluir o card no banco de dados."
    );
  };

  const persistColumnMutation = async (
    bodyPayload: Record<string, any>,
    rollbackCols: Column[],
    fallbackErrMsg: string
  ) => {
    inFlightMutationsRef.current += 1;
    lastMutationAtRef.current = Date.now();
    setSyncError(null);
    try {
      const res = await fetch("/api/leads", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setColumns(rollbackCols);
        setSyncError(json?.error || fallbackErrMsg);
        return false;
      }
      lastMutationAtRef.current = Date.now();
      return true;
    } catch (err: any) {
      setColumns(rollbackCols);
      setSyncError(err?.message || fallbackErrMsg);
      return false;
    } finally {
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }
  };

  // Column CRUD handlers
  const handleSaveColumn = (colData: Omit<Column, "id" | "order"> & { id?: string }) => {
    const rollbackCols = [...columns];
    if (colData.id) {
      const updatedCol: Column = {
        id: colData.id,
        title: colData.title,
        subtitle: colData.subtitle,
        dotColor: colData.dotColor,
        order: columns.find((c) => c.id === colData.id)?.order ?? 0,
      };
      setColumns((prev) =>
        prev.map((c) =>
          c.id === colData.id
            ? { ...c, title: colData.title, subtitle: colData.subtitle, dotColor: colData.dotColor }
            : c
        )
      );
      void persistColumnMutation(
        { action: "save_column", column: updatedCol },
        rollbackCols,
        "Não foi possível salvar a coluna no banco."
      );
    } else {
      const newCol: Column = {
        id: `col-${Date.now()}`,
        title: colData.title,
        subtitle: colData.subtitle,
        dotColor: colData.dotColor,
        order: columns.length,
      };
      setColumns((prev) => [...prev, newCol]);
      void persistColumnMutation(
        { action: "save_column", column: newCol },
        rollbackCols,
        "Não foi possível criar a coluna no banco."
      );
    }
  };

  const handleDeleteColumn = (colId: string) => {
    const removingLeadIds = leads.filter((l) => l.columnId === colId).map((l) => l.id);
    const rollbackCols = [...columns];
    const rollbackLeads = [...leads];
    setColumns((prev) => prev.filter((c) => c.id !== colId));
    setLeads((prev) => prev.filter((l) => l.columnId !== colId));
    void persistColumnMutation(
      { action: "delete_column", columnId: colId },
      rollbackCols,
      "Não foi possível excluir a coluna no banco."
    );
    if (removingLeadIds.length > 0) {
      void persistLeadMutation(
        "/api/leads",
        "DELETE",
        { leadIds: removingLeadIds },
        rollbackLeads,
        "Não foi possível excluir os cards da coluna."
      );
    }
  };

  const handleMoveColumn = (colId: string, direction: "left" | "right") => {
    const idx = sortedColumns.findIndex((c) => c.id === colId);
    if (idx === -1) return;
    if (direction === "left" && idx === 0) return;
    if (direction === "right" && idx === sortedColumns.length - 1) return;

    const rollbackCols = [...columns];
    const targetIdx = direction === "left" ? idx - 1 : idx + 1;
    const reordered = [...sortedColumns];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const updated = reordered.map((c, i) => ({ ...c, order: i }));
    setColumns(updated);
    void persistColumnMutation(
      { action: "reorder_columns", columns: updated },
      rollbackCols,
      "Não foi possível reordenar as colunas no banco."
    );
  };

  const handleSendLeadToStudio = async (lead: Lead) => {
    const lowerTitle = (lead.title || "").toLowerCase();
    let projectType: ProjectType = "design";
    if (lowerTitle.includes("brand") || lowerTitle.includes("identidade") || lowerTitle.includes("logo")) {
      projectType = "branding";
    } else if (
      lowerTitle.includes("app") ||
      lowerTitle.includes("saas") ||
      lowerTitle.includes("sistema") ||
      lowerTitle.includes("site") ||
      lowerTitle.includes("dev")
    ) {
      projectType = "dev";
    }

    setSyncError(null);
    const leadValue = normalizeLeadValue(lead);

    let payload: any = null;
    try {
      const res = await fetch("/api/projetos/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: lead.id,
          title: lead.title,
          projectType,
          lead: {
            id: lead.id,
            title: lead.title,
            name: lead.clientName || lead.title,
            clientName: lead.clientName,
            company: lead.companyName || lead.clientName || "",
            companyName: lead.companyName || "",
            email: lead.email || "",
            phone: lead.phone || "",
            value: leadValue,
            amount_cents: Math.round(leadValue * 100),
            source: lead.source || lead.attributionChannel || "Leads",
            notes: lead.notes || "",
            whatsappChatId: lead.whatsappChatId || "",
          },
        }),
      });
      payload = await res.json().catch(() => ({}));

      if (res.status === 409) {
        setStudioToast(`"${lead.title}" já possui projeto ativo vinculado em Projetos.`);
        setSentToStudioIds((prev) => (prev.includes(lead.id) ? prev : [...prev, lead.id]));
        return;
      }

      if (!res.ok || payload?.success === false) {
        const errMsg = payload?.error || "Não foi possível enviar o lead para Projetos (Estúdio).";
        setSyncError(errMsg);
        return;
      }
    } catch (err: any) {
      setSyncError(err?.message || "Erro de conexão ao enviar o lead para Projetos.");
      return;
    }

    const serverProject = payload?.project;
    const serverClient = payload?.client;
    const nowIso = new Date().toISOString();
    const extraNotes = [
      lead.notes?.trim(),
      lead.source ? `Origem: ${lead.source}` : "",
      lead.phone ? `Telefone: ${lead.phone}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const resolvedAmount =
      typeof serverProject?.amount === "number" && serverProject.amount > 0
        ? serverProject.amount
        : typeof serverProject?.total_cents === "number" && serverProject.total_cents > 0
          ? serverProject.total_cents / 100
          : typeof serverProject?.amount_cents === "number" && serverProject.amount_cents > 0
            ? serverProject.amount_cents / 100
            : leadValue;

    const newProject: StudioProject = {
      id: serverProject?.id || `p-${Date.now()}`,
      sourceLeadId: serverProject?.sourceLeadId || lead.id,
      title: serverProject?.title || lead.title,
      clientName: serverProject?.clientName || lead.clientName,
      columnId: serverProject?.columnId || "iniciacao",
      projectType: serverProject?.projectType || projectType,
      amount: resolvedAmount,
      paidAmount: typeof serverProject?.paidAmount === "number" ? serverProject.paidAmount : 0,
      paymentStatus: serverProject?.paymentStatus || "pendente",
      startDate: serverProject?.startDate || getLocalDateStr(0),
      dueDate: serverProject?.dueDate || getLocalDateStr(14),
      priorityTag: serverProject?.priorityTag || "Em dia",
      deliverables: Array.isArray(serverProject?.deliverables) ? serverProject.deliverables : [],
      notes: serverProject?.notes || extraNotes,
      createdAt: serverProject?.createdAt || nowIso,
      updatedAt: serverProject?.updatedAt || nowIso,
    };

    try {
      const raw = localStorage.getItem("@sumios:studio-projects-v2");
      const existing: StudioProject[] = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(existing) ? existing : [];
      const filtered = list.filter(
        (p) => p.id !== newProject.id && p.sourceLeadId !== lead.id
      );
      localStorage.setItem("@sumios:studio-projects-v2", JSON.stringify([newProject, ...filtered]));
    } catch {}

    try {
      const rawClients = localStorage.getItem("@sumios:clients-v2");
      const existingClients: ClientItem[] = rawClients ? JSON.parse(rawClients) : [];
      const clientList = Array.isArray(existingClients) ? existingClients : [];
      const cleanName = (
        serverClient?.name ||
        lead.companyName ||
        lead.clientName ||
        lead.title ||
        ""
      ).trim();
      if (cleanName) {
        const closedClient: ClientItem = {
          id: serverClient?.id || `c-${Date.now()}`,
          name: cleanName,
          contact: serverClient?.contact || lead.clientName || cleanName,
          email: serverClient?.email || lead.email || "",
          phone: serverClient?.phone || lead.phone || "",
          document: serverClient?.document || undefined,
          originChannel:
            serverClient?.originChannel || lead.attributionChannel || lead.source || "Leads",
          ownerName: serverClient?.ownerName || lead.ownerName || undefined,
          tags: Array.isArray(serverClient?.tags) ? serverClient.tags : lead.tags,
          segment: serverClient?.segment || "Outro",
          status: "ativo",
          manualBilled:
            typeof serverClient?.manualBilled === "number" ? serverClient.manualBilled : 0,
          notes:
            serverClient?.notes || `Cliente fechado a partir do lead "${lead.title}".`,
          createdAt: serverClient?.createdAt || nowIso,
          updatedAt: serverClient?.updatedAt || nowIso,
        };

        const normEmail = closedClient.email.trim().toLowerCase();
        const normPhone = closedClient.phone.replace(/\D/g, "");
        const normName = closedClient.name.trim().toLowerCase();

        const matchIdx = clientList.findIndex((c) => {
          if (c.id === closedClient.id) return true;
          if (normEmail && c.email?.trim().toLowerCase() === normEmail) return true;
          if (normPhone.length >= 8 && c.phone?.replace(/\D/g, "").slice(-8) === normPhone.slice(-8)) {
            return true;
          }
          return c.name?.trim().toLowerCase() === normName;
        });

        const nextClients =
          matchIdx >= 0
            ? clientList.map((c, idx) =>
                idx === matchIdx
                  ? {
                      ...c,
                      ...closedClient,
                      id: serverClient?.id || c.id,
                      status: "ativo" as const,
                      updatedAt: nowIso,
                    }
                  : c
              )
            : [closedClient, ...clientList];

        localStorage.setItem("@sumios:clients-v2", JSON.stringify(nextClients));
      }
    } catch {}

    window.dispatchEvent(new Event("sumios:data-sync"));
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "projects", ts: Date.now() });
        ch.postMessage({ scope: "clients", ts: Date.now() });
        ch.close();
      } catch {}
    }

    setSentToStudioIds((prev) => (prev.includes(lead.id) ? prev : [...prev, lead.id]));
    setStudioToast(`"${lead.title}" enviado para Projetos (Estúdio)!`);
    setTimeout(() => {
      setStudioToast((prev) =>
        prev === `"${lead.title}" enviado para Projetos (Estúdio)!` ? null : prev
      );
    }, 4500);
  };

  // Drag and Drop handlers
  const handleDragStart = (e: React.DragEvent, leadId: string) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", leadId);
    e.dataTransfer.setData("application/x-sumios-lead", leadId);
    setDraggingLeadId(leadId);
    setDraggingColumnId(null);
  };

  const handleColumnDragStart = (e: React.DragEvent, colId: string) => {
    e.dataTransfer.setData("application/x-sumios-col", colId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingColumnId(colId);
    setDraggingLeadId(null);
  };

  const handleDragOver = (e: React.DragEvent, colId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverColId !== colId) {
      setDragOverColId(colId);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragOverColId(null);
  };

  const handleDrop = (e: React.DragEvent, targetColId: string, targetLeadId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    const draggedCol =
      e.dataTransfer.getData("application/x-sumios-col") || draggingColumnId;
    if (draggedCol) {
      if (draggedCol !== targetColId) {
        const ordered = [...sortedColumns];
        const fromIdx = ordered.findIndex((c) => c.id === draggedCol);
        const toIdx = ordered.findIndex((c) => c.id === targetColId);
        if (fromIdx >= 0 && toIdx >= 0) {
          const rollbackCols = [...columns];
          const [moved] = ordered.splice(fromIdx, 1);
          ordered.splice(toIdx, 0, moved);
          const nextCols = ordered.map((c, idx) => ({ ...c, order: idx }));
          setColumns(nextCols);
          inFlightMutationsRef.current += 1;
          lastMutationAtRef.current = Date.now();
          setSyncError(null);
          void fetch("/api/leads", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "reorder_columns",
              columns: nextCols,
            }),
          })
            .then(async (res) => {
              const json = await res.json().catch(() => ({}));
              if (!res.ok || !json?.ok) {
                setColumns(rollbackCols);
                setSyncError(json?.error || "Não foi possível salvar a nova ordem das colunas.");
              } else {
                lastMutationAtRef.current = Date.now();
              }
            })
            .catch((err: any) => {
              setColumns(rollbackCols);
              setSyncError(err?.message || "Erro ao salvar a nova ordem das colunas.");
            })
            .finally(() => {
              inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
            });
        }
      }
      setDraggingColumnId(null);
      setDragOverColId(null);
      return;
    }

    const leadId =
      e.dataTransfer.getData("application/x-sumios-lead") ||
      e.dataTransfer.getData("text/plain") ||
      draggingLeadId;
    if (leadId) {
      const rollbackSnapshot = [...leads];
      setLeads((prev) => {
        const dragged = prev.find((l) => l.id === leadId);
        if (!dragged) return prev;
        const updatedLead: Lead = {
          ...dragged,
          columnId: targetColId,
          updatedAt: "Agora",
        };
        const remaining = prev.filter((l) => l.id !== leadId);
        if (targetLeadId && targetLeadId !== leadId) {
          const targetIdx = remaining.findIndex((l) => l.id === targetLeadId);
          if (targetIdx >= 0) {
            remaining.splice(targetIdx, 0, updatedLead);
            return remaining;
          }
        }
        return [updatedLead, ...remaining];
      });
      const colObj = columns.find((c) => c.id === targetColId);
      void persistLeadMutation(
        "/api/leads",
        "PATCH",
        {
          leadId,
          columnId: targetColId,
          columnTitle: colObj?.title,
        },
        rollbackSnapshot,
        "Não foi possível mover o card no banco de dados."
      );
    }
    setDraggingLeadId(null);
    setDragOverColId(null);
  };

  // Grab-to-scroll horizontal (clicar e segurar para arrastar para o lado)
  const handlePanMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || !kanbanRef.current) return;
    const target = e.target as HTMLElement;
    if (
      target.closest(
        'button, a, input, textarea, select, [draggable="true"], [data-no-pan="true"]'
      )
    ) {
      return;
    }
    panStateRef.current = {
      active: true,
      startX: e.pageX,
      scrollLeft: kanbanRef.current.scrollLeft,
    };
    setIsPanning(true);
  };

  const handlePanMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!panStateRef.current.active || !kanbanRef.current) return;
    e.preventDefault();
    const walk = e.pageX - panStateRef.current.startX;
    kanbanRef.current.scrollLeft = panStateRef.current.scrollLeft - walk;
  };

  const stopPanning = () => {
    if (panStateRef.current.active) {
      panStateRef.current.active = false;
      setIsPanning(false);
    }
  };

  const cardPastelThemes = [
    { bg: "#dbeafe", border: "#bfdbfe", accent: "#2563eb" },
    { bg: "#ede9fe", border: "#ddd6fe", accent: "#6c63ff" },
    { bg: "#ffedd5", border: "#fed7aa", accent: "#ea580c" },
    { bg: "#ffe4e6", border: "#fecdd3", accent: "#e11d48" },
    { bg: "#d1fae5", border: "#a7f3d0", accent: "#059669" },
    { bg: "#cffafe", border: "#a5f3fc", accent: "#0891b2" },
  ];

  return (
    <div className="space-y-4 pb-12 select-none">
      {syncError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800"
        >
          <span>Erro ao salvar no banco: {syncError}</span>
          <button
            type="button"
            onClick={() => setSyncError(null)}
            className="rounded-lg px-2 py-1 text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}
      {/* 1. Barra Superior Unificada — Valores, Temperatura e Ações */}
      <ScrollReveal>
        <div className="bg-white border border-[#eef0f6] rounded-[24px] px-4 sm:px-6 py-3.5 shadow-2xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        {/* Esquerda: Título + Valores e Temperatura */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="pr-2">
            <span className="text-[10.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
              PIPELINE COMERCIAL
            </span>
            <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[#18181b] leading-tight font-display">
              Leads
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-5 sm:pl-4 sm:border-l border-[#eef0f6]">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                Em jogo
              </p>
              <p className="text-base sm:text-lg font-extrabold text-[#18181b] leading-tight tabular-nums">
                <AnimatedNumber value={metrics.emJogoSum} format={(v) => formatBRL(Math.round(v))} />
              </p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                Fechou no mês
              </p>
              <p className="text-base sm:text-lg font-extrabold text-[#16a34a] leading-tight tabular-nums">
                <AnimatedNumber value={metrics.fechouSum} format={(v) => formatBRL(Math.round(v))} />
              </p>
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8]">
                Conversão
              </p>
              <p className="text-base sm:text-lg font-extrabold text-[#6c63ff] leading-tight tabular-nums">
                {metrics.taxaFechamento === "—" ? (
                  "—"
                ) : (
                  <AnimatedNumber
                    value={parseInt(metrics.taxaFechamento, 10) || 0}
                    format={(v) => `${Math.round(v)}%`}
                  />
                )}
              </p>
            </div>

            <div className="flex flex-col">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#94a3b8] flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#ff6b3d]" />
                <span>Temperatura</span>
              </p>
              <div className="mt-0.5">
                {metrics.tempVariant === "mint" ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#d8f3e5] text-[#14532d] inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16a34a] animate-pulse" />
                    {metrics.tempText}
                  </span>
                ) : metrics.tempVariant === "ice" ? (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#cff0f8] text-[#0c4a6e] inline-flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#0284c7]" />
                    {metrics.tempText}
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#f4f5f9] text-[#64748b]">
                    {metrics.tempText}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Direita: Abas, Filtros, + Criar lead e Enviar */}
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <div className="inline-flex items-center bg-[#f4f5f9] border border-[#eef0f6] rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab("pipeline")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "pipeline"
                  ? "bg-white text-[#18181b] shadow-2xs"
                  : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Pipeline</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("reports")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "reports"
                  ? "bg-[#6c63ff] text-white shadow-2xs"
                  : "text-[#64748b] hover:text-[#18181b]"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Relatórios</span>
            </button>
          </div>

          {activeTab === "pipeline" && (
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showFilters || searchQuery || sourceFilter !== "todos"
                  ? "bg-[#f1effe] border-[#6c63ff]/40 text-[#6c63ff]"
                  : "bg-white border-[#eef0f6] text-[#475569] hover:text-[#18181b]"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingLead(null);
              setTargetColumnId(sortedColumns[0]?.id || "chegou");
              setIsLeadModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-[#18181b] hover:bg-[#27272a] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            <span>Criar lead</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSendModalOpen(true)}
            title="Enviar para o cliente"
            className="px-3.5 py-2 rounded-xl bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </div>
      </div>
      </ScrollReveal>

      {activeTab === "reports" ? (
        <CrmReportsView leads={leads} columns={sortedColumns} />
      ) : (
        <>
      {/* 2. Barra de Filtros Expansível */}
      {(showFilters || searchQuery || sourceFilter !== "todos") && (
        <div className="bg-white border border-[#eef0f6] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 animate-scale-in">
          <div className="flex items-center gap-2.5 flex-1 min-w-[240px] max-w-md">
            <Input
              isSearch
              placeholder="Buscar oportunidade, cliente ou nota..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <PillDropdown
              label="Origem do lead"
              value={sourceFilter}
              onChange={setSourceFilter}
              options={[
                { label: "Todas as origens", value: "todos" },
                { label: "WhatsApp", value: "whatsapp" },
                { label: "Instagram", value: "instagram" },
                { label: "Indicação", value: "indicação" },
                { label: "LinkedIn", value: "linkedin" },
                { label: "Site", value: "site" },
              ]}
            />

            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => {
                setEditingColumn(null);
                setIsColumnModalOpen(true);
              }}
            >
              Nova etapa
            </Button>
          </div>
        </div>
      )}

      {/* 4. Pipeline Kanban 100% Dinâmico com Drag & Drop e Arrastar Horizontal */}
      <section
        ref={kanbanRef}
        onMouseDown={handlePanMouseDown}
        onMouseMove={handlePanMouseMove}
        onMouseUp={stopPanning}
        onMouseLeave={stopPanning}
        className={`flex gap-4 overflow-x-auto snap-x snap-mandatory sm:snap-none pb-8 pt-2 no-scrollbar items-start min-h-[480px] ${
          isPanning ? "cursor-grabbing select-none" : "cursor-grab"
        }`}
      >
        {sortedColumns.map((column, colIndex) => {
          const colLeads = filteredLeads.filter((l) => l.columnId === column.id);
          const hideColValue = isDiscardColumn(column);
          const colTotalValue = hideColValue
            ? 0
            : colLeads.reduce((acc, l) => acc + (l.value || 0), 0);
          const isDragOver = dragOverColId === column.id;

          return (
            <div
              key={column.id}
              onDragOver={(e) => handleDragOver(e, column.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, column.id)}
              className={`flex flex-col flex-1 min-w-[82vw] sm:min-w-[300px] max-w-[340px] snap-center rounded-[24px] p-4 transition-all duration-200 select-none ${
                isDragOver
                  ? "bg-[#f1effe] border-2 border-[#6c63ff] shadow-lg scale-[1.01]"
                  : "bg-[#f1f3f9]/85 border border-[#eef0f6] hover:border-[#d8dce8]"
              }`}
            >
              {/* Cabeçalho da Etapa com Drag para Reordenar, Dot Semântico e Menu de Opções */}
              <div
                draggable
                onDragStart={(e) => handleColumnDragStart(e, column.id)}
                onDragEnd={() => {
                  setDraggingColumnId(null);
                  setDragOverColId(null);
                }}
                title="Arraste para reordenar esta etapa"
                className="flex items-center justify-between pb-1 px-1 relative cursor-grab active:cursor-grabbing group/colhead"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <ChevronRight className="w-3.5 h-3.5 text-[#18181b] shrink-0" />
                  <h3 className="text-[14.5px] font-bold text-[#18181b] tracking-tight truncate">
                    {column.title}
                  </h3>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#475569] border border-[#eef0f6] shrink-0">
                    {colLeads.length}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingLead(null);
                      setTargetColumnId(column.id);
                      setIsLeadModalOpen(true);
                    }}
                    title="Adicionar lead nesta etapa"
                    className="w-7 h-7 rounded-full hover:bg-black/5 text-[#475569] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  {/* Dropdown de Configuração da Coluna */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenColumnMenuId(
                          openColumnMenuId === column.id ? null : column.id
                        );
                      }}
                      className="w-7 h-7 rounded-full hover:bg-black/5 text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
                      title="Configurar etapa"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openColumnMenuId === column.id && (
                      <div
                        className="absolute right-0 mt-2 w-48 bg-white border border-[#eef0f6] rounded-[20px] p-1.5 shadow-2xl z-40 animate-scale-in"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingColumn(column);
                            setIsColumnModalOpen(true);
                            setOpenColumnMenuId(null);
                          }}
                          className="w-full text-left px-3 py-2 rounded-full text-xs text-[#475569] hover:text-[#18181b] hover:bg-[#f4f5f9] flex items-center gap-2 transition-colors font-semibold cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-[#6c63ff]" />
                          <span>Editar etapa</span>
                        </button>

                        <div className="flex items-center gap-1 px-2 py-1">
                          <button
                            type="button"
                            disabled={colIndex === 0}
                            onClick={() => {
                              handleMoveColumn(column.id, "left");
                              setOpenColumnMenuId(null);
                            }}
                            className="flex-1 py-1 rounded-full text-[11px] bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] hover:text-[#18181b] disabled:opacity-30 disabled:pointer-events-none text-center font-medium cursor-pointer"
                          >
                            ← Esquerda
                          </button>
                          <button
                            type="button"
                            disabled={colIndex === sortedColumns.length - 1}
                            onClick={() => {
                              handleMoveColumn(column.id, "right");
                              setOpenColumnMenuId(null);
                            }}
                            className="flex-1 py-1 rounded-full text-[11px] bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] hover:text-[#18181b] disabled:opacity-30 disabled:pointer-events-none text-center font-medium cursor-pointer"
                          >
                            Direita →
                          </button>
                        </div>

                        {sortedColumns.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingColumn(column);
                              setIsColumnModalOpen(true);
                              setOpenColumnMenuId(null);
                            }}
                            className="w-full text-left px-3 py-2 rounded-full text-xs text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors font-semibold mt-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir etapa</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Subtítulo Semântico Explicativo */}
              <div className="flex items-center justify-between px-1 pb-3 text-[12px] text-[#64748b]">
                <p className="truncate">{column.subtitle}</p>
                {colTotalValue > 0 && (
                  <span className="font-bold text-[11px] text-[#475569] shrink-0 ml-1 tabular-nums">
                    {maskCurrency(formatBRL(colTotalValue))}
                  </span>
                )}
              </div>

              {/* Lista de Cards da Coluna com Drag & Drop (altura limitada com scroll interno) */}
              <div className="flex flex-col gap-2.5 flex-1 min-h-[220px] max-h-[calc(100dvh-300px)] overflow-y-auto pr-1">
                {colLeads.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 border border-dashed border-[#cbd5e1] rounded-[18px] text-center text-[#64748b] bg-white/50">
                    <p className="text-xs">Nenhuma oportunidade aqui</p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLead(null);
                        setTargetColumnId(column.id);
                        setIsLeadModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-[#6c63ff] hover:underline mt-1 cursor-pointer"
                    >
                      + Criar primeiro
                    </button>
                  </div>
                ) : (
                  colLeads.map((lead, leadIdx) => {
                    const isSelected = selectedLeadIds.includes(lead.id);
                    const theme = cardPastelThemes[(colIndex + leadIdx) % cardPastelThemes.length];
                    const progressPct = Math.min(
                      100,
                      Math.max(15, Math.round(((colIndex + 1) / Math.max(1, sortedColumns.length)) * 100))
                    );
                    const filledDots = Math.max(1, Math.round((progressPct / 100) * 10));
                    const ownerAvatar = profile?.avatar_url || null;
                    const ownerInitial = (profile?.full_name || "S").charAt(0).toUpperCase();

                    return (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, lead.id)}
                      onDragEnd={() => {
                        setDraggingLeadId(null);
                        setDragOverColId(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                      }}
                      onDrop={(e) => handleDrop(e, column.id, lead.id)}
                      onClick={() => {
                        setEditingLead(lead);
                        setTargetColumnId(column.id);
                        setIsLeadModalOpen(true);
                      }}
                      style={{
                        backgroundColor: theme.bg,
                        borderColor: isSelected ? "#6c63ff" : theme.border,
                      }}
                      className={`border rounded-[18px] p-3.5 cursor-grab active:cursor-grabbing transition-all duration-200 group hover:shadow-md relative ${
                        draggingLeadId === lead.id ? "opacity-40 scale-95" : ""
                      } ${
                        isSelected ? "ring-2 ring-[#6c63ff]/40" : ""
                      }`}
                    >
                      {/* Topo do Card: #Tags brancas + botão de seleção */}
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="px-2 py-0.5 rounded-full bg-white/90 text-[#334155] text-[10.5px] font-semibold">
                            #{lead.source || "lead"}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white/90 text-[#334155] text-[10.5px] font-semibold">
                            #{lead.clientName.split(" ")[0] || "cliente"}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLeadSelection(lead.id);
                          }}
                          title={isSelected ? "Desmarcar" : "Selecionar"}
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                            isSelected
                              ? "bg-[#6c63ff] text-white"
                              : "bg-white/75 hover:bg-white text-[#475569]"
                          }`}
                        >
                          {isSelected ? (
                            <Check className="w-3 h-3" strokeWidth={2.5} />
                          ) : (
                            <MoreVertical className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Título e Observação */}
                      <h4 className="text-[14px] font-bold text-[#18181b] leading-snug mt-2">
                        {lead.title}
                      </h4>
                      <p className="text-[11.5px] text-[#475569] mt-1 font-medium line-clamp-2 leading-relaxed">
                        {lead.notes ? `Observação: ${lead.notes}` : lead.clientName}
                      </p>

                      {/* Barra de Progresso com bolinhas */}
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#334155] mb-1.5">
                          <span>Progresso</span>
                          <span>{progressPct}%</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {Array.from({ length: 10 }).map((_, dotIdx) => (
                            <span
                              key={dotIdx}
                              className="w-2.5 h-2.5 rounded-full transition-colors"
                              style={{
                                backgroundColor:
                                  dotIdx < filledDots ? theme.accent : "rgba(15, 23, 42, 0.12)",
                              }}
                            />
                          ))}
                        </div>
                      </div>

                      {/* Rodapé: Avatar do responsável + Contadores */}
                      <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-black/5 text-[10.5px]">
                        <span className="w-6 h-6 rounded-full ring-2 ring-white bg-white/80 overflow-hidden flex items-center justify-center text-[10px] font-extrabold text-[#18181b]">
                          {ownerAvatar ? (
                            <img
                              src={ownerAvatar}
                              alt={profile?.full_name || "Responsável"}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            ownerInitial
                          )}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/85 text-[#475569] font-bold">
                            <MessageSquare className="w-3 h-3" />
                            <span>{lead.updatedAt}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/85 text-[#14532d] font-extrabold tabular-nums">
                            <Paperclip className="w-3 h-3" />
                            <span>{maskCurrency(formatBRL(lead.value))}</span>
                          </span>
                        </div>
                      </div>

                      {/* Botão Enviar para Projetos (Estúdio) na coluna Fechou */}
                      {closedColumn?.id === column.id && (
                        <div className="mt-2.5 pt-2.5 border-t border-[#eef0f6]">
                          {sentToStudioIds.includes(lead.id) ? (
                            <Link
                              href="/estudio"
                              onClick={(e) => e.stopPropagation()}
                              className="w-full py-2 px-3 rounded-full bg-[#d8f3e5] text-[#14532d] hover:brightness-95 text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-all"
                            >
                              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                              <span>Enviado para Projetos</span>
                              <ArrowRight className="w-3 h-3 ml-0.5" />
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSendLeadToStudio(lead);
                              }}
                              className="w-full py-2 px-3 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                            >
                              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={2} />
                              <span>Enviar para Projetos</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Botão Adicionar na Base (Pílula Pontilhada) */}
              <button
                type="button"
                onClick={() => {
                  setEditingLead(null);
                  setTargetColumnId(column.id);
                  setIsLeadModalOpen(true);
                }}
                className="mt-3 w-full py-2.5 rounded-full border border-dashed border-[#cbd5e1] text-[13px] font-semibold text-[#64748b] hover:text-[#6c63ff] hover:border-[#6c63ff] hover:bg-white transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Adicionar lead</span>
              </button>
            </div>
          );
        })}

        {/* Botão Flutuante para Adicionar Nova Coluna no Pipeline */}
        <div className="min-w-[200px] flex items-center justify-center p-6 border border-dashed border-[#cbd5e1] hover:border-[#6c63ff] rounded-[24px] bg-white/50 hover:bg-white transition-all self-stretch">
          <button
            type="button"
            onClick={() => {
              setEditingColumn(null);
              setIsColumnModalOpen(true);
            }}
            className="flex flex-col items-center gap-2 text-[#64748b] hover:text-[#6c63ff] transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-[#f1effe] text-[#6c63ff] flex items-center justify-center shadow-2xs">
              <Plus className="w-5 h-5" strokeWidth={2} />
            </div>
            <span className="text-xs font-bold">Nova etapa do funil</span>
          </button>
        </div>
      </section>
        </>
      )}

      {/* Modais do Módulo Leads */}
      <LeadModal
        isOpen={isLeadModalOpen}
        onClose={() => setIsLeadModalOpen(false)}
        onSave={handleSaveLead}
        onDelete={handleDeleteLead}
        leadToEdit={editingLead}
        columns={sortedColumns}
        allLeads={leads}
        defaultColumnId={targetColumnId}
        showQuickContactActions
      />

      <ColumnModal
        isOpen={isColumnModalOpen}
        onClose={() => setIsColumnModalOpen(false)}
        onSave={handleSaveColumn}
        onDelete={handleDeleteColumn}
        columnToEdit={editingColumn}
        leadsCount={
          editingColumn
            ? leads.filter((l) => l.columnId === editingColumn.id).length
            : 0
        }
      />

      <SendClientModal
        isOpen={isSendModalOpen}
        onClose={() => setIsSendModalOpen(false)}
      />

      {studioToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#18181b] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl border border-white/10 flex items-center gap-3">
          <span>{studioToast}</span>
          <Link
            href="/estudio"
            className="px-3 py-1 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white font-bold text-[11px] flex items-center gap-1"
          >
            <span>Abrir</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      <BulkActionBar
        selectedCount={selectedLeadIds.length}
        totalCount={leads.length}
        onSelectAll={() => setSelectedLeadIds(leads.map((l) => l.id))}
        onClear={() => setSelectedLeadIds([])}
      >
        {sortedColumns.map((col) => (
          <button
            key={col.id}
            type="button"
            onClick={() => handleBulkMoveLeads(col.id)}
            className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: col.dotColor }}
            />
            <span>{col.title}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={handleBulkDeleteLeads}
          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Excluir</span>
        </button>
      </BulkActionBar>
    </div>
  );
}
