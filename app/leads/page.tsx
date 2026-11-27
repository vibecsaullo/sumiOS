"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus,
  Send,
  Flame,
  Search,
  Filter,
  MoreVertical,
  Edit2,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Clock,
  Tag,
  DollarSign,
  TrendingUp,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { Lead, Column } from "@/components/leads/types";
import { LeadModal } from "@/components/leads/lead-modal";
import { ColumnModal } from "@/components/leads/column-modal";
import { SendClientModal } from "@/components/leads/send-client-modal";

const DEFAULT_COLUMNS: Column[] = [
  {
    id: "chegou",
    title: "Chegou",
    subtitle: "Alguém te procurou",
    dotColor: "#7c5cfc",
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
    dotColor: "#ffd236",
    order: 2,
  },
  {
    id: "reuniao",
    title: "Reunião",
    subtitle: "Marcada ou acontecida",
    dotColor: "#f97316",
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

const DEFAULT_LEADS: Lead[] = [
  {
    id: "lead-1",
    title: "Design de App Mobile",
    clientName: "Studio Lumina",
    value: 6000,
    columnId: "chegou",
    source: "Instagram",
    updatedAt: "Hoje",
    notes: "Procurou pelo portfólio no Instagram querendo app MVP.",
  },
  {
    id: "lead-2",
    title: "Redesign E-commerce B2B",
    clientName: "Juliana Rocha",
    value: 12000,
    columnId: "conversando",
    source: "WhatsApp",
    updatedAt: "Há 1 dia",
    notes: "Alinhando escopo e entregáveis da fase 1 e 2.",
  },
  {
    id: "lead-3",
    title: "Identidade Visual & UI Kit",
    clientName: "Marcos Andrade",
    value: 8500,
    columnId: "proposta",
    source: "Indicação",
    updatedAt: "Há 2 dias",
    notes: "Proposta enviada via link interativo. Aguardando aceite.",
  },
  {
    id: "lead-4",
    title: "Landing Page Alta Conversão",
    clientName: "Nexura Tech",
    value: 5000,
    columnId: "fechou",
    source: "LinkedIn",
    updatedAt: "Outubro",
    notes: "Contrato assinado e sinal de 50% confirmado.",
  },
];

export default function LeadsPage() {
  const [columns, setColumns] = useState<Column[]>(DEFAULT_COLUMNS);
  const [leads, setLeads] = useState<Lead[]>(DEFAULT_LEADS);
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("todos");

  // Modals state
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [targetColumnId, setTargetColumnId] = useState<string>("");

  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
  const [editingColumn, setEditingColumn] = useState<Column | null>(null);

  const [isSendModalOpen, setIsSendModalOpen] = useState(false);

  // Column Menu dropdown state
  const [openColumnMenuId, setOpenColumnMenuId] = useState<string | null>(null);

  // Drag & drop state
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const savedCols = localStorage.getItem("@sumios:leads-columns-v2");
      const savedLeads = localStorage.getItem("@sumios:leads-data-v2");
      if (savedCols) {
        setColumns(JSON.parse(savedCols));
      }
      if (savedLeads) {
        setLeads(JSON.parse(savedLeads));
      }
    } catch (e) {
      console.error("Erro ao carregar dados locais do pipeline:", e);
    }
  }, []);

  // Save to localStorage when state changes
  useEffect(() => {
    try {
      localStorage.setItem("@sumios:leads-columns-v2", JSON.stringify(columns));
    } catch (e) {
      console.error(e);
    }
  }, [columns]);

  useEffect(() => {
    try {
      localStorage.setItem("@sumios:leads-data-v2", JSON.stringify(leads));
    } catch (e) {
      console.error(e);
    }
  }, [leads]);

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

  // Determine closed/won column (typically the last one or named 'fechou')
  const closedColumn = useMemo(() => {
    return (
      sortedColumns.find((c) =>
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

  // Metrics Calculations
  const metrics = useMemo(() => {
    const closedColId = closedColumn?.id;

    const openLeads = leads.filter((l) => l.columnId !== closedColId);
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
  }, [leads, closedColumn]);

  // Currency Formatter
  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(val);
  };

  // Lead CRUD handlers
  const handleSaveLead = (leadData: Omit<Lead, "id" | "updatedAt"> & { id?: string }) => {
    if (leadData.id) {
      // Update
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadData.id
            ? {
                ...l,
                ...leadData,
                updatedAt: "Atualizado agora",
              }
            : l
        )
      );
    } else {
      // Create
      const newLead: Lead = {
        id: `lead-${Date.now()}`,
        title: leadData.title,
        clientName: leadData.clientName,
        value: leadData.value,
        columnId: leadData.columnId,
        source: leadData.source,
        notes: leadData.notes,
        updatedAt: "Agora",
      };
      setLeads((prev) => [newLead, ...prev]);
    }
  };

  const handleDeleteLead = (leadId: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
  };

  // Column CRUD handlers
  const handleSaveColumn = (colData: Omit<Column, "id" | "order"> & { id?: string }) => {
    if (colData.id) {
      setColumns((prev) =>
        prev.map((c) =>
          c.id === colData.id
            ? { ...c, title: colData.title, subtitle: colData.subtitle, dotColor: colData.dotColor }
            : c
        )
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
    }
  };

  const handleDeleteColumn = (colId: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== colId));
    setLeads((prev) => prev.filter((l) => l.columnId !== colId));
  };

  const handleMoveColumn = (colId: string, direction: "left" | "right") => {
    const idx = sortedColumns.findIndex((c) => c.id === colId);
    if (idx === -1) return;
    if (direction === "left" && idx === 0) return;
    if (direction === "right" && idx === sortedColumns.length - 1) return;

    const targetIdx = direction === "left" ? idx - 1 : idx + 1;
    const reordered = [...sortedColumns];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const updated = reordered.map((c, i) => ({ ...c, order: i }));
    setColumns(updated);
  };

  // Drag and Drop handlers
  const handleDragStart = (e: React.DragEvent, leadId: string) => {
    e.dataTransfer.setData("text/plain", leadId);
    setDraggingLeadId(leadId);
  };

  const handleDragOver = (e: React.DragEvent, colId: string) => {
    e.preventDefault();
    if (dragOverColId !== colId) {
      setDragOverColId(colId);
    }
  };

  const handleDragLeave = () => {
    setDragOverColId(null);
  };

  const handleDrop = (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData("text/plain") || draggingLeadId;
    if (leadId) {
      setLeads((prev) =>
        prev.map((l) =>
          l.id === leadId
            ? { ...l, columnId: targetColId, updatedAt: "Agora" }
            : l
        )
      );
    }
    setDraggingLeadId(null);
    setDragOverColId(null);
  };

  return (
    <div className="space-y-8 animate-fade-in pb-12 select-none">
      {/* 1. Header & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-2">
        <div>
          <h1 className="text-[34px] font-extrabold tracking-[-0.035em] text-white leading-tight font-display">
            Leads
          </h1>
          <p className="text-[#a1a1aa] text-[15px] font-medium mt-1">
            Quem te procurou, e no que deu
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
            onClick={() => {
              setEditingLead(null);
              setTargetColumnId(sortedColumns[0]?.id || "chegou");
              setIsLeadModalOpen(true);
            }}
          >
            Novo lead
          </Button>

          <Button
            variant="secondary"
            icon={<Send className="w-4 h-4 text-[#a1a1aa]" strokeWidth={1.8} />}
            onClick={() => setIsSendModalOpen(true)}
          >
            Enviar para o cliente
          </Button>
        </div>
      </div>

      {/* 2. Barra de 4 Métricas Horizontais (Alta Tipografia, Minimalista e Sem Fundo Pesado) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 py-2 border-y border-white/[0.06]">
        {/* EM JOGO */}
        <div className="flex flex-col justify-between py-2">
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#71717a]">
            EM JOGO
          </span>
          <div className="font-display text-[32px] sm:text-[36px] font-extrabold text-white tracking-[-0.035em] leading-tight my-1">
            {formatBRL(metrics.emJogoSum)}
          </div>
          <span className="text-[13px] text-[#a1a1aa] font-medium">
            {metrics.openCount} em conversa
          </span>
        </div>

        {/* FECHOU ESTE MÊS */}
        <div className="flex flex-col justify-between py-2 sm:border-l sm:border-white/[0.06] sm:pl-6">
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#71717a]">
            FECHOU ESTE MÊS
          </span>
          <div className="font-display text-[32px] sm:text-[36px] font-extrabold text-white tracking-[-0.035em] leading-tight my-1">
            {formatBRL(metrics.fechouSum)}
          </div>
          <span className="text-[13px] text-[#a1a1aa] font-medium">
            {metrics.closedCount} {metrics.closedCount === 1 ? "cliente" : "clientes"}
          </span>
        </div>

        {/* TAXA DE FECHAMENTO */}
        <div className="flex flex-col justify-between py-2 lg:border-l lg:border-white/[0.06] lg:pl-6">
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#71717a]">
            TAXA DE FECHAMENTO
          </span>
          <div className="font-display text-[32px] sm:text-[36px] font-extrabold text-white tracking-[-0.035em] leading-tight my-1">
            {metrics.taxaFechamento}
          </div>
          <span className="text-[13px] text-[#a1a1aa] font-medium truncate">
            {metrics.taxaFechamento === "—"
              ? "poucas decisões ainda pra calcular"
              : "conversão média"}
          </span>
        </div>

        {/* TEMPERATURA */}
        <div className="flex flex-col justify-between py-2 lg:border-l lg:border-white/[0.06] lg:pl-6">
          <span className="text-[12px] font-bold uppercase tracking-wider text-[#71717a] flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-pastel-coral-accent" />
            TEMPERATURA
          </span>
          <div className="my-1.5 flex items-center">
            {metrics.tempVariant === "mint" ? (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-pastel-mint text-pastel-mint-text inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-pastel-mint-accent animate-pulse" />
                {metrics.tempText}
              </span>
            ) : metrics.tempVariant === "ice" ? (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-pastel-ice text-pastel-ice-text inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-pastel-ice-accent" />
                {metrics.tempText}
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-white/[0.08] text-[#a1a1aa]">
                {metrics.tempText}
              </span>
            )}
          </div>
          <span className="text-[13px] text-[#a1a1aa] font-medium">
            {metrics.openCount} {metrics.openCount === 1 ? "conversa aberta" : "conversas abertas"}
          </span>
        </div>
      </section>

      {/* 3. Filtros Rápidos & Busca */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2.5 flex-1 min-w-[260px] max-w-md">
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

      {/* 4. Pipeline Kanban 100% Dinâmico com Drag & Drop */}
      <section className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-8 pt-2 no-scrollbar items-start min-h-[480px]">
        {sortedColumns.map((column, colIndex) => {
          const colLeads = filteredLeads.filter((l) => l.columnId === column.id);
          const colTotalValue = colLeads.reduce((acc, l) => acc + (l.value || 0), 0);
          const isDragOver = dragOverColId === column.id;

          return (
            <div
              key={column.id}
              onDragOver={(e) => handleDragOver(e, column.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, column.id)}
              className={`flex flex-col flex-1 min-w-[82vw] sm:min-w-[300px] max-w-[340px] snap-center rounded-[24px] p-4 transition-all duration-200 select-none ${
                isDragOver
                  ? "bg-[#18191e] border-2 border-pastel-lavender-accent shadow-xl scale-[1.01]"
                  : "bg-[#18191e]/60 border border-white/[0.06] hover:border-white/15"
              }`}
            >
              {/* Cabeçalho da Etapa com Dot Semântico e Menu de Opções */}
              <div className="flex items-center justify-between pb-1 px-1 relative">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                    style={{ backgroundColor: column.dotColor }}
                  />
                  <h3 className="text-[15px] font-bold text-white tracking-tight truncate">
                    {column.title}
                  </h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-[#a1a1aa]">
                    {colLeads.length}
                  </span>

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
                      className="w-7 h-7 rounded-full hover:bg-white/10 text-[#71717a] hover:text-white flex items-center justify-center transition-colors"
                      title="Configurar etapa"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {openColumnMenuId === column.id && (
                      <div
                        className="absolute right-0 mt-2 w-48 bg-[#18191e] border border-white/[0.12] rounded-[20px] p-1.5 shadow-2xl z-40 animate-scale-in"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingColumn(column);
                            setIsColumnModalOpen(true);
                            setOpenColumnMenuId(null);
                          }}
                          className="w-full text-left px-3 py-2 rounded-full text-xs text-[#a1a1aa] hover:text-white hover:bg-white/[0.06] flex items-center gap-2 transition-colors font-medium"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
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
                            className="flex-1 py-1 rounded-full text-[11px] bg-white/5 hover:bg-white/10 text-[#a1a1aa] hover:text-white disabled:opacity-30 disabled:pointer-events-none text-center"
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
                            className="flex-1 py-1 rounded-full text-[11px] bg-white/5 hover:bg-white/10 text-[#a1a1aa] hover:text-white disabled:opacity-30 disabled:pointer-events-none text-center"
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
                            className="w-full text-left px-3 py-2 rounded-full text-xs text-pastel-coral-accent hover:bg-pastel-coral/10 flex items-center gap-2 transition-colors font-medium mt-1"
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
              <div className="flex items-center justify-between px-1 pb-3 text-[12px] text-[#71717a]">
                <p className="truncate">{column.subtitle}</p>
                {colTotalValue > 0 && (
                  <span className="font-semibold text-[11px] text-[#a1a1aa] shrink-0 ml-1">
                    {formatBRL(colTotalValue)}
                  </span>
                )}
              </div>

              {/* Lista de Cards da Coluna com Drag & Drop */}
              <div className="flex flex-col gap-2.5 flex-1 min-h-[160px]">
                {colLeads.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-6 border border-dashed border-white/[0.06] rounded-[18px] text-center text-[#71717a] hover:border-white/10 transition-colors">
                    <p className="text-xs">Nenhuma oportunidade aqui</p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLead(null);
                        setTargetColumnId(column.id);
                        setIsLeadModalOpen(true);
                      }}
                      className="text-[11px] font-semibold text-pastel-lavender-accent hover:underline mt-1"
                    >
                      + Criar primeiro
                    </button>
                  </div>
                ) : (
                  colLeads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, lead.id)}
                      onClick={() => {
                        setEditingLead(lead);
                        setTargetColumnId(column.id);
                        setIsLeadModalOpen(true);
                      }}
                      className={`bg-[#18191e] border border-white/[0.08] hover:border-white/20 rounded-[18px] p-4 cursor-grab active:cursor-grabbing transition-all duration-200 group hover:shadow-lg relative ${
                        draggingLeadId === lead.id ? "opacity-40 scale-95" : ""
                      }`}
                    >
                      {/* Topo do Card: Título e Valor */}
                      <div className="flex justify-between items-start gap-2">
                        <h4 className="text-[14.5px] font-semibold text-white group-hover:text-pastel-lavender-accent transition-colors leading-snug">
                          {lead.title}
                        </h4>
                        <span className="text-[13px] font-bold text-[#d8f3e5] shrink-0">
                          {formatBRL(lead.value)}
                        </span>
                      </div>

                      {/* Nome do Cliente */}
                      <p className="text-[13px] text-[#a1a1aa] mt-1 font-medium">
                        {lead.clientName}
                      </p>

                      {/* Notas de apoio rápidas se houver */}
                      {lead.notes && (
                        <p className="text-[11.5px] text-[#71717a] mt-2 line-clamp-2 leading-relaxed">
                          {lead.notes}
                        </p>
                      )}

                      {/* Base: Origem do Lead e Tag de Atualização */}
                      <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-white/[0.04] text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[#a1a1aa] font-medium border border-white/[0.04]">
                          {lead.source}
                        </span>

                        <span className="text-[#71717a] text-[10.5px]">
                          {lead.updatedAt}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Botão Adicionar na Base (Sempre em Pílula Pontilhada) */}
              <button
                type="button"
                onClick={() => {
                  setEditingLead(null);
                  setTargetColumnId(column.id);
                  setIsLeadModalOpen(true);
                }}
                className="mt-3 w-full py-2.5 rounded-full border border-dashed border-white/15 text-[13px] font-medium text-[#a1a1aa] hover:text-white hover:border-white/30 hover:bg-white/[0.02] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Adicionar lead</span>
              </button>
            </div>
          );
        })}

        {/* Botão Flutuante para Adicionar Nova Coluna no Pipeline */}
        <div className="min-w-[200px] flex items-center justify-center p-6 border border-dashed border-white/10 hover:border-white/20 rounded-[24px] bg-[#18191e]/30 transition-all self-stretch">
          <button
            type="button"
            onClick={() => {
              setEditingColumn(null);
              setIsColumnModalOpen(true);
            }}
            className="flex flex-col items-center gap-2 text-[#a1a1aa] hover:text-white transition-colors"
          >
            <div className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
              <Plus className="w-5 h-5 text-white" strokeWidth={2} />
            </div>
            <span className="text-xs font-semibold">Nova etapa do funil</span>
          </button>
        </div>
      </section>

      {/* Modais do Módulo Leads */}
      <LeadModal
        isOpen={isLeadModalOpen}
        onClose={() => setIsLeadModalOpen(false)}
        onSave={handleSaveLead}
        onDelete={handleDeleteLead}
        leadToEdit={editingLead}
        columns={sortedColumns}
        defaultColumnId={targetColumnId}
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
    </div>
  );
}
