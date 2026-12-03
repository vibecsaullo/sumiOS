"use client";

import React, { useState, useEffect, useMemo } from "react";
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
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BulkActionBar } from "@/components/ui/bulk-action-bar";
import { useConfirm } from "@/components/ui/confirm-dialog";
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
import { ProjectModal } from "@/components/estudio/project-modal";
import { TemplatesModal } from "@/components/estudio/templates-modal";
import { SendClientModal } from "@/components/estudio/send-client-modal";

const STORAGE_KEY = "@sumios:studio-projects-v2";

function buildDefaultProjects(): StudioProject[] {
  return [];
}

export default function EstudioPage() {
  const [projects, setProjects] = useState<StudioProject[]>(() => buildDefaultProjects());
  const [hasLoaded, setHasLoaded] = useState(false);

  const [viewMode, setViewMode] = useState<"quadro" | "lista" | "linha">("quadro");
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
  const confirm = useConfirm();

  const toggleProjectSelection = (id: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkMoveProjects = (columnId: StudioColumnId) => {
    const now = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) =>
        selectedProjectIds.includes(p.id) ? { ...p, columnId, updatedAt: now } : p
      )
    );
    setSelectedProjectIds([]);
  };

  const handleBulkPaymentProjects = (paymentStatus: "pago" | "pendente") => {
    const now = new Date().toISOString();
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
  };

  const handleBulkDeleteProjects = async () => {
    const ok = await confirm({
      title: "Tem certeza?",
      description: `Deseja excluir ${selectedProjectIds.length} projeto(s) selecionado(s)?`,
      confirmLabel: "Sim, excluir",
    });
    if (!ok) return;
    setProjects((prev) => prev.filter((p) => !selectedProjectIds.includes(p.id)));
    setSelectedProjectIds([]);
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

  // Load persisted data
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setProjects(parsed);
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
    } catch {}
    setHasLoaded(true);
  }, []);

  useEffect(() => {
    if (!hasLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
      window.dispatchEvent(new CustomEvent("sumios:data-sync", { detail: { scope: "projects" } }));
      if (typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("sumios-data-sync");
        ch.postMessage({ scope: "projects", ts: Date.now() });
        ch.close();
      }
    } catch {}
  }, [projects, hasLoaded]);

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

  const handleSaveProject = (
    data: Omit<StudioProject, "id" | "createdAt" | "updatedAt">
  ) => {
    const nowIso = new Date().toISOString();
    if (editingProject) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === editingProject.id
            ? { ...p, ...data, sourceLeadId: p.sourceLeadId, updatedAt: nowIso }
            : p
        )
      );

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
      const newProj: StudioProject = {
        ...data,
        id: `p-${Date.now()}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setProjects((prev) => [newProj, ...prev]);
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

  const handleMoveColumn = (projectId: string, targetColumnId: StudioColumnId) => {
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
  };

  const handleToggleDeliverable = (projectId: string, deliverableId: string) => {
    const nowIso = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          updatedAt: nowIso,
          deliverables: p.deliverables.map((d) =>
            d.id === deliverableId ? { ...d, done: !d.done } : d
          ),
        };
      })
    );
  };

  const confirmDelete = () => {
    if (!deleteConfirm) return;
    setProjects((prev) => prev.filter((p) => p.id !== deleteConfirm.id));
    setDeleteConfirm(null);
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
    <div className="space-y-8 pb-12">
      {/* Top Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
            onClick={() => openCreateModal("iniciacao")}
          >
            Novo projeto
          </Button>

          <Button
            variant="secondary"
            icon={<BookOpen className="w-4 h-4 text-[#475569]" strokeWidth={1.8} />}
            onClick={() => setIsTemplatesOpen(true)}
          >
            Modelos
          </Button>

          {/* View Switcher Capsule */}
          <div className="flex items-center gap-1 bg-white border border-[#eef0f6] rounded-full p-1 ml-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewMode("quadro")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                viewMode === "quadro"
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Quadro</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("lista")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                viewMode === "lista"
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <List className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Lista</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("linha")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                viewMode === "linha"
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Linha do tempo</span>
            </button>
          </div>
        </div>

        {/* Right Search & Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            icon={<Send className="w-4 h-4 text-white" strokeWidth={1.8} />}
            onClick={() => {
              setSendProjectId(null);
              setIsSendModalOpen(true);
            }}
          >
            Enviar para o cliente
          </Button>

          <div className="w-full sm:w-56">
            <Input
              isSearch
              placeholder="Buscar projeto ou cliente"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <PillDropdown
            label="Todos os tipos"
            value={filterType}
            onChange={setFilterType}
            options={[
              { label: "Todos os tipos", value: "todos" },
              { label: "Design UI/UX", value: "design" },
              { label: "Desenvolvimento", value: "dev" },
              { label: "Branding", value: "branding" },
              { label: "Outro", value: "other" },
            ]}
          />

          <PillDropdown
            label="Pagamento"
            value={filterPayment}
            onChange={setFilterPayment}
            options={[
              { label: "Pagamento", value: "todos" },
              { label: "Pago", value: "pago" },
              { label: "Pendente", value: "pendente" },
              { label: "Parcelado", value: "parcelado" },
            ]}
          />

          <PillDropdown
            label="Ordem padrão"
            value={sortBy}
            onChange={setSortBy}
            options={[
              { label: "Ordem padrão", value: "padrao" },
              { label: "Mais recentes", value: "recentes" },
              { label: "Maior valor", value: "valor" },
              { label: "Prazo mais próximo", value: "prazo" },
            ]}
          />
        </div>
      </div>

      {/* Section Title */}
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
          {currentMonthUpper}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-[#18181b] tracking-tight mt-0.5">
          Projetos
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#64748b] mt-1 font-medium">
          {metrics.activeCount} em andamento · {metrics.deliveriesThisWeekCount}{" "}
          {metrics.deliveriesThisWeekCount === 1 ? "entrega nesta semana" : "entregas nesta semana"}
        </p>
      </div>

      {/* Metric Cards Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-card p-5 bg-white border border-[#eef0f6] text-[#18181b] flex flex-col justify-between min-h-[160px] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">
              Saúde do estúdio
            </span>
            <span className="text-sm font-bold text-[#6c63ff]">
              {metrics.overdueCount > 0 ? "(•_•)" : "(•‿•)"}
            </span>
          </div>
          <div>
            <h4 className="text-base font-extrabold text-[#18181b]">
              {metrics.overdueCount > 0
                ? `${metrics.overdueCount} prazo(s) atrasado(s)`
                : metrics.activeCount === 0
                ? "Vamos começar?"
                : "Tudo nos trilhos"}
            </h4>
            <p className="text-[11px] text-[#64748b] mt-0.5 leading-snug">
              {metrics.overdueCount > 0
                ? "Revise as entregas pendentes na linha do tempo."
                : "Prazos e entregas sob controle."}
            </p>
          </div>
          <div className="text-[11px] font-semibold text-[#64748b] pt-2 border-t border-[#eef0f6]">
            {metrics.totalCount} {metrics.totalCount === 1 ? "projeto no estúdio" : "projetos no estúdio"}
          </div>
        </div>

        <PastelCard
          variant="lavender"
          label="Em andamento"
          badge={`de ${metrics.totalCount}`}
          value={metrics.activeCount.toString()}
          footerText={
            metrics.overdueCount > 0
              ? `${metrics.overdueCount} atrasado(s)`
              : "Nenhum atrasado"
          }
        />

        <PastelCard
          variant="mint"
          label={`Recebido em ${currentMonthShort}`}
          badge={`meta ${formatBRL(monthlyGoal)}`}
          value={formatBRL(metrics.receivedTotal)}
          progressPercent={metrics.goalPercent}
          footerText={`${metrics.goalPercent}% da meta`}
        />

        <PastelCard
          variant="ice"
          label="A receber"
          value={formatBRL(metrics.receivableTotal)}
          footerText={`${metrics.receivableCount} ${metrics.receivableCount === 1 ? "projeto com saldo" : "projetos com saldo"}`}
        />

        <PastelCard
          variant="white"
          label="Finalizados"
          value={formatBRL(metrics.finalizedTotal)}
          footerText={
            metrics.finalizedCount > 0
              ? `${metrics.finalizedCount} ${metrics.finalizedCount === 1 ? "projeto entregue" : "projetos entregues"}`
              : "Nenhum fechado ainda"
          }
          className="border border-[#eef0f6]"
        />
      </section>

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
                      {formatBRL(colTotalValue)}
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 flex-1 min-h-[160px]">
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
                                <span>{formatBRL(card.amount)}</span>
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
                            {formatBRL(p.amount)}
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
                              {formatBRL(p.amount)}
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
          onClick={handleBulkDeleteProjects}
          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Excluir</span>
        </button>
      </BulkActionBar>
    </div>
  );
}
