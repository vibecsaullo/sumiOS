"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Plus,
  Download,
  Trash2,
  Edit2,
  Layers,
  Sparkles,
  FileImage,
  FileCode,
  X,
  ArrowLeft,
} from "lucide-react";
import { Whiteboard } from "./types";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";

interface BoardManagerProps {
  boards: Whiteboard[];
  activeBoard: Whiteboard;
  onSelectBoard: (id: string) => void;
  onCreateBoard: (title: string) => void;
  onDeleteBoard: (id: string) => void;
  onRenameBoard: (id: string, newTitle: string) => void;
  onExport: (type: "png" | "svg") => void;
  isSaving: boolean;
  compact?: boolean;
}

export const BoardManager: React.FC<BoardManagerProps> = ({
  boards,
  activeBoard,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
  onRenameBoard,
  onExport,
  isSaving,
  compact = false,
}) => {
  const confirm = useConfirm();
  const [boardDropdownOpen, setBoardDropdownOpen] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [isNewBoardModalOpen, setIsNewBoardModalOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState("");
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editedTitle, setEditedTitle] = useState("");

  const boardDropdownRef = useRef<HTMLDivElement>(null);
  const exportDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        boardDropdownRef.current &&
        !boardDropdownRef.current.contains(e.target as Node)
      ) {
        setBoardDropdownOpen(false);
      }
      if (
        exportDropdownRef.current &&
        !exportDropdownRef.current.contains(e.target as Node)
      ) {
        setExportDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoardTitle.trim()) return;
    onCreateBoard(newBoardTitle.trim());
    setNewBoardTitle("");
    setIsNewBoardModalOpen(false);
  };

  const handleStartRename = (board: Whiteboard, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTitleId(board.id);
    setEditedTitle(board.title);
  };

  const handleSaveRename = (id: string) => {
    if (editedTitle.trim()) {
      onRenameBoard(id, editedTitle.trim());
    }
    setEditingTitleId(null);
  };

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-white border-b border-[#eef0f6] shrink-0"
          : "flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1"
      }
    >
      {/* TITLE & SUBTITLE */}
      {compact ? (
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-xs font-bold text-[#475569] hover:text-[#6c63ff] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar</span>
          </Link>
          <div className="h-4 w-px bg-[#eef0f6]" />
          <h1 className="text-base sm:text-lg font-extrabold text-[#18181b] tracking-tight">
            Fluxograma
          </h1>
        </div>
      ) : (
        <div>
          <span className="text-[11.5px] font-bold uppercase tracking-widest text-[#94a3b8]">
            ARQUITETURA & PROCESSOS
          </span>
          <h1 className="text-[34px] font-extrabold text-[#18181b] tracking-[-0.035em] leading-tight mt-0.5">
            Fluxograma
          </h1>
          <p className="text-[#64748b] text-[15px] mt-1 font-medium">
            Seus mapas mentais, arquiteturas e fluxos de trabalho.
          </p>
        </div>
      )}

      {/* TOP TOOLBAR (PILL DROPDOWN & ACTIONS) */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Autosave Status Badge */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-[#eef0f6] text-xs font-semibold text-[#64748b] shadow-2xs select-none">
          <span
            className={`w-2 h-2 rounded-full ${
              isSaving
                ? "bg-amber-400 animate-ping"
                : "bg-[#16a34a] animate-pulse"
            }`}
          />
          <span className="text-[11.5px]">
            {isSaving ? "Salvando..." : "Salvo automaticamente"}
          </span>
        </div>

        {/* Board Switcher Dropdown in Pill */}
        <div className="relative" ref={boardDropdownRef}>
          <button
            type="button"
            onClick={() => setBoardDropdownOpen(!boardDropdownOpen)}
            className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#18181b] text-xs sm:text-sm font-bold transition-all cursor-pointer shadow-2xs"
          >
            <Layers className="w-4 h-4 text-[#6c63ff]" />
            <span className="max-w-[170px] truncate">{activeBoard.title}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748b]" />
          </button>

          {/* Dropdown Menu */}
          {boardDropdownOpen && (
            <div className="absolute right-0 top-12 z-50 w-72 bg-white border border-[#eef0f6] rounded-[24px] p-2 shadow-2xl animate-scale-in">
              <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] border-b border-[#eef0f6] mb-1">
                Quadros Salvos ({boards.length})
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1 no-scrollbar">
                {boards.map((b) => {
                  const isActive = b.id === activeBoard.id;
                  const isEditing = editingTitleId === b.id;

                  return (
                    <div
                      key={b.id}
                      onClick={() => {
                        if (!isEditing) {
                          onSelectBoard(b.id);
                          setBoardDropdownOpen(false);
                        }
                      }}
                      className={`w-full flex items-center justify-between p-2.5 rounded-[16px] text-xs transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#f1effe] text-[#6c63ff] font-bold"
                          : "text-[#475569] hover:text-[#18181b] hover:bg-[#f8f9fc]"
                      }`}
                    >
                      <div className="flex-1 truncate pr-2">
                        {isEditing ? (
                          <input
                            autoFocus
                            value={editedTitle}
                            onChange={(e) => setEditedTitle(e.target.value)}
                            onBlur={() => handleSaveRename(b.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveRename(b.id);
                            }}
                            className="bg-white border border-[#6c63ff] rounded-full px-2.5 py-1 text-[#18181b] text-xs outline-none w-full"
                          />
                        ) : (
                          <>
                            <p className="truncate">{b.title}</p>
                            <span className="text-[10px] text-[#94a3b8] block font-medium">
                              {b.elements.length} elementos · {b.updatedAt}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(b, e)}
                          title="Renomear quadro"
                          className="w-6 h-6 rounded-full hover:bg-black/5 text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>

                        {boards.length > 1 && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const ok = await confirm({
                                title: "Tem certeza?",
                                description: `Deseja excluir o quadro "${b.title}"?`,
                                confirmLabel: "Sim, excluir",
                              });
                              if (ok) {
                                onDeleteBoard(b.id);
                              }
                            }}
                            title="Excluir quadro"
                            className="w-6 h-6 rounded-full hover:bg-red-50 text-[#64748b] hover:text-red-500 flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Create new board shortcut */}
              <div className="pt-2 mt-1 border-t border-[#eef0f6]">
                <button
                  type="button"
                  onClick={() => {
                    setBoardDropdownOpen(false);
                    setIsNewBoardModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-full bg-[#f1effe] hover:bg-[#e5e0fe] text-[#6c63ff] text-xs font-bold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo quadro...</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* New Board Pill Button */}
        <Button
          variant="primary"
          size="sm"
          onClick={() => setIsNewBoardModalOpen(true)}
          icon={<Plus className="w-4 h-4 text-white" strokeWidth={2.4} />}
        >
          + Novo Quadro
        </Button>

        {/* Export Dropdown in Pill */}
        <div className="relative" ref={exportDropdownRef}>
          <button
            type="button"
            onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#eef0f6] hover:border-[#d8dce8] text-[#18181b] text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-2xs"
          >
            <Download className="w-3.5 h-3.5 text-[#6c63ff]" />
            <span>Exportar</span>
            <ChevronDown className="w-3 h-3 text-[#64748b]" />
          </button>

          {/* Export Menu */}
          {exportDropdownOpen && (
            <div className="absolute right-0 top-12 z-50 w-52 bg-white border border-[#eef0f6] rounded-[22px] p-2 shadow-2xl animate-scale-in space-y-1">
              <button
                type="button"
                onClick={() => {
                  onExport("png");
                  setExportDropdownOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-full hover:bg-[#f8f9fc] text-[#18181b] text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileImage className="w-4 h-4 text-[#16a34a]" />
                <span>Exportar imagem PNG</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExport("svg");
                  setExportDropdownOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-full hover:bg-[#f8f9fc] text-[#18181b] text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileCode className="w-4 h-4 text-[#6c63ff]" />
                <span>Exportar vetor SVG</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: CRIAR NOVO QUADRO */}
      {isNewBoardModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 select-none animate-fade-in">
          <div
            className="fixed inset-0 bg-[#1e1f26]/60 backdrop-blur-md transition-opacity"
            onClick={() => setIsNewBoardModalOpen(false)}
          />

          <div className="relative w-[calc(100vw-24px)] max-w-md bg-white border border-[#eef0f6] rounded-[24px] sm:rounded-[32px] p-6 sm:p-7 shadow-2xl z-10 animate-scale-in text-[#18181b]">
            <div className="flex items-center justify-between pb-4 border-b border-[#eef0f6]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-[#ece8fd] text-[#6c63ff] flex items-center justify-center shadow-2xs">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[#18181b] tracking-tight">
                    Criar Novo Quadro
                  </h3>
                  <p className="text-xs text-[#64748b]">
                    Dê um nome ao seu novo mapa mental ou fluxo.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsNewBoardModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[#f4f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#18181b] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="pt-4 space-y-4">
              <div>
                <label className="block text-[12px] font-bold text-[#64748b] uppercase tracking-wider mb-1.5">
                  Título do Quadro *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  placeholder="ex: Onboarding de Clientes VIP"
                  value={newBoardTitle}
                  onChange={(e) => setNewBoardTitle(e.target.value)}
                  className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:bg-white focus:border-[#6c63ff] rounded-full px-5 py-2.5 text-sm text-[#18181b] placeholder-[#94a3b8] outline-none transition-all"
                />
              </div>

              <div className="pt-3 border-t border-[#eef0f6] flex items-center justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => setIsNewBoardModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button variant="primary" size="sm" type="submit">
                  Criar Quadro
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
