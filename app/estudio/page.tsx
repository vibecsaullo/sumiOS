"use client";

import React, { useState } from "react";
import {
  Plus,
  BookOpen,
  LayoutGrid,
  List,
  CalendarDays,
  Send,
  MoreHorizontal,
  FolderPlus,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PillDropdown } from "@/components/ui/dropdown";
import { PastelCard } from "@/components/ui/pastel-card";

interface KanbanCard {
  id: string;
  title: string;
  client: string;
  amount: string;
  tag?: string;
  tagColor?: string;
}

interface KanbanColumn {
  id: string;
  title: string;
  dotColor: string;
  subtitle: string;
  cards: KanbanCard[];
}

export default function EstudioPage() {
  const [viewMode, setViewMode] = useState<"quadro" | "lista" | "linha">("quadro");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("todos");
  const [filterPayment, setFilterPayment] = useState("todos");
  const [sortBy, setSortBy] = useState("padrao");

  // Kanban state
  const [columns, setColumns] = useState<KanbanColumn[]>([
    {
      id: "iniciacao",
      title: "Iniciação",
      dotColor: "bg-[#7c5cfc]",
      subtitle: "Briefing ou alinhamento inicial",
      cards: [
        {
          id: "p1",
          title: "Branding & Identidade Sumi",
          client: "Studio Nova",
          amount: "R$ 4.500",
          tag: "Urgente",
          tagColor: "bg-pastel-coral text-pastel-coral-text",
        },
      ],
    },
    {
      id: "desenvolvimento",
      title: "Desenvolvimento",
      dotColor: "bg-[#38bdf8]",
      subtitle: "Mão na massa e produção",
      cards: [
        {
          id: "p2",
          title: "Design System & UI Kit",
          client: "VibeCoder Lab",
          amount: "R$ 7.200",
          tag: "Em dia",
          tagColor: "bg-pastel-mint text-pastel-mint-text",
        },
      ],
    },
    {
      id: "aguardando",
      title: "Aguardando cliente",
      dotColor: "bg-[#f59e0b]",
      subtitle: "Validação ou feedback do cliente",
      cards: [],
    },
    {
      id: "finalizado",
      title: "Finalizado",
      dotColor: "bg-[#10b981]",
      subtitle: "Entregue e concluído com sucesso",
      cards: [],
    },
  ]);

  const handleAddProject = (columnId: string) => {
    const title = prompt("Nome do projeto:");
    if (!title) return;
    const client = prompt("Nome do cliente:") || "Cliente";
    const amount = prompt("Valor (ex: R$ 3.000):") || "R$ 0";

    setColumns((prev) =>
      prev.map((col) => {
        if (col.id === columnId) {
          return {
            ...col,
            cards: [
              ...col.cards,
              {
                id: `p-${Date.now()}`,
                title,
                client,
                amount,
              },
            ],
          };
        }
        return col;
      })
    );
  };

  const totalProjects = columns.reduce((acc, col) => acc + col.cards.length, 0);

  return (
    <div className="space-y-8 animate-fade-in pb-12">
      {/* Top Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        {/* Left Actions & View Switcher */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
            onClick={() => handleAddProject("iniciacao")}
          >
            Novo projeto
          </Button>

          <Button
            variant="secondary"
            icon={<BookOpen className="w-4 h-4 text-[#a1a1aa]" strokeWidth={1.8} />}
          >
            Modelos
          </Button>

          {/* View Switcher Capsule */}
          <div className="flex items-center gap-1 bg-[#18191e] border border-white/[0.08] rounded-full p-1 ml-1">
            <button
              type="button"
              onClick={() => setViewMode("quadro")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                viewMode === "quadro"
                  ? "bg-white text-[#131316] shadow-sm"
                  : "text-[#a1a1aa] hover:text-white"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Quadro</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("lista")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                viewMode === "lista"
                  ? "bg-white text-[#131316] shadow-sm"
                  : "text-[#a1a1aa] hover:text-white"
              }`}
            >
              <List className="w-3.5 h-3.5" strokeWidth={1.8} />
              <span>Lista</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("linha")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                viewMode === "linha"
                  ? "bg-white text-[#131316] shadow-sm"
                  : "text-[#a1a1aa] hover:text-white"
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
            icon={<Send className="w-4 h-4 text-[#131316]" strokeWidth={1.8} />}
          >
            Enviar para o cliente
          </Button>

          <div className="w-full sm:w-60">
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
            ]}
          />
        </div>
      </div>

      {/* Section Title */}
      <div>
        <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#71717a]">
          OUTUBRO
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight mt-0.5">
          Projetos
        </h1>
        <p className="text-xs sm:text-[13.5px] text-[#a1a1aa] mt-1">
          {totalProjects} em andamento · 0 entregas nesta semana
        </p>
      </div>

      {/* Metric Cards Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {/* Saúde do estúdio compact */}
        <div className="rounded-card p-5 bg-white text-[#131316] flex flex-col justify-between min-h-[160px] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider opacity-80">
              Saúde do estúdio
            </span>
            <span className="text-sm font-bold">(•‿•)</span>
          </div>
          <div>
            <h4 className="text-base font-bold">Vamos começar?</h4>
            <p className="text-[11px] text-[#71717a] mt-0.5 leading-snug">
              Cuide dos prazos e entregas.
            </p>
          </div>
          <div className="text-[11px] font-semibold text-[#71717a] pt-2 border-t border-black/10">
            {totalProjects} projetos no estúdio
          </div>
        </div>

        <PastelCard
          variant="lavender"
          label="Em andamento"
          badge={`de ${totalProjects}`}
          value={totalProjects.toString()}
          footerText="Nenhum atrasado"
        />

        <PastelCard
          variant="mint"
          label="Recebido em out"
          badge="meta R$ 5 mil"
          value="R$ 0"
          progressPercent={0}
          footerText="0% da meta"
        />

        <PastelCard
          variant="ice"
          label="A receber"
          value="R$ 11.700"
          footerText="2 parcelas em aberto"
        />

        <PastelCard
          variant="white"
          label="Lucro do mês"
          value="R$ 0"
          footerText="Nenhum fechado no mês"
        />
      </section>

      {/* Kanban Pipeline Board */}
      <section className="flex gap-4 overflow-x-auto snap-x snap-mandatory pb-6 pt-2 no-scrollbar">
        {columns.map((column) => (
          <div
            key={column.id}
            className="flex flex-col flex-1 min-w-[82vw] sm:min-w-[300px] max-w-[380px] snap-center bg-[#18191e]/60 border border-white/[0.06] rounded-[24px] p-4 select-none"
          >
            {/* Column Header */}
            <div className="flex items-center justify-between pb-2 px-1">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${column.dotColor}`} />
                <h3 className="text-[15px] font-bold text-white tracking-tight">
                  {column.title}
                </h3>
              </div>
              <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-[#a1a1aa]">
                {column.cards.length}
              </span>
            </div>

            <p className="text-[12px] text-[#71717a] px-1 pb-3">
              {column.subtitle}
            </p>

            {/* Column Cards */}
            <div className="flex flex-col gap-2.5 flex-1 min-h-[140px]">
              {column.cards.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 border border-dashed border-white/[0.06] rounded-[18px] text-center">
                  <p className="text-xs text-[#71717a]">
                    Nenhum projeto nesta etapa
                  </p>
                </div>
              ) : (
                column.cards.map((card) => (
                  <div
                    key={card.id}
                    className="bg-[#18191e] border border-white/[0.08] hover:border-white/20 rounded-[18px] p-4 cursor-grab transition-all duration-200 group hover:shadow-md"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <h4 className="text-[14px] font-semibold text-white group-hover:text-pastel-lavender-accent transition-colors">
                        {card.title}
                      </h4>
                      <span className="text-[13px] font-bold text-pastel-mint shrink-0">
                        {card.amount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/[0.04]">
                      <p className="text-xs text-[#a1a1aa] font-medium">
                        {card.client}
                      </p>

                      {card.tag && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${card.tagColor}`}
                        >
                          {card.tag}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Add Project Button */}
            <button
              type="button"
              onClick={() => handleAddProject(column.id)}
              className="mt-3 w-full py-2.5 rounded-full border border-dashed border-white/15 text-[13px] font-medium text-[#a1a1aa] hover:text-white hover:border-white/30 hover:bg-white/[0.02] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Adicionar projeto</span>
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
