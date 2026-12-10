"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { Whiteboard } from "@/components/fluxograma/types";
import { INITIAL_BOARDS } from "@/components/fluxograma/mock-boards";

const BoardManager = dynamic(
  () => import("@/components/fluxograma/board-manager").then((m) => m.BoardManager),
  { ssr: false }
);
const WhiteboardCanvas = dynamic(
  () => import("@/components/fluxograma/whiteboard-canvas").then((m) => m.WhiteboardCanvas),
  { ssr: false }
);

export default function FluxogramaPage() {
  const [boards, setBoards] = useState<Whiteboard[]>(INITIAL_BOARDS);
  const [activeBoardId, setActiveBoardId] = useState<string>(INITIAL_BOARDS[0].id);
  const [isSaving, setIsSaving] = useState(false);
  const [exportTrigger, setExportTrigger] = useState<{
    type: "png" | "svg";
    timestamp: number;
  } | null>(null);

  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Load from localStorage on mount
  useEffect(() => {
    try {
      const savedBoards = localStorage.getItem("@sumios:whiteboards");
      const savedActiveId = localStorage.getItem("@sumios:active_board_id");

      if (savedBoards) {
        const parsed = JSON.parse(savedBoards);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setBoards(parsed);
          if (savedActiveId && parsed.some((b: Whiteboard) => b.id === savedActiveId)) {
            setActiveBoardId(savedActiveId);
          } else {
            setActiveBoardId(parsed[0].id);
          }
        }
      }
    } catch {
      // LocalStorage error fallback
    }
  }, []);

  // Debounced auto-save (1 second delay as required)
  const scheduleSave = useCallback((updatedBoards: Whiteboard[]) => {
    setIsSaving(true);
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    saveTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem("@sumios:whiteboards", JSON.stringify(updatedBoards));
        localStorage.setItem("@sumios:active_board_id", activeBoardId);
      } catch {
        // Storage quota / error
      }
      setIsSaving(false);
    }, 1000);
  }, [activeBoardId]);

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  // Active board reference
  const activeBoard =
    boards.find((b) => b.id === activeBoardId) || boards[0] || INITIAL_BOARDS[0];

  // Handlers
  const handleUpdateBoard = (updated: Whiteboard) => {
    const updatedBoards = boards.map((b) => (b.id === updated.id ? updated : b));
    setBoards(updatedBoards);
    scheduleSave(updatedBoards);
  };

  const handleSelectBoard = (id: string) => {
    setActiveBoardId(id);
    try {
      localStorage.setItem("@sumios:active_board_id", id);
    } catch {
      // Storage error
    }
  };

  const handleCreateBoard = (title: string) => {
    const newBoard: Whiteboard = {
      id: `board-${Date.now()}`,
      title,
      description: "Quadro personalizado em branco",
      updatedAt: new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date()),
      pan: { x: 50, y: 50 },
      zoom: 1,
      elements: [
        {
          id: `sticky-${Date.now()}`,
          type: "sticky",
          x: 100,
          y: 120,
          width: 190,
          height: 140,
          text: `⚡ Início: ${title}\nAdicione notas ou formas na barra inferior!`,
          color: "mint",
          rotation: 0,
          zIndex: 1,
        },
      ],
    };

    const updatedBoards = [newBoard, ...boards];
    setBoards(updatedBoards);
    setActiveBoardId(newBoard.id);
    scheduleSave(updatedBoards);
  };

  const handleDeleteBoard = (id: string) => {
    if (boards.length <= 1) return;
    const remaining = boards.filter((b) => b.id !== id);
    setBoards(remaining);
    if (activeBoardId === id) {
      setActiveBoardId(remaining[0].id);
    }
    scheduleSave(remaining);
  };

  const handleRenameBoard = (id: string, newTitle: string) => {
    const updated = boards.map((b) =>
      b.id === id ? { ...b, title: newTitle } : b
    );
    setBoards(updated);
    scheduleSave(updated);
  };

  const handleExport = (type: "png" | "svg") => {
    setExportTrigger({ type, timestamp: Date.now() });
  };

  return (
    <div className="h-dvh w-full flex flex-col bg-[#f8f9fc] overflow-hidden animate-fade-in">
      {/* 1. Compact Top Bar */}
      <BoardManager
        boards={boards}
        activeBoard={activeBoard}
        onSelectBoard={handleSelectBoard}
        onCreateBoard={handleCreateBoard}
        onDeleteBoard={handleDeleteBoard}
        onRenameBoard={handleRenameBoard}
        onExport={handleExport}
        isSaving={isSaving}
        compact
      />

      {/* 2. Full-Screen Infinite Canvas Viewport */}
      <WhiteboardCanvas
        board={activeBoard}
        onUpdateBoard={handleUpdateBoard}
        exportTrigger={exportTrigger}
        fullScreen
      />
    </div>
  );
}
