"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  ChevronDown,
  Plus,
  Download,
  CheckCircle2,
  Trash2,
  Edit2,
  Layers,
  Sparkles,
  FileImage,
  FileCode,
  X,
} from "lucide-react";
import { Whiteboard } from "./types";
import { Button } from "@/components/ui/button";

interface BoardManagerProps {
  boards: Whiteboard[];
  activeBoard: Whiteboard;
  onSelectBoard: (id: string) => void;
  onCreateBoard: (title: string) => void;
  onDeleteBoard: (id: string) => void;
  onRenameBoard: (id: string, newTitle: string) => void;
  onExport: (type: "png" | "svg") => void;
  isSaving: boolean;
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
}) => {
  const [boardDropdownOpen, setBoardDropdownOpen] = useState(false);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [isNewBoardModalOpen, setIsNewBoardModalOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState("");
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editedTitle, setEditedTitle] = useState("");

  const boardDropdownRef = useRef<HTMLDivElement>(null);
  const exportDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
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
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
      {/* ---------------------------------------------------- */}
      {/* TITLE & SUBTITLE                                     */}
      {/* ---------------------------------------------------- */}
      <div>
        <h1 className="text-[34px] font-bold text-white tracking-[-0.035em] leading-tight">
          Fluxograma
        </h1>
        <p className="text-[#a1a1aa] text-[15px] mt-1">
          Seus mapas mentais, arquiteturas e fluxos de trabalho.
        </p>
      </div>

      {/* ---------------------------------------------------- */}
      {/* TOP TOOLBAR (PILL DROPDOWN & ACTIONS)                */}
      {/* ---------------------------------------------------- */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Autosave Status Badge */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#18191e] border border-white/[0.08] text-xs font-semibold text-[#a1a1aa] shadow-sm select-none">
          <span
            className={`w-2 h-2 rounded-full ${
              isSaving
                ? "bg-[#ffe9a8] animate-ping"
                : "bg-pastel-mint-accent animate-pulse"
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
            className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#18191e] border border-white/10 hover:border-white/20 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-md"
          >
            <Layers className="w-4 h-4 text-pastel-lavender-accent" />
            <span className="max-w-[170px] truncate">{activeBoard.title}</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#a1a1aa]" />
          </button>

          {/* Dropdown Menu */}
          {boardDropdownOpen && (
            <div className="absolute right-0 top-12 z-50 w-72 bg-[#18191e] border border-white/15 rounded-[24px] p-2 shadow-2xl animate-scale-in">
              <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[#71717a] border-b border-white/[0.08] mb-1">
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
                          ? "bg-white/10 text-white font-bold"
                          : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.04]"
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
                            className="bg-[#131316] border border-white/20 rounded-full px-2.5 py-1 text-white text-xs outline-none w-full"
                          />
                        ) : (
                          <>
                            <p className="truncate">{b.title}</p>
                            <span className="text-[10px] text-[#71717a] block">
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
                          className="w-6 h-6 rounded-full hover:bg-white/10 text-[#71717a] hover:text-white flex items-center justify-center transition-colors"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>

                        {boards.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`Deseja excluir o quadro "${b.title}"?`)) {
                                onDeleteBoard(b.id);
                              }
                            }}
                            title="Excluir quadro"
                            className="w-6 h-6 rounded-full hover:bg-red-500/20 text-[#71717a] hover:text-red-400 flex items-center justify-center transition-colors"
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
              <div className="pt-2 mt-1 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setBoardDropdownOpen(false);
                    setIsNewBoardModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-full bg-white/[0.05] hover:bg-white/10 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-pastel-mint-accent" />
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
          icon={<Plus className="w-4 h-4 text-[#131316]" strokeWidth={2.4} />}
        >
          + Novo Quadro
        </Button>

        {/* Export Dropdown in Pill */}
        <div className="relative" ref={exportDropdownRef}>
          <button
            type="button"
            onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#18191e] border border-white/15 hover:border-white/30 text-white text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar</span>
            <ChevronDown className="w-3 h-3 text-[#a1a1aa]" />
          </button>

          {/* Export Menu */}
          {exportDropdownOpen && (
            <div className="absolute right-0 top-12 z-50 w-52 bg-[#18191e] border border-white/15 rounded-[22px] p-2 shadow-2xl animate-scale-in space-y-1">
              <button
                type="button"
                onClick={() => {
                  onExport("png");
                  setExportDropdownOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-full hover:bg-white/[0.08] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileImage className="w-4 h-4 text-pastel-mint-accent" />
                <span>Exportar imagem PNG</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onExport("svg");
                  setExportDropdownOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-full hover:bg-white/[0.08] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileCode className="w-4 h-4 text-pastel-ice-accent" />
                <span>Exportar vetor SVG</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* MODAL: CRIAR NOVO QUADRO                             */}
      {/* ---------------------------------------------------- */}
      {isNewBoardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none animate-fade-in">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-md transition-opacity"
            onClick={() => setIsNewBoardModalOpen(false)}
          />

          <div className="relative w-full max-w-md bg-[#18191e] border border-white/[0.12] rounded-[32px] p-6 sm:p-7 shadow-2xl z-10 animate-scale-in">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-pastel-lavender text-pastel-lavender-text flex items-center justify-center shadow-sm">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    Criar Novo Quadro
                  </h3>
                  <p className="text-xs text-[#a1a1aa]">
                    Dê um nome ao seu novo mapa mental ou fluxo.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsNewBoardModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="pt-4 space-y-4">
              <div>
                <label className="block text-[12px] font-bold text-[#a1a1aa] uppercase tracking-wider mb-1.5">
                  Título do Quadro *
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  placeholder="ex: Onboarding de Clientes VIP"
                  value={newBoardTitle}
                  onChange={(e) => setNewBoardTitle(e.target.value)}
                  className="w-full bg-[#131316] border border-white/[0.08] focus:border-white/25 rounded-full px-5 py-2.5 text-sm text-white placeholder-[#71717a] outline-none transition-all"
                />
              </div>

              <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-2">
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
