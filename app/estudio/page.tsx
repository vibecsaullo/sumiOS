"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { ClientItem } from "@/components/clientes/types";
import {
  Plus,
  BookOpen,
  LayoutGrid,
  List,
  CalendarDays,
  Send,
  Edit3,
  Trash2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  MoreVertical,
  Paperclip,
  Download,
  RotateCcw,
  Flag,
  Info,
  Briefcase,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { ScrollReveal } from "@/components/motion";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { SlidingSegmentedControl } from "@/components/motion";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { usePrivacy } from "@/components/privacy/privacy-provider";
import { useAuthProfile } from "@/components/auth/auth-workspace-provider";
import { getOrgSwrCache, setOrgSwrCache } from "@/lib/cache/org-swr-cache";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { SelectPill } from "@/components/ui/select-pill";
import { PastelCard } from "@/components/ui/pastel-card";
import {
  StudioProject,
  StudioColumnId,
  ProjectTemplate,
  STUDIO_COLUMNS,
  PROJECT_TYPE_LABELS,
  PAYMENT_STATUS_META,
  getLocalDateStr,
  formatBRL,
} from "@/components/estudio/types";
import dynamic from "next/dynamic";

const ProjectModal = dynamic(
  () => import("@/components/estudio/project-modal").then((m) => m.ProjectModal),
  { ssr: false }
);
const TemplatesModal = dynamic(
  () => import("@/components/estudio/templates-modal").then((m) => m.TemplatesModal),
  { ssr: false }
);
const SendClientModal = dynamic(
  () => import("@/components/estudio/send-client-modal").then((m) => m.SendClientModal),
  { ssr: false }
);

const STORAGE_KEY = "@sumios:studio-projects-v2";

function buildDefaultProjects(): StudioProject[] {
  return [];
}

export default function EstudioPage() {
  const { maskCurrency } = usePrivacy();
  const { activeOrganizationId } = useAuthProfile();
  const [projects, setProjects] = useState<StudioProject[]>(
    () => getOrgSwrCache<StudioProject[]>(activeOrganizationId, "estudio_projects") || buildDefaultProjects()
  );
  const [hasLoaded, setHasLoaded] = useState(false);
  const inFlightMutationsRef = useRef(0);
  const lastMutationAtRef = useRef(0);
  const loadAbortRef = useRef<AbortController | null>(null);

  const [viewMode, setViewMode] = useState<"cards" | "quadro" | "lista" | "linha">("cards");
  const [activeStageTab, setActiveStageTab] = useState<"all" | StudioColumnId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("todos");
  const [filterPayment, setFilterPayment] = useState("todos");
  const [sortBy, setSortBy] = useState("padrao");

  const [knownClients, setKnownClients] = useState<ClientItem[]>([]);
  const [monthlyGoal, setMonthlyGoal] = useState<number>(10000);

  // Modals & Drag state
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<StudioProject | null>(null);
  const [defaultColumnId, setDefaultColumnId] = useState<StudioColumnId>("iniciacao");
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [sendProjectId, setSendProjectId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<StudioProject | null>(null);
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverColumnId, setDragOverColumnId] = useState<StudioColumnId | null>(null);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [clientToast, setClientToast] = useState<string | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const confirm = useConfirm();

  const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

  const resolveProjectAmount = (p: any): number => {
    if (!p || typeof p !== "object") return 0;
    const direct = Number(p.amount);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const value = Number(p.value);
    if (Number.isFinite(value) && value > 0) return value;
    const cents =
      Number(p.total_cents) ||
      Number(p.contract_value_cents) ||
      Number(p.contractValueCents) ||
      Number(p.amount_cents);
    if (Number.isFinite(cents) && cents > 0) return Number((cents / 100).toFixed(2));
    return Number.isFinite(direct) ? Math.max(0, direct) : 0;
  };

  const resolvePaidAmount = (p: any): number => {
    if (!p || typeof p !== "object") return 0;
    const direct = Number(p.paidAmount ?? p.paid_amount);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const cents = Number(p.paid_cents);
    if (Number.isFinite(cents) && cents > 0) return Number((cents / 100).toFixed(2));
    return 0;
  };

  const normalizeLocalProject = (p: any): StudioProject => ({
    ...p,
    amount: resolveProjectAmount(p),
    paidAmount: resolvePaidAmount(p),
    paymentStatus: p.paymentStatus || "pendente",
    columnId: (p.columnId || p.stageId || "iniciacao") as StudioColumnId,
    projectType: p.projectType || "other",
    deliverables: Array.isArray(p.deliverables) ? p.deliverables : [],
  });

  const loadServerProjects = async (trashMode = showTrash) => {
    try {
      if (loadAbortRef.current) {
        loadAbortRef.current.abort();
      }
      const controller = new AbortController();
      loadAbortRef.current = controller;
      const qs = new URLSearchParams();
      if (searchQuery.trim()) qs.set("q", searchQuery.trim());
      if (trashMode) qs.set("trash", "1");
      const res = await fetch(`/api/projetos?${qs.toString()}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (inFlightMutationsRef.current > 0 || Date.now() - lastMutationAtRef.current < 3000) {
        return;
      }
      if (Array.isArray(data.projects)) {
        let localList: StudioProject[] = [];
        try {
          const rawLocal = localStorage.getItem(STORAGE_KEY);
          if (rawLocal) {
            const parsedLocal = JSON.parse(rawLocal);
            if (Array.isArray(parsedLocal)) {
              localList = parsedLocal.map(normalizeLocalProject);
            }
          }
        } catch {}

        const mapped: StudioProject[] = data.projects.map((p: any) => {
          const localMatch = localList.find(
            (lp) =>
              lp.id === p.id ||
              (p.sourceLeadId && lp.sourceLeadId === p.sourceLeadId)
          );
          const serverAmount = resolveProjectAmount(p);
          const mergedAmount =
            serverAmount > 0 ? serverAmount : localMatch?.amount || 0;
          const serverPaid = resolvePaidAmount(p);
          const mergedPaid =
            serverPaid > 0 ? serverPaid : localMatch?.paidAmount || 0;
          return {
            id: p.id,
            sourceLeadId: p.sourceLeadId || localMatch?.sourceLeadId || undefined,
            title: p.title,
            clientName: p.clientName || localMatch?.clientName || "",
            columnId: (p.stageId || p.columnId || "iniciacao") as StudioColumnId,
            projectType: p.projectType || localMatch?.projectType || "other",
            amount: mergedAmount,
            paidAmount: mergedPaid,
            paymentStatus: p.paymentStatus || localMatch?.paymentStatus || "pendente",
            startDate: p.startDate || localMatch?.startDate || getLocalDateStr(0),
            dueDate: p.dueDate || localMatch?.dueDate || getLocalDateStr(14),
            priorityTag:
              p.priority === "urgent"
                ? "Urgente"
                : p.healthStatus === "at_risk" || p.healthStatus === "overdue"
                ? "Atenção"
                : localMatch?.priorityTag || "Em dia",
            deliverables:
              Array.isArray(p.deliverables) && p.deliverables.length > 0
                ? p.deliverables
                : localMatch?.deliverables || [],
            notes: p.notes ?? localMatch?.notes ?? "",
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
          };
        });

        setProjects(mapped);
        if (!trashMode && !searchQuery.trim()) {
          setOrgSwrCache(activeOrganizationId, "estudio_projects", mapped);
        }
      }
    } catch {}
  };

  const toggleProjectSelection = (id: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkMoveProjects = async (columnId: StudioColumnId) => {
    const prevSnapshot = projects;
    const now = new Date().toISOString();
    const targetIds = [...selectedProjectIds];
    setProjects((prev) =>
      prev.map((p) =>
        targetIds.includes(p.id) ? { ...p, columnId, updatedAt: now } : p
      )
    );
    setSelectedProjectIds([]);

    const dbIds = targetIds.filter(isUuid);
    if (dbIds.length > 0) {
      try {
        const res = await fetch("/api/projetos/bulk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectIds: dbIds, action: { type: "move_stage", stageId: columnId } }),
        });
        if (!res.ok) setProjects(prevSnapshot);
      } catch {
        setProjects(prevSnapshot);
      }
    }
  };

  const handleBulkPaymentProjects = async (paymentStatus: "pago" | "pendente") => {
    const prevSnapshot = projects;
    const now = new Date().toISOString();
    const targetProjects = projects.filter((p) => selectedProjectIds.includes(p.id));
    setProjects((prev) =>
      prev.map((p) =>
        selectedProjectIds.includes(p.id)
          ? {
              ...p,
              paymentStatus,
              paidAmount: paymentStatus === "pago" ? p.amount : 0,
              updatedAt: now,
            }
          : p
      )
    );
    setSelectedProjectIds([]);

    const dbTargets = targetProjects.filter((p) => isUuid(p.id));
    if (dbTargets.length > 0) {
      try {
        const results = await Promise.all(
          dbTargets.map((p) =>
            fetch(`/api/projetos/${p.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                paymentStatus,
                paidAmount: paymentStatus === "pago" ? p.amount : 0,
              }),
            })
          )
        );
        if (results.some((r) => !r.ok)) {
          setProjects(prevSnapshot);
        }
      } catch {
        setProjects(prevSnapshot);
      }
    }
  };

  const handleBulkDeleteProjects = async () => {
    const ok = await confirm({
      title: showTrash ? "Excluir permanentemente?" : "Mover para a Lixeira?",
      description: `Deseja mover ${selectedProjectIds.length} projeto(s) selecionado(s) para a Lixeira? O cliente e a venda original serão preservados.`,
      confirmLabel: "Sim, mover para Lixeira",
    });
    if (!ok) return;
    const prevSnapshot = projects;
    const targetIds = [...selectedProjectIds];
    const nextList = projects.filter((p) => !targetIds.includes(p.id));
    setProjects(nextList);
    setSelectedProjectIds([]);

    const dbIds = targetIds.filter(isUuid);
    if (dbIds.length > 0) {
      inFlightMutationsRef.current += 1;
      lastMutationAtRef.current = Date.now();
      try {
        if (showTrash) {
          const results = await Promise.all(
            dbIds.map((id) => fetch(`/api/projetos/${id}?permanent=1`, { method: "DELETE" }))
          );
          if (results.some((r) => !r.ok)) {
            setProjects(prevSnapshot);
            setClientToast("Erro ao excluir permanentemente um ou mais projetos.");
          }
        } else {
          const res = await fetch("/api/projetos/bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projectIds: dbIds, action: { type: "soft_delete" } }),
          });
          if (!res.ok) {
            const errJson = await res.json().catch(() => null);
            setProjects(prevSnapshot);
            setClientToast(errJson?.error || "Erro ao mover projetos para a Lixeira.");
          }
        }
      } catch {
        setProjects(prevSnapshot);
        setClientToast("Erro de rede ao excluir projetos.");
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        lastMutationAtRef.current = Date.now();
      }
    }
  };

  const handleBulkRestoreProjects = async () => {
    const dbIds = selectedProjectIds.filter(isUuid);
    if (dbIds.length === 0) return;
    await fetch("/api/projetos/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectIds: dbIds, action: { type: "restore" } }),
    });
    setSelectedProjectIds([]);
    loadServerProjects(true);
  };

  const handleExportCsv = () => {
    const qs = new URLSearchParams();
    if (searchQuery.trim()) qs.set("q", searchQuery.trim());
    if (selectedProjectIds.length > 0) qs.set("ids", selectedProjectIds.join(","));
    window.open(`/api/projetos/export?${qs.toString()}`, "_blank");
  };

  const ensureClientExistsForProject = (project: {
    clientName: string;
    title: string;
    notes?: string;
  }) => {
    const cleanName = (project.clientName || "").trim();
    if (!cleanName) return;
    try {
      const raw = localStorage.getItem("@sumios:clients-v2");
      const existing: ClientItem[] = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(existing) ? existing : [];
      const alreadyExists = list.some(
        (c) =>
          c.name.trim().toLowerCase() === cleanName.toLowerCase() ||
          c.contact.trim().toLowerCase() === cleanName.toLowerCase()
      );
      if (alreadyExists) return;

      const phoneMatch = project.notes?.match(/Telefone:\s*([^\n]+)/i);
      const nowIso = new Date().toISOString();
      const newClient: ClientItem = {
        id: `c-${Date.now()}`,
        name: cleanName,
        contact: cleanName,
        email: "",
        phone: phoneMatch ? phoneMatch[1].trim() : "",
        segment: "Outro",
        status: "ativo",
        manualBilled: 0,
        notes: `Cliente criado automaticamente ao finalizar o projeto "${project.title}".`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      localStorage.setItem("@sumios:clients-v2", JSON.stringify([newClient, ...list]));
      window.dispatchEvent(
        new CustomEvent("sumios:data-sync", { detail: { scope: "clients", source: "estudio-page" } })
      );
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "clients", ts: Date.now() });
        ch.close();
      }
      fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          contact: cleanName,
          phone: newClient.phone,
          segment: "Outro",
          status: "ativo",
          notes: newClient.notes,
        }),
      }).catch(() => null);
      setKnownClients((prev) =>
        prev.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())
          ? prev
          : [newClient, ...prev]
      );
      const msg = `Perfil de "${cleanName}" criado automaticamente em Clientes!`;
      setClientToast(msg);
      setTimeout(() => {
        setClientToast((prev) => (prev === msg ? null : prev));
      }, 4500);
    } catch {}
  };

  // Load persisted data & URL filters
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qParam = sp.get("q");
      const viewParam = sp.get("view");
      const typeParam = sp.get("type");
      const payParam = sp.get("payment");
      const sortParam = sp.get("sort");
      const trashParam = sp.get("trash") === "1";
      if (qParam) setSearchQuery(qParam);
      if (viewParam === "cards" || viewParam === "quadro" || viewParam === "lista" || viewParam === "linha") setViewMode(viewParam);
      if (typeParam) setFilterType(typeParam);
      if (payParam) setFilterPayment(payParam);
      if (sortParam) setSortBy(sortParam);
      if (trashParam) setShowTrash(true);

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setProjects(parsed.map(normalizeLocalProject));
        }
      }
      const savedClients = localStorage.getItem("@sumios:clients-v2");
      if (savedClients) {
        const parsedClients = JSON.parse(savedClients);
        if (Array.isArray(parsedClients)) {
          setKnownClients(parsedClients.filter((c: any) => c && typeof c.name === "string"));
        }
      }
      const savedGoal = localStorage.getItem("@sumios:finance-goal-v2");
      if (savedGoal) {
        const num = parseInt(savedGoal, 10);
        if (!isNaN(num) && num > 0) setMonthlyGoal(num);
      }
      loadServerProjects(trashParam);
    } catch {}
    setHasLoaded(true);
  }, []);

  // Sincronizar filtros na URL
  useEffect(() => {
    if (!hasLoaded || typeof window === "undefined") return;
    const sp = new URLSearchParams();
    if (searchQuery.trim()) sp.set("q", searchQuery.trim());
    if (viewMode !== "cards") sp.set("view", viewMode);
    if (filterType !== "todos") sp.set("type", filterType);
    if (filterPayment !== "todos") sp.set("payment", filterPayment);
    if (sortBy !== "padrao") sp.set("sort", sortBy);
    if (showTrash) sp.set("trash", "1");
    const nextUrl = sp.toString() ? `${window.location.pathname}?${sp.toString()}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [searchQuery, viewMode, filterType, filterPayment, sortBy, showTrash, hasLoaded]);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
      window.dispatchEvent(
        new CustomEvent("sumios:data-sync", { detail: { scope: "projects", source: "estudio-page" } })
      );
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "projects", source: "estudio-page", ts: Date.now() });
        ch.close();
      }
    } catch {}
  }, [projects, hasLoaded]);

  useEffect(() => {
    const syncFromExternal = (ev?: Event) => {
      const detail = (ev as CustomEvent | undefined)?.detail;
      if (detail?.source === "estudio-page") return;
      if (inFlightMutationsRef.current > 0 || Date.now() - lastMutationAtRef.current < 3000) {
        return;
      }
      if (ev instanceof StorageEvent && ev.key && ev.key !== STORAGE_KEY && ev.key !== "@sumios:clients-v2") {
        return;
      }
      const scope = detail?.scope;
      if (!scope || scope === "bootstrap" || scope === "projects" || scope === "leads") {
        void loadServerProjects();
      }
      if (!scope || scope === "bootstrap" || scope === "clients") {
        try {
          const savedClients = localStorage.getItem("@sumios:clients-v2");
          if (savedClients) {
            const parsedClients = JSON.parse(savedClients);
            if (Array.isArray(parsedClients)) {
              setKnownClients(parsedClients.filter((c: any) => c && typeof c.name === "string"));
            }
          }
        } catch {}
      }
    };

    window.addEventListener("sumios:data-sync", syncFromExternal);
    window.addEventListener("storage", syncFromExternal);
    let ch: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      ch = new BroadcastChannel("sumios-data-sync");
      ch.onmessage = (msg) => {
        if (msg?.data?.scope === "projects" || msg?.data?.scope === "clients" || msg?.data?.scope === "leads") {
          syncFromExternal(new CustomEvent("sumios:data-sync", { detail: msg.data }));
        }
      };
    }
    return () => {
      window.removeEventListener("sumios:data-sync", syncFromExternal);
      window.removeEventListener("storage", syncFromExternal);
      ch?.close();
    };
  }, []);

  // Real current date helpers
  const todayStr = useMemo(() => getLocalDateStr(0), []);
  const nextWeekStr = useMemo(() => getLocalDateStr(7), []);
  const now = new Date();
  const currentMonthUpper = new Intl.DateTimeFormat("pt-BR", { month: "long" })
    .format(now)
    .toUpperCase();
  const currentMonthShort = new Intl.DateTimeFormat("pt-BR", { month: "short" })
    .format(now)
    .replace(".", "");

  // Filtered & sorted projects
  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = projects.filter((p) => {
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q) ||
        (p.notes && p.notes.toLowerCase().includes(q));
      const matchesType = filterType === "todos" || p.projectType === filterType;
      const matchesPayment =
        filterPayment === "todos" || p.paymentStatus === filterPayment;
      return matchesSearch && matchesType && matchesPayment;
    });

    if (sortBy === "recentes") {
      return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    if (sortBy === "valor") {
      return [...list].sort((a, b) => b.amount - a.amount);
    }
    if (sortBy === "prazo") {
      return [...list].sort((a, b) => (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31"));
    }
    return list;
  }, [projects, searchQuery, filterType, filterPayment, sortBy]);

  // Dynamic metrics
  const metrics = useMemo(() => {
    const active = projects.filter((p) => p.columnId !== "finalizado");
    const finalized = projects.filter((p) => p.columnId === "finalizado");
    const overdue = active.filter((p) => p.dueDate && p.dueDate < todayStr);
    const deliveriesThisWeek = active.filter(
      (p) => p.dueDate && p.dueDate >= todayStr && p.dueDate <= nextWeekStr
    );

    const receivedTotal = projects.reduce((acc, p) => {
      if (p.paymentStatus === "pago") return acc + p.amount;
      if (p.paymentStatus === "parcelado") return acc + (p.paidAmount || 0);
      return acc;
    }, 0);

    const receivableProjects = projects.filter((p) => {
      if (p.paymentStatus === "pendente") return p.amount > 0;
      if (p.paymentStatus === "parcelado") return p.amount - (p.paidAmount || 0) > 0;
      return false;
    });

    const receivableTotal = receivableProjects.reduce((acc, p) => {
      if (p.paymentStatus === "pendente") return acc + p.amount;
      return acc + Math.max(0, p.amount - (p.paidAmount || 0));
    }, 0);

    const finalizedTotal = finalized.reduce((acc, p) => acc + p.amount, 0);
    const goalPercent = monthlyGoal > 0 ? Math.min(100, Math.round((receivedTotal / monthlyGoal) * 100)) : 0;

    return {
      totalCount: projects.length,
      activeCount: active.length,
      overdueCount: overdue.length,
      deliveriesThisWeekCount: deliveriesThisWeek.length,
      receivedTotal,
      receivableTotal,
      receivableCount: receivableProjects.length,
      finalizedCount: finalized.length,
      finalizedTotal,
      goalPercent,
    };
  }, [projects, todayStr, nextWeekStr, monthlyGoal]);

  // Handlers
  const openCreateModal = (colId: StudioColumnId = "iniciacao") => {
    setEditingProject(null);
    setDefaultColumnId(colId);
    setIsProjectModalOpen(true);
  };

  const openEditModal = (project: StudioProject) => {
    setEditingProject(project);
    setDefaultColumnId(project.columnId);
    setIsProjectModalOpen(true);
  };

  const handleSaveProject = async (
    data: Omit<StudioProject, "id" | "createdAt" | "updatedAt">
  ) => {
    const nowIso = new Date().toISOString();
    if (editingProject) {
      const prevSnapshot = projects;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === editingProject.id
            ? { ...p, ...data, sourceLeadId: p.sourceLeadId, updatedAt: nowIso }
            : p
        )
      );
      if (isUuid(editingProject.id)) {
        const totalCents = Math.round(Number(data.amount || 0) * 100);
        try {
          const r = await fetch(`/api/projetos/${editingProject.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: data.title,
              clientName: data.clientName,
              stageId: data.columnId,
              projectType: data.projectType,
              amount: data.amount,
              total_cents: totalCents,
              contractValueCents: totalCents,
              paidAmount: data.paidAmount,
              paymentStatus: data.paymentStatus,
              dueDate: data.dueDate,
              startDate: data.startDate,
              notes: data.notes,
            }),
          });
          if (!r.ok) {
            setProjects(prevSnapshot);
          } else {
            const res = await r.json().catch(() => null);
            if (res?.project) {
              const serverAmount = resolveProjectAmount(res.project);
              setProjects((prev) =>
                prev.map((p) =>
                  p.id === editingProject.id
                    ? {
                        ...p,
                        amount: serverAmount > 0 ? serverAmount : data.amount,
                        paidAmount:
                          resolvePaidAmount(res.project) > 0
                            ? resolvePaidAmount(res.project)
                            : data.paidAmount,
                        paymentStatus: res.project.paymentStatus || data.paymentStatus,
                        updatedAt: res.project.updatedAt || p.updatedAt,
                      }
                    : p
                )
              );
            }
          }
        } catch {
          setProjects(prevSnapshot);
        }
      }

      // Sincroniza alterações com a aba Leads (@sumios:leads-data-v2) se o card existir lá
      try {
        const rawLeads = localStorage.getItem("@sumios:leads-data-v2");
        if (rawLeads) {
          const parsedLeads = JSON.parse(rawLeads);
          if (Array.isArray(parsedLeads)) {
            let changed = false;
            const nextLeads = parsedLeads.map((l: any) => {
              const isLinked =
                (editingProject.sourceLeadId && l.id === editingProject.sourceLeadId) ||
                (!editingProject.sourceLeadId &&
                  l.title?.toLowerCase() === editingProject.title.toLowerCase() &&
                  l.clientName?.toLowerCase() === editingProject.clientName.toLowerCase());
              if (!isLinked) return l;
              changed = true;
              return {
                ...l,
                title: data.title,
                clientName: data.clientName,
                value: data.amount,
                notes: data.notes ?? l.notes,
                updatedAt: "Atualizado agora",
              };
            });
            if (changed) {
              localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(nextLeads));
            }
          }
        }
      } catch {}
    } else {
      const tempId = `p-${Date.now()}`;
      const newProj: StudioProject = {
        ...data,
        id: tempId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setProjects((prev) => [newProj, ...prev]);
      fetch("/api/projetos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: data.title,
          clientName: data.clientName,
          stageId: data.columnId,
          projectType: data.projectType,
          amount: data.amount,
          total_cents: Math.round(Number(data.amount || 0) * 100),
          paidAmount: data.paidAmount,
          paymentStatus: data.paymentStatus,
          startDate: data.startDate,
          dueDate: data.dueDate,
          notes: data.notes,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res?.project?.id) {
            const serverAmount = resolveProjectAmount(res.project);
            setProjects((prev) =>
              prev.map((p) =>
                p.id === tempId
                  ? {
                      ...p,
                      id: res.project.id,
                      amount: serverAmount > 0 ? serverAmount : data.amount,
                    }
                  : p
              )
            );
          }
        })
        .catch(() => null);
    }

    if (data.columnId === "finalizado") {
      ensureClientExistsForProject(data);
    }
  };

  const handleUseTemplate = (tpl: ProjectTemplate) => {
    const nowIso = new Date().toISOString();
    const newProj: StudioProject = {
      id: `p-${Date.now()}`,
      title: tpl.title,
      clientName: "Novo Cliente",
      columnId: "iniciacao",
      projectType: tpl.projectType,
      amount: tpl.suggestedAmount,
      paidAmount: 0,
      paymentStatus: "pendente",
      startDate: getLocalDateStr(0),
      dueDate: getLocalDateStr(tpl.estimatedDays),
      priorityTag: "Em dia",
      deliverables: tpl.deliverables.map((text, idx) => ({
        id: `deliv-${Date.now()}-${idx}`,
        text,
        done: false,
      })),
      notes: tpl.description,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    setProjects((prev) => [newProj, ...prev]);
    setEditingProject(newProj);
    setIsProjectModalOpen(true);
  };

  const handleMoveColumn = async (projectId: string, targetColumnId: StudioColumnId) => {
    const prevSnapshot = projects;
    const nowIso = new Date().toISOString();
    const targetProject = projects.find((p) => p.id === projectId);
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, columnId: targetColumnId, updatedAt: nowIso } : p
      )
    );
    if (targetColumnId === "finalizado" && targetProject) {
      ensureClientExistsForProject(targetProject);
    }
    if (isUuid(projectId)) {
      try {
        const res = await fetch(`/api/projetos/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stageId: targetColumnId }),
        });
        if (!res.ok) setProjects(prevSnapshot);
      } catch {
        setProjects(prevSnapshot);
      }
    }
  };

  const handleToggleDeliverable = async (projectId: string, deliverableId: string) => {
    const prevSnapshot = projects;
    const targetProject = projects.find((p) => p.id === projectId);
    const targetDel = targetProject?.deliverables.find((d) => d.id === deliverableId);
    const nextDone = targetDel ? !targetDel.done : true;
    const nowIso = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          updatedAt: nowIso,
          deliverables: p.deliverables.map((d) =>
            d.id === deliverableId ? { ...d, done: nextDone } : d
          ),
        };
      })
    );

    if (isUuid(projectId) && isUuid(deliverableId)) {
      try {
        const res = await fetch(`/api/projetos/${projectId}/deliverables`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ deliverableId, completed: nextDone }),
        });
        if (!res.ok) setProjects(prevSnapshot);
      } catch {
        setProjects(prevSnapshot);
      }
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    const idToDelete = deleteConfirm.id;
    const prevSnapshot = projects;
    const nextList = projects.filter((p) => p.id !== idToDelete);
    setProjects(nextList);
    setDeleteConfirm(null);
    if (isUuid(idToDelete)) {
      inFlightMutationsRef.current += 1;
      lastMutationAtRef.current = Date.now();
      try {
        const res = await fetch(
          `/api/projetos/${idToDelete}${showTrash ? "?permanent=1" : ""}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          setProjects(prevSnapshot);
          setClientToast(errJson?.error || "Não foi possível excluir o projeto no banco.");
        } else {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
          } catch {}
        }
      } catch {
        setProjects(prevSnapshot);
        setClientToast("Erro de rede ao excluir projeto.");
      } finally {
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        lastMutationAtRef.current = Date.now();
      }
    }
  };

  const getTagBadgeClass = (tag?: StudioProject["priorityTag"]) => {
    if (tag === "Urgente") return "bg-[#ffdcd5] text-[#7f1d1d]";
    if (tag === "Atenção") return "bg-[#ffe9a8] text-[#78350f]";
    if (tag === "Em dia") return "bg-[#d8f3e5] text-[#14532d]";
    return "bg-[#f4f5f9] text-[#475569]";
  };

  const formatShortDate = (dateStr?: string) => {
    if (!dateStr) return "Sem prazo";
    const parts = dateStr.split("-");
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}`;
  };

  // Timeline groups
  const timelineGroups = useMemo(() => {
    const overdue: StudioProject[] = [];
    const thisWeek: StudioProject[] = [];
    const upcoming: StudioProject[] = [];
    const noDate: StudioProject[] = [];
    const finished: StudioProject[] = [];

    for (const p of filteredProjects) {
      if (p.columnId === "finalizado") {
        finished.push(p);
      } else if (!p.dueDate) {
        noDate.push(p);
      } else if (p.dueDate < todayStr) {
        overdue.push(p);
      } else if (p.dueDate <= nextWeekStr) {
        thisWeek.push(p);
      } else {
        upcoming.push(p);
      }
    }

    return [
      { id: "overdue", title: "Atrasados", badgeClass: "bg-[#ffdcd5] text-[#7f1d1d]", items: overdue },
      { id: "week", title: "Entregas nesta semana", badgeClass: "bg-[#ffe9a8] text-[#78350f]", items: thisWeek },
      { id: "upcoming", title: "Próximos prazos", badgeClass: "bg-[#cff0f8] text-[#0c4a6e]", items: upcoming },
      { id: "nodate", title: "Sem prazo definido", badgeClass: "bg-[#f4f5f9] text-[#475569]", items: noDate },
      { id: "finished", title: "Finalizados", badgeClass: "bg-[#d8f3e5] text-[#14532d]", items: finished },
    ].filter((g) => g.items.length > 0);
  }, [filteredProjects, todayStr, nextWeekStr]);

  return (
    <div className="space-y-4 pb-12">
      {/* Frame Principal Estilo Offers (SumiOS DS, sem sombras) */}
      <div className="bg-white border border-[#eef0f6] rounded-[28px] p-4 sm:p-6 space-y-5">
        {/* Header Row: Título à esquerda + Ações & Busca à direita */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#18181b] tracking-tight">
              Projetos
            </h1>
            <span className="px-2.5 py-1 rounded-full bg-[#f4f5f9] text-[#64748b] text-xs font-bold tabular-nums">
              <AnimatedNumber value={metrics.activeCount} format={(v) => `${Math.round(v)} ativo(s)`} />
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="w-full sm:w-52">
              <Input
                isSearch
                placeholder="Buscar projeto ou cliente"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <SlidingSegmentedControl
              layoutId="estudio-view-pill"
              value={viewMode}
              onChange={setViewMode}
              activeClassName="bg-white"
              activeTextClassName="text-[#18181b]"
              options={[
                { id: "cards", label: "Cards", icon: <Briefcase className="w-3.5 h-3.5" strokeWidth={1.8} /> },
                { id: "quadro", label: "Quadro", icon: <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.8} /> },
                { id: "lista", label: "Lista", icon: <List className="w-3.5 h-3.5" strokeWidth={1.8} /> },
                { id: "linha", label: "Linha", icon: <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.8} /> },
              ]}
            />

            <button
              type="button"
              onClick={() => setIsTemplatesOpen(true)}
              className="px-3.5 py-2 rounded-full border border-[#eef0f6] bg-white hover:bg-[#f8f9fc] text-[#475569] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Modelos</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !showTrash;
                setShowTrash(next);
                loadServerProjects(next);
              }}
              className={`px-3.5 py-2 rounded-full border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                showTrash
                  ? "bg-[#18181b] text-white border-[#18181b]"
                  : "bg-white text-[#475569] border-[#eef0f6] hover:bg-[#f8f9fc]"
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{showTrash ? "Sair Lixeira" : "Lixeira"}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3.5 py-2 rounded-full border border-[#eef0f6] bg-white hover:bg-[#f8f9fc] text-[#475569] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateModal("iniciacao")}
              className="px-4 py-2 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
              <span>Novo projeto</span>
            </button>
          </div>
        </div>

      {/* VIEW 0: CARDS (CLONE DO DESIGN OFFERS COM PALETA SUMIOS) */}
      {viewMode === "cards" && (() => {
        const tabProjects =
          activeStageTab === "all"
            ? filteredProjects
            : filteredProjects.filter((p) => p.columnId === activeStageTab);

        const stageTabs: Array<{
          id: "all" | StudioColumnId;
          label: string;
          count: number;
        }> = [
          { id: "all", label: "Todos os projetos", count: filteredProjects.length },
          ...STUDIO_COLUMNS.map((col) => ({
            id: col.id,
            label: col.title,
            count: filteredProjects.filter((p) => p.columnId === col.id).length,
          })),
        ];

        return (
          <section className="space-y-0">
            {/* Folder-style Pill Tabs conectadas ao container */}
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div className="flex flex-wrap items-end gap-1.5">
                {stageTabs.map((tab) => {
                  const isActive = activeStageTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveStageTab(tab.id)}
                      className={`flex items-center gap-2 pl-2.5 pr-3.5 py-2 border text-xs font-bold transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#f8f9fc] border-[#eef0f6] border-b-[#f8f9fc] rounded-t-[20px] -mb-[1px] z-10 text-[#18181b]"
                          : "bg-white border-transparent text-[#64748b] hover:text-[#18181b] rounded-full mb-1.5"
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center ${
                          isActive ? "bg-[#6c63ff] text-white" : "bg-[#f4f5f9] text-[#64748b]"
                        }`}
                      >
                        <Briefcase className="w-3.5 h-3.5" />
                      </span>
                      <span>{tab.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                          isActive
                            ? "bg-[#f1effe] text-[#6c63ff]"
                            : "bg-[#f4f5f9] text-[#475569]"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {clientToast && (
                <div className="mb-2 px-3 py-1.5 rounded-full bg-[#d8f3e5] text-[#14532d] text-xs font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{clientToast}</span>
                </div>
              )}
            </div>

            {/* Soft Container + 3-Column Card Grid */}
            <ScrollReveal>
              <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-[24px] rounded-tl-none p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-extrabold text-[#18181b] tracking-tight">
                  {stageTabs.find((t) => t.id === activeStageTab)?.label || "Todos os projetos"}
                </h2>
                <span className="text-xs font-semibold text-[#64748b]">
                  {tabProjects.length} {tabProjects.length === 1 ? "projeto" : "projetos"}
                </span>
              </div>

              {tabProjects.length === 0 ? (
                <div className="bg-white border border-[#eef0f6] rounded-[24px] py-14 text-center">
                  <p className="text-sm font-bold text-[#18181b]">Nenhum projeto nesta etapa</p>
                  <p className="text-xs text-[#64748b] mt-1">
                    Crie um novo projeto ou ajuste os filtros acima.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {tabProjects.map((project) => {
                    const isSelected = selectedProjectIds.includes(project.id);
                    const isFinalized = project.columnId === "finalizado";
                    const priorityBadge =
                      project.priorityTag === "Urgente"
                        ? { label: "Urgente", cls: "bg-[#ffdcd5] text-[#7f1d1d]" }
                        : project.priorityTag === "Atenção"
                        ? { label: "Atenção", cls: "bg-[#ffe9a8] text-[#78350f]" }
                        : isFinalized
                        ? { label: "Entregue", cls: "bg-[#d8f3e5] text-[#14532d]" }
                        : { label: "Em dia", cls: "bg-[#f1effe] text-[#6c63ff]" };

                    const initials = (project.clientName || project.title || "PR")
                      .split(" ")
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((w) => w[0]?.toUpperCase())
                      .join("");

                    return (
                      <div
                        key={project.id}
                        className={`bg-white rounded-[24px] border p-5 flex flex-col justify-between gap-4 transition-colors ${
                          isSelected ? "border-[#6c63ff] ring-2 ring-[#6c63ff]/15" : "border-[#eef0f6]"
                        }`}
                      >
                        {/* Card Header: Client Avatar + Name + Priority Flag Pill */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleProjectSelection(project.id)}
                              className="w-4 h-4 rounded border-[#cbd5e1] accent-[#6c63ff] cursor-pointer shrink-0"
                            />
                            <div className="w-8 h-8 rounded-full bg-[#18181b] text-white flex items-center justify-center text-[11px] font-extrabold shrink-0">
                              {initials || "PR"}
                            </div>
                            <span className="text-sm font-bold text-[#18181b] truncate">
                              {project.clientName || "Cliente não informado"}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 shrink-0 ${priorityBadge.cls}`}
                          >
                            <Flag className="w-3 h-3" />
                            <span>{priorityBadge.label}</span>
                          </span>
                        </div>

                        {/* 2-Column Metadata Boxes */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748b]">
                              <Briefcase className="w-3 h-3" />
                              <span>Tipo · Valor</span>
                            </div>
                            <p className="text-xs font-extrabold text-[#18181b] mt-1 truncate">
                              {PROJECT_TYPE_LABELS[project.projectType]} · {maskCurrency(formatBRL(project.amount))}
                            </p>
                          </div>
                          <div className="bg-[#f8f9fc] border border-[#eef0f6] rounded-2xl px-3 py-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748b]">
                              <CalendarDays className="w-3 h-3" />
                              <span>Prazo</span>
                            </div>
                            <p className="text-xs font-extrabold text-[#18181b] mt-1 truncate">
                              {formatShortDate(project.dueDate)}
                            </p>
                          </div>
                        </div>

                        {/* Title + 2-Line Description */}
                        <div>
                          <h3 className="text-[15px] font-extrabold text-[#18181b] leading-snug line-clamp-1">
                            {project.title}
                          </h3>
                          <p className="text-xs text-[#64748b] mt-1 leading-relaxed line-clamp-2 min-h-[36px]">
                            {project.notes?.trim() ||
                              `Etapa atual: ${
                                STUDIO_COLUMNS.find((c) => c.id === project.columnId)?.title ||
                                "Iniciação"
                              }.`}
                          </p>
                        </div>

                        {/* Bottom 2-Button Pill Row */}
                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(project)}
                            className="rounded-full bg-[#f4f5f9] hover:bg-[#eef0f6] text-[#18181b] text-xs font-bold py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Info className="w-3.5 h-3.5" />
                            <span>Ver detalhes</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleMoveColumn(
                                project.id,
                                isFinalized ? "desenvolvimento" : "finalizado"
                              )
                            }
                            className={`rounded-full text-xs font-bold py-2.5 px-3 flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                              isFinalized
                                ? "bg-[#d8f3e5] hover:bg-[#bbf7d0] text-[#14532d]"
                                : "bg-[#18181b] hover:bg-[#27272a] text-white"
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isFinalized ? "Reabrir" : "Finalizar"}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            </ScrollReveal>
          </section>
        );
      })()}

      {/* VIEW 1: QUADRO (KANBAN + DRAG & DROP — MESMO DESIGN DE LEADS) */}
      {viewMode === "quadro" && (
        <section className="flex gap-4 overflow-x-auto snap-x snap-mandatory sm:snap-none pb-8 pt-2 no-scrollbar items-start min-h-[480px]">
          {STUDIO_COLUMNS.map((column, colIndex) => {
            const colCards = filteredProjects.filter((p) => p.columnId === column.id);
            const colTotalValue = colCards.reduce((acc, p) => acc + (p.amount || 0), 0);
            const isDropTarget = dragOverColumnId === column.id;
            const cardPastelThemes = [
              { bg: "#dbeafe", border: "#bfdbfe", accent: "#2563eb" },
              { bg: "#ede9fe", border: "#ddd6fe", accent: "#6c63ff" },
              { bg: "#ffedd5", border: "#fed7aa", accent: "#ea580c" },
              { bg: "#ffe4e6", border: "#fecdd3", accent: "#e11d48" },
              { bg: "#d1fae5", border: "#a7f3d0", accent: "#059669" },
              { bg: "#cffafe", border: "#a5f3fc", accent: "#0891b2" },
            ];

            return (
              <div
                key={column.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverColumnId(column.id);
                }}
                onDragLeave={() => setDragOverColumnId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverColumnId(null);
                  if (draggedProjectId) {
                    handleMoveColumn(draggedProjectId, column.id);
                    setDraggedProjectId(null);
                  }
                }}
                className={`flex flex-col flex-1 min-w-[82vw] sm:min-w-[300px] max-w-[340px] snap-center rounded-[24px] p-4 transition-all duration-200 select-none ${
                  isDropTarget
                    ? "bg-[#f1effe] border-2 border-[#6c63ff] shadow-lg scale-[1.01]"
                    : "bg-[#f1f3f9]/85 border border-[#eef0f6] hover:border-[#d8dce8]"
                }`}
              >
                {/* Cabeçalho idêntico ao Kanban de Leads */}
                <div className="flex items-center justify-between pb-1 px-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ChevronRight className="w-3.5 h-3.5 text-[#18181b] shrink-0" />
                    <h3 className="text-[14.5px] font-bold text-[#18181b] tracking-tight truncate">
                      {column.title}
                    </h3>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#475569] border border-[#eef0f6] shrink-0">
                      {colCards.length}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => openCreateModal(column.id)}
                    title="Adicionar projeto nesta etapa"
                    className="w-7 h-7 rounded-full hover:bg-black/5 text-[#475569] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                {/* Subtítulo + Total financeiro da coluna */}
                <div className="flex items-center justify-between px-1 pb-3 text-[12px] text-[#64748b]">
                  <p className="truncate">{column.subtitle}</p>
                  {colTotalValue > 0 && (
                    <span className="font-bold text-[11px] text-[#475569] shrink-0 ml-1 tabular-nums">
                      {maskCurrency(formatBRL(colTotalValue))}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 flex-1 min-h-[220px] max-h-[calc(100dvh-300px)] overflow-y-auto pr-1">
                  {colCards.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-6 border border-dashed border-[#cbd5e1] rounded-[18px] text-center text-[#64748b] bg-white/50">
                      <p className="text-xs">Nenhum projeto nesta etapa</p>
                      <button
                        type="button"
                        onClick={() => openCreateModal(column.id)}
                        className="text-[11px] font-bold text-[#6c63ff] hover:underline mt-1 cursor-pointer"
                      >
                        + Criar primeiro
                      </button>
                    </div>
                  ) : (
                    colCards.map((card, cardIdx) => {
                      const totalDeliv = card.deliverables.length;
                      const doneDeliv = card.deliverables.filter((d) => d.done).length;
                      const progressPct =
                        totalDeliv > 0
                          ? Math.round((doneDeliv / totalDeliv) * 100)
                          : Math.min(
                              100,
                              Math.max(15, Math.round(((colIndex + 1) / STUDIO_COLUMNS.length) * 100))
                            );
                      const filledDots = Math.max(1, Math.round((progressPct / 100) * 10));
                      const isOverdue =
                        card.columnId !== "finalizado" &&
                        Boolean(card.dueDate && card.dueDate < todayStr);
                      const payMeta = PAYMENT_STATUS_META[card.paymentStatus];
                      const isSelected = selectedProjectIds.includes(card.id);
                      const theme = cardPastelThemes[(colIndex + cardIdx) % cardPastelThemes.length];

                      return (
                        <div
                          key={card.id}
                          draggable
                          onDragStart={() => setDraggedProjectId(card.id)}
                          onDragEnd={() => {
                            setDraggedProjectId(null);
                            setDragOverColumnId(null);
                          }}
                          onClick={() => openEditModal(card)}
                          style={{
                            backgroundColor: theme.bg,
                            borderColor: isSelected ? "#6c63ff" : theme.border,
                          }}
                          className={`border rounded-[18px] p-3.5 cursor-grab active:cursor-grabbing transition-all duration-200 group hover:shadow-md relative ${
                            draggedProjectId === card.id ? "opacity-40 scale-95" : ""
                          } ${isSelected ? "ring-2 ring-[#6c63ff]/40" : ""}`}
                        >
                          {/* Topo do Card: #Tags brancas + botão de seleção */}
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                              <span className="px-2 py-0.5 rounded-full bg-white/90 text-[#334155] text-[10.5px] font-semibold">
                                #{PROJECT_TYPE_LABELS[card.projectType]}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-white/90 text-[#334155] text-[10.5px] font-semibold truncate max-w-[120px]">
                                #{card.clientName.split(" ")[0] || "cliente"}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleProjectSelection(card.id);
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

                          {/* Título e Cliente */}
                          <h4 className="text-[14px] font-bold text-[#18181b] leading-snug mt-2">
                            {card.title}
                          </h4>
                          <p className="text-[11.5px] text-[#475569] mt-1 font-medium line-clamp-2 leading-relaxed">
                            {totalDeliv > 0
                              ? `${card.clientName} · ${doneDeliv}/${totalDeliv} entregáveis`
                              : card.clientName}
                          </p>

                          {/* Barra de Progresso com 10 bolinhas (idêntica a Leads) */}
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

                          {/* Rodapé: Status + Data + Valor + Ações */}
                          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-black/5 text-[10.5px]">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span className={`px-2 py-0.5 rounded-lg font-bold ${payMeta.badgeClass}`}>
                                {payMeta.label}
                              </span>
                              {card.dueDate && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-bold ${
                                    isOverdue ? "bg-red-50 text-red-600" : "bg-white/85 text-[#475569]"
                                  }`}
                                >
                                  <Clock className="w-2.5 h-2.5" />
                                  {formatShortDate(card.dueDate)}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/85 text-[#14532d] font-extrabold tabular-nums">
                                <Paperclip className="w-3 h-3" />
                                <span>{maskCurrency(formatBRL(card.amount))}</span>
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSendProjectId(card.id);
                                  setIsSendModalOpen(true);
                                }}
                                title="Enviar atualização ao cliente"
                                className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-full bg-white/90 hover:text-[#6c63ff] text-[#475569] flex items-center justify-center cursor-pointer transition-opacity"
                              >
                                <Send className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteConfirm(card);
                                }}
                                title="Excluir projeto"
                                className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-full bg-white/90 hover:text-red-500 text-[#475569] flex items-center justify-center cursor-pointer transition-opacity"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openCreateModal(column.id)}
                  className="mt-3 w-full py-2.5 rounded-full border border-dashed border-[#cbd5e1] text-[13px] font-semibold text-[#64748b] hover:text-[#6c63ff] hover:border-[#6c63ff] hover:bg-white transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>Adicionar projeto</span>
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* VIEW 2: LISTA */}
      {viewMode === "lista" && (
        <section className="bg-white border border-[#eef0f6] rounded-[24px] overflow-hidden shadow-sm">
          {filteredProjects.length === 0 ? (
            <div className="p-12 text-center text-xs text-[#64748b]">
              Nenhum projeto encontrado com os filtros atuais.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#eef0f6] text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] bg-[#f8f9fc]/60">
                    <th className="pl-5 pr-2 py-4 w-10">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProjectIds(
                            selectedProjectIds.length === filteredProjects.length
                              ? []
                              : filteredProjects.map((p) => p.id)
                          )
                        }
                        title="Selecionar todos"
                        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                          filteredProjects.length > 0 &&
                          selectedProjectIds.length === filteredProjects.length
                            ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                            : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                        }`}
                      >
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                      </button>
                    </th>
                    <th className="px-4 py-4">Projeto</th>
                    <th className="px-4 py-4">Cliente</th>
                    <th className="px-4 py-4">Etapa</th>
                    <th className="px-4 py-4">Entrega</th>
                    <th className="px-4 py-4">Progresso</th>
                    <th className="px-4 py-4">Valor</th>
                    <th className="px-6 py-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef0f6] text-xs">
                  {filteredProjects.map((p) => {
                    const totalDeliv = p.deliverables.length;
                    const doneDeliv = p.deliverables.filter((d) => d.done).length;
                    const payMeta = PAYMENT_STATUS_META[p.paymentStatus];
                    const isOverdue =
                      p.columnId !== "finalizado" && Boolean(p.dueDate && p.dueDate < todayStr);

                    const isSelected = selectedProjectIds.includes(p.id);

                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-[#f8f9fc]/70 transition-colors ${
                          isSelected ? "bg-[#f1effe]/60" : ""
                        }`}
                      >
                        <td className="pl-5 pr-2 py-4 w-10">
                          <button
                            type="button"
                            onClick={() => toggleProjectSelection(p.id)}
                            className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#6c63ff] border-[#6c63ff] text-white"
                                : "border-[#cbd5e1] bg-white text-transparent hover:border-[#6c63ff]"
                            }`}
                          >
                            <Check className="w-3 h-3" strokeWidth={2.5} />
                          </button>
                        </td>
                        <td className="px-4 py-4">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="font-bold text-sm text-[#18181b] hover:text-[#6c63ff] text-left cursor-pointer"
                          >
                            {p.title}
                          </button>
                          <span className="block text-[11px] text-[#64748b]">
                            {PROJECT_TYPE_LABELS[p.projectType]}
                          </span>
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#475569]">
                          {p.clientName}
                        </td>
                        <td className="px-4 py-4">
                          <SelectPill
                            compact
                            value={p.columnId}
                            onChange={(val) =>
                              handleMoveColumn(p.id, val as StudioColumnId)
                            }
                            options={STUDIO_COLUMNS.map((c) => ({
                              value: c.id,
                              label: c.title,
                            }))}
                            className="w-44"
                          />
                        </td>
                        <td className="px-4 py-4">
                          <span
                            className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                              isOverdue
                                ? "bg-red-50 text-red-600"
                                : "bg-[#f4f5f9] text-[#475569]"
                            }`}
                          >
                            {formatShortDate(p.dueDate)}
                          </span>
                        </td>
                        <td className="px-4 py-4 font-semibold text-[#475569]">
                          {totalDeliv > 0 ? `${doneDeliv}/${totalDeliv} itens` : "—"}
                        </td>
                        <td className="px-4 py-4">
                          <div className="font-extrabold text-[#18181b]">
                            {maskCurrency(formatBRL(p.amount))}
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${payMeta.badgeClass}`}
                          >
                            {payMeta.label}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-2 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#475569] cursor-pointer"
                              title="Editar"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirm(p)}
                              className="p-2 rounded-full bg-[#f4f5f9] hover:bg-red-50 hover:text-red-500 text-[#475569] cursor-pointer"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* VIEW 3: LINHA DO TEMPO */}
      {viewMode === "linha" && (
        <section className="space-y-6">
          {timelineGroups.length === 0 ? (
            <div className="rounded-[24px] p-12 bg-white border border-[#eef0f6] text-center text-xs text-[#64748b] shadow-sm">
              Nenhum projeto encontrado na linha do tempo.
            </div>
          ) : (
            timelineGroups.map((group) => (
              <div key={group.id} className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <span className={`px-3 py-1 rounded-full text-xs font-extrabold ${group.badgeClass}`}>
                    {group.title}
                  </span>
                  <span className="text-xs font-bold text-[#94a3b8]">
                    {group.items.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {group.items.map((p) => {
                    const colMeta = STUDIO_COLUMNS.find((c) => c.id === p.columnId);
                    const totalDeliv = p.deliverables.length;
                    const doneDeliv = p.deliverables.filter((d) => d.done).length;
                    const pct = totalDeliv > 0 ? Math.round((doneDeliv / totalDeliv) * 100) : 0;

                    return (
                      <div
                        key={p.id}
                        className="bg-white border border-[#eef0f6] hover:border-[#6c63ff]/40 rounded-[22px] p-5 shadow-2xs space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${colMeta?.dotColor || "bg-[#6c63ff]"}`} />
                              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">
                                {colMeta?.title}
                              </span>
                            </div>
                            <h4
                              onClick={() => openEditModal(p)}
                              className="text-base font-bold text-[#18181b] hover:text-[#6c63ff] cursor-pointer mt-0.5 truncate"
                            >
                              {p.title}
                            </h4>
                            <p className="text-xs text-[#64748b]">{p.clientName}</p>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-xs font-extrabold text-[#18181b] block">
                              {maskCurrency(formatBRL(p.amount))}
                            </span>
                            <span className="text-[11px] text-[#64748b] flex items-center justify-end gap-1 mt-0.5">
                              <span>{formatShortDate(p.startDate)}</span>
                              <ArrowRight className="w-3 h-3" />
                              <span className="font-bold text-[#18181b]">{formatShortDate(p.dueDate)}</span>
                            </span>
                          </div>
                        </div>

                        {totalDeliv > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#64748b]">
                              <span>Entregáveis ({doneDeliv}/{totalDeliv})</span>
                              <span>{pct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#f1f5f9] overflow-hidden">
                              <div
                                className="h-full bg-[#6c63ff] rounded-full transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {p.deliverables.map((d) => (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => handleToggleDeliverable(p.id, d.id)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                    d.done
                                      ? "bg-[#d8f3e5] text-[#14532d] line-through"
                                      : "bg-[#f4f5f9] text-[#475569] hover:bg-[#ece8fd] hover:text-[#4c1d95]"
                                  }`}
                                >
                                  {d.done ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : (
                                    <AlertTriangle className="w-3 h-3 opacity-40" />
                                  )}
                                  <span>{d.text}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {/* Modals */}
      <ProjectModal
        isOpen={isProjectModalOpen}
        onClose={() => {
          setIsProjectModalOpen(false);
          setEditingProject(null);
        }}
        onSave={handleSaveProject}
        projectToEdit={editingProject}
        defaultColumnId={defaultColumnId}
        knownClients={knownClients}
      />

      <TemplatesModal
        isOpen={isTemplatesOpen}
        onClose={() => setIsTemplatesOpen(false)}
        onSelectTemplate={handleUseTemplate}
      />

      <SendClientModal
        isOpen={isSendModalOpen}
        onClose={() => setIsSendModalOpen(false)}
        projects={projects}
        initialProjectId={sendProjectId}
      />

      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 select-none">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setDeleteConfirm(null)}
          />
          <div className="relative w-full max-w-sm bg-white border border-[#eef0f6] rounded-[26px] p-6 shadow-2xl z-10 animate-scale-in text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" strokeWidth={2} />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-[#18181b]">Tem certeza?</h3>
              <p className="text-xs text-[#64748b] break-words">
                Deseja excluir o projeto{" "}
                <span className="font-semibold text-[#18181b]">{deleteConfirm.title}</span>?
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button variant="ghost" size="sm" onClick={() => setDeleteConfirm(null)}>
                Não
              </Button>
              <Button
                variant="primary"
                size="sm"
                className="!bg-red-500 hover:!bg-red-600"
                onClick={confirmDelete}
              >
                Sim, excluir
              </Button>
            </div>
          </div>
        </div>
      )}

      {clientToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#18181b] text-white text-xs font-semibold px-4 py-3 rounded-2xl shadow-xl border border-white/10 flex items-center gap-3">
          <span>{clientToast}</span>
          <Link
            href="/clientes"
            className="px-3 py-1 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white font-bold text-[11px] flex items-center gap-1"
          >
            <span>Abrir Clientes</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      <BulkActionBar
        selectedCount={selectedProjectIds.length}
        totalCount={filteredProjects.length}
        onSelectAll={() => setSelectedProjectIds(filteredProjects.map((p) => p.id))}
        onClear={() => setSelectedProjectIds([])}
      >
        {showTrash ? (
          <button
            type="button"
            onClick={handleBulkRestoreProjects}
            className="px-3 py-1.5 rounded-full bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Restaurar</span>
          </button>
        ) : (
          <>
            {STUDIO_COLUMNS.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => handleBulkMoveProjects(col.id)}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {col.title}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleBulkPaymentProjects("pago")}
              className="px-3 py-1.5 rounded-full bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Pago
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={handleBulkDeleteProjects}
              className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </>
        )}
      </BulkActionBar>
      </div>
    </div>
  );
}
