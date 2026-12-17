"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  MousePointer,
  Hand,
  StickyNote,
  Square,
  Circle as CircleIcon,
  Diamond,
  ArrowUpRight,
  PenTool,
  Type,
  Trash2,
  Copy,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Undo2,
  Redo2,
  Plus,
  Spline,
  Minus,
  CornerDownRight,
  Tag,
  ImagePlus,
} from "lucide-react";
import {
  Whiteboard,
  CanvasElement,
  ToolType,
  PastelColor,
  PASTEL_COLORS,
  StickyNoteElement,
  ShapeElement,
  ConnectorElement,
  PathElement,
  TextElement,
  ImageElement,
} from "./types";

interface WhiteboardCanvasProps {
  board: Whiteboard;
  onUpdateBoard: (updated: Whiteboard) => void;
  exportTrigger?: { type: "png" | "svg"; timestamp: number } | null;
  fullScreen?: boolean;
}

type NodeElement = StickyNoteElement | ShapeElement | ImageElement;

function isNodeElement(el: CanvasElement): el is NodeElement {
  return (
    el.type === "sticky" ||
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "circle" ||
    el.type === "image"
  );
}

function getElementBounds(el: CanvasElement): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (
    el.type === "sticky" ||
    el.type === "rectangle" ||
    el.type === "diamond" ||
    el.type === "circle" ||
    el.type === "image"
  ) {
    return { x: el.x, y: el.y, w: el.width, h: el.height };
  }
  if (el.type === "text") {
    return { x: el.x, y: el.y, w: 160, h: 44 };
  }
  if (el.type === "connector") {
    const minX = Math.min(el.startX, el.endX);
    const minY = Math.min(el.startY, el.endY);
    return {
      x: minX,
      y: minY,
      w: Math.max(20, Math.abs(el.endX - el.startX)),
      h: Math.max(20, Math.abs(el.endY - el.startY)),
    };
  }
  return { x: 0, y: 0, w: 100, h: 100 };
}

function getBestAnchorPair(
  fromEl: CanvasElement,
  toEl: CanvasElement
): { startX: number; startY: number; endX: number; endY: number } {
  const a = getElementBounds(fromEl);
  const b = getElementBounds(toEl);
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    // Horizontal connection
    if (dx >= 0) {
      return { startX: a.x + a.w, startY: acy, endX: b.x, endY: bcy };
    }
    return { startX: a.x, startY: acy, endX: b.x + b.w, endY: bcy };
  } else {
    // Vertical connection
    if (dy >= 0) {
      return { startX: acx, startY: a.y + a.h, endX: bcx, endY: b.y };
    }
    return { startX: acx, startY: a.y, endX: bcx, endY: b.y + b.h };
  }
}

function buildConnectorPath(conn: ConnectorElement): string {
  const { startX, startY, endX, endY, style = "bezier" } = conn;
  if (style === "straight") {
    return `M ${startX} ${startY} L ${endX} ${endY}`;
  }
  if (style === "step") {
    const midX = (startX + endX) / 2;
    return `M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`;
  }
  // Smooth Bezier
  const dx = Math.abs(endX - startX);
  const dy = Math.abs(endY - startY);
  if (dx >= dy) {
    const offset = Math.max(40, dx * 0.45);
    const c1x = startX + (endX >= startX ? offset : -offset);
    const c2x = endX - (endX >= startX ? offset : -offset);
    return `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`;
  } else {
    const offset = Math.max(40, dy * 0.45);
    const c1y = startY + (endY >= startY ? offset : -offset);
    const c2y = endY - (endY >= startY ? offset : -offset);
    return `M ${startX} ${startY} C ${startX} ${c1y}, ${endX} ${c2y}, ${endX} ${endY}`;
  }
}

function normalizeLightShapeColors(el: ShapeElement) {
  const isLegacyDarkFill =
    !el.fillColor || el.fillColor === "#18191e" || el.fillColor === "#131316";
  return {
    bg: isLegacyDarkFill ? "#ffffff" : el.fillColor!,
    stroke: el.strokeColor || "#6c63ff",
    text: isLegacyDarkFill ? "#18181b" : el.textColor || "#18181b",
  };
}

async function compressImageFile(
  file: File | Blob
): Promise<{ src: string; width: number; height: number; aspectRatio: number }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Erro ao ler arquivo de imagem"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Erro ao decodificar imagem"));
    el.src = dataUrl;
  });

  const natW = img.naturalWidth || 320;
  const natH = img.naturalHeight || 240;
  const aspectRatio = natW / Math.max(1, natH);
  const initW = Math.min(340, Math.max(160, natW));
  const initH = Math.max(90, Math.round(initW / aspectRatio));

  // Keep small PNGs untouched to preserve alpha transparency
  if (file.type === "image/png" && file.size > 0 && file.size < 180 * 1024 && Math.max(natW, natH) <= 1200) {
    return { src: dataUrl, width: initW, height: initH, aspectRatio };
  }

  const maxSide = 1200;
  const scale = Math.min(1, maxSide / Math.max(natW, natH));
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { src: dataUrl, width: initW, height: initH, aspectRatio };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let compressed = canvas.toDataURL("image/webp", 0.82);
  if (!compressed.startsWith("data:image/webp")) {
    compressed = canvas.toDataURL("image/jpeg", 0.82);
  }
  return { src: compressed, width: initW, height: initH, aspectRatio };
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  board,
  onUpdateBoard,
  exportTrigger,
  fullScreen = false,
}) => {
  const [pan, setPan] = useState(board.pan || { x: 50, y: 50 });
  const [zoom, setZoom] = useState(board.zoom || 1);

  const [activeTool, setActiveTool] = useState<ToolType>("select");
  const [selectedColor, setSelectedColor] = useState<PastelColor>("lavender");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Undo / Redo history per board
  const [undoStack, setUndoStack] = useState<CanvasElement[][]>([]);
  const [redoStack, setRedoStack] = useState<CanvasElement[][]>([]);
  const clipboardRef = useRef<CanvasElement | null>(null);

  // Interaction states
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const panZoomRef = useRef({ pan, zoom });
  panZoomRef.current = { pan, zoom };
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [resizingState, setResizingState] = useState<{
    id: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const [currentPath, setCurrentPath] = useState<{ x: number; y: number }[] | null>(null);
  const [connectorStart, setConnectorStart] = useState<{
    elementId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [tempConnectorEnd, setTempConnectorEnd] = useState<{ x: number; y: number } | null>(
    null
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceImageIdRef = useRef<string | null>(null);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const elements = board.elements;

  // Sync pan/zoom when switching boards
  useEffect(() => {
    setPan(board.pan || { x: 50, y: 50 });
    setZoom(board.zoom || 1);
    setSelectedId(null);
    setEditingId(null);
    setUndoStack([]);
    setRedoStack([]);
  }, [board.id]);

  const emitBoardUpdate = useCallback(
    (
      newElements: CanvasElement[],
      newPan = pan,
      newZoom = zoom,
      recordHistory = false
    ) => {
      if (recordHistory) {
        setUndoStack((prev) => [...prev.slice(-29), elements]);
        setRedoStack([]);
      }
      onUpdateBoard({
        ...board,
        pan: newPan,
        zoom: newZoom,
        elements: newElements,
        updatedAt: new Intl.DateTimeFormat("pt-BR", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date()),
      });
    },
    [board, elements, pan, zoom, onUpdateBoard]
  );

  // Sync connected edges whenever a node moves or resizes
  const syncConnectedEdges = useCallback(
    (updatedList: CanvasElement[], movedNodeId: string): CanvasElement[] => {
      const movedNode = updatedList.find((el) => el.id === movedNodeId);
      if (!movedNode) return updatedList;
      return updatedList.map((el) => {
        if (el.type !== "connector") return el;
        if (el.fromId !== movedNodeId && el.toId !== movedNodeId) return el;
        const fromEl = el.fromId ? updatedList.find((n) => n.id === el.fromId) : null;
        const toEl = el.toId ? updatedList.find((n) => n.id === el.toId) : null;
        if (fromEl && toEl) {
          const anchors = getBestAnchorPair(fromEl, toEl);
          return { ...el, ...anchors };
        }
        if (fromEl && el.fromId === movedNodeId) {
          const b = getElementBounds(fromEl);
          return { ...el, startX: b.x + b.w / 2, startY: b.y + b.h / 2 };
        }
        if (toEl && el.toId === movedNodeId) {
          const b = getElementBounds(toEl);
          return { ...el, endX: b.x + b.w / 2, endY: b.y + b.h / 2 };
        }
        return el;
      });
    },
    []
  );

  const screenToCanvas = useCallback(
    (screenX: number, screenY: number) => {
      if (!containerRef.current) return { x: 0, y: 0 };
      const rect = containerRef.current.getBoundingClientRect();
      return {
        x: (screenX - rect.left - pan.x) / zoom,
        y: (screenY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  const insertImageFiles = useCallback(
    async (files: FileList | File[], dropCanvasPos?: { x: number; y: number }) => {
      const imageFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
      if (imageFiles.length === 0) return;

      const replaceTargetId = replaceImageIdRef.current;
      replaceImageIdRef.current = null;

      if (replaceTargetId) {
        try {
          const compressed = await compressImageFile(imageFiles[0]);
          const updated = elements.map((el) => {
            if (el.id === replaceTargetId && el.type === "image") {
              const nextH = Math.max(90, Math.round(el.width / compressed.aspectRatio));
              return {
                ...el,
                src: compressed.src,
                aspectRatio: compressed.aspectRatio,
                height: nextH,
              };
            }
            return el;
          });
          emitBoardUpdate(updated, pan, zoom, true);
        } catch {}
        return;
      }

      let baseX = 140;
      let baseY = 140;
      if (dropCanvasPos) {
        baseX = dropCanvasPos.x;
        baseY = dropCanvasPos.y;
      } else if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const center = screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2);
        baseX = center.x;
        baseY = center.y;
      }

      const newImages: ImageElement[] = [];
      const baseTs = Date.now();
      for (let i = 0; i < imageFiles.length; i++) {
        try {
          const { src, width, height, aspectRatio } = await compressImageFile(imageFiles[i]);
          newImages.push({
            id: `image-${baseTs}-${i}`,
            type: "image",
            x: Math.round(baseX - width / 2 + i * 32),
            y: Math.round(baseY - height / 2 + i * 32),
            width,
            height,
            src,
            aspectRatio,
            caption: "",
            zIndex: 2,
          });
        } catch {}
      }

      if (newImages.length > 0) {
        emitBoardUpdate([...elements, ...newImages], pan, zoom, true);
        setSelectedId(newImages[newImages.length - 1].id);
        setActiveTool("select");
      }
    },
    [elements, pan, zoom, screenToCanvas, emitBoardUpdate]
  );

  // Paste images directly from clipboard (Ctrl+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (editingId) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        void insertImageFiles(imageFiles);
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [editingId, insertImageFiles]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevElements = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, elements]);
    emitBoardUpdate(prevElements, pan, zoom, false);
    setSelectedId(null);
  }, [undoStack, elements, pan, zoom, emitBoardUpdate]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextElements = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, elements]);
    emitBoardUpdate(nextElements, pan, zoom, false);
    setSelectedId(null);
  }, [redoStack, elements, pan, zoom, emitBoardUpdate]);

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedId) return;
    const src = elements.find((e) => e.id === selectedId);
    if (!src) return;
    const copyId = `${src.type}-${Date.now()}`;
    let cloned: CanvasElement;
    if (src.type === "connector") {
      cloned = {
        ...src,
        id: copyId,
        fromId: undefined,
        toId: undefined,
        startX: src.startX + 30,
        startY: src.startY + 30,
        endX: src.endX + 30,
        endY: src.endY + 30,
      };
    } else if (src.type === "path") {
      cloned = {
        ...src,
        id: copyId,
        points: src.points.map((pt) => ({ x: pt.x + 30, y: pt.y + 30 })),
      };
    } else {
      cloned = { ...src, id: copyId, x: src.x + 30, y: src.y + 30 };
    }
    emitBoardUpdate([...elements, cloned], pan, zoom, true);
    setSelectedId(copyId);
  }, [selectedId, elements, pan, zoom, emitBoardUpdate]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    const updated = elements.filter(
      (el) =>
        el.id !== selectedId &&
        !(el.type === "connector" && (el.fromId === selectedId || el.toId === selectedId))
    );
    emitBoardUpdate(updated, pan, zoom, true);
    setSelectedId(null);
    setEditingId(null);
  }, [selectedId, elements, pan, zoom, emitBoardUpdate]);

  // Quick-branch mindmap node creation (+ handles, Tab, Enter)
  const handleBranchFromNode = useCallback(
    (sourceId: string, direction: "right" | "left" | "bottom" | "top") => {
      const src = elements.find((e) => e.id === sourceId);
      if (!src || !isNodeElement(src)) return;
      const b = getElementBounds(src);
      const newW = src.type === "diamond" ? 170 : 190;
      const newH = src.type === "sticky" ? 130 : src.type === "diamond" ? 130 : 90;
      const gap = 90;

      let nx = b.x;
      let ny = b.y;
      if (direction === "right") {
        nx = b.x + b.w + gap;
        ny = b.y + b.h / 2 - newH / 2;
      } else if (direction === "left") {
        nx = b.x - gap - newW;
        ny = b.y + b.h / 2 - newH / 2;
      } else if (direction === "bottom") {
        nx = b.x + b.w / 2 - newW / 2;
        ny = b.y + b.h + gap;
      } else {
        nx = b.x + b.w / 2 - newW / 2;
        ny = b.y - gap - newH;
      }

      // Avoid overlap with existing siblings
      while (
        elements.some((el) => {
          if (!isNodeElement(el)) return false;
          const eb = getElementBounds(el);
          return Math.abs(eb.x - nx) < 40 && Math.abs(eb.y - ny) < 40;
        })
      ) {
        if (direction === "right" || direction === "left") ny += newH + 28;
        else nx += newW + 28;
      }

      const newNodeId = `node-${Date.now()}`;
      const newNode: CanvasElement =
        src.type === "sticky"
          ? {
              id: newNodeId,
              type: "sticky",
              x: Math.round(nx),
              y: Math.round(ny),
              width: newW,
              height: newH,
              text: "Nova ideia",
              color: src.color,
              rotation: 0,
              zIndex: 2,
            }
          : {
              id: newNodeId,
              type: "rectangle",
              x: Math.round(nx),
              y: Math.round(ny),
              width: newW,
              height: newH,
              label: "Nova etapa",
              fillColor: "#ffffff",
              strokeColor:
                src.type === "rectangle" || src.type === "diamond" || src.type === "circle"
                  ? src.strokeColor || "#6c63ff"
                  : "#6c63ff",
              textColor: "#18181b",
              zIndex: 2,
            };

      const anchors = getBestAnchorPair(src, newNode);
      const newConn: ConnectorElement = {
        id: `conn-${Date.now() + 1}`,
        type: "connector",
        fromId: src.id,
        toId: newNodeId,
        ...anchors,
        color: "#6c63ff",
        style: "bezier",
        zIndex: 1,
      };

      emitBoardUpdate([...elements, newConn, newNode], pan, zoom, true);
      setSelectedId(newNodeId);
      setEditingId(newNodeId);
    },
    [elements, pan, zoom, emitBoardUpdate]
  );

  // Fit diagram to viewport
  const handleFitView = useCallback(() => {
    if (!containerRef.current) return;
    const nodes = elements.filter((e) => e.type !== "path");
    if (nodes.length === 0) {
      setZoom(1);
      setPan({ x: 50, y: 50 });
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const el of nodes) {
      const b = getElementBounds(el);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w);
      maxY = Math.max(maxY, b.y + b.h);
    }
    const rect = containerRef.current.getBoundingClientRect();
    const pad = 80;
    const contentW = Math.max(200, maxX - minX);
    const contentH = Math.max(200, maxY - minY);
    const scaleX = (rect.width - pad * 2) / contentW;
    const scaleY = (rect.height - pad * 2) / contentH;
    const nextZoom = Math.min(Math.max(Math.min(scaleX, scaleY), 0.35), 1.25);
    const nextPanX = (rect.width - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = (rect.height - contentH * nextZoom) / 2 - minY * nextZoom;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
    emitBoardUpdate(elements, { x: nextPanX, y: nextPanY }, nextZoom, false);
  }, [elements, emitBoardUpdate]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editingId) {
        if (e.key === "Escape") setEditingId(null);
        return;
      }

      if (e.code === "Space" && !isSpacePressed) {
        setIsSpacePressed(true);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedId) {
          e.preventDefault();
          handleDeleteSelected();
        }
      } else if (e.key === "Escape") {
        setSelectedId(null);
        setConnectorStart(null);
        setTempConnectorEnd(null);
        setActiveTool("select");
      } else if (e.key === "Tab" && selectedId) {
        e.preventDefault();
        handleBranchFromNode(selectedId, "right");
      } else if (e.key === "Enter" && selectedId) {
        const sel = elements.find((el) => el.id === selectedId);
        if (sel && isNodeElement(sel)) {
          e.preventDefault();
          // Find parent if exists, else branch bottom
          const incoming = elements.find(
            (el): el is ConnectorElement => el.type === "connector" && el.toId === selectedId
          );
          if (incoming?.fromId) {
            handleBranchFromNode(incoming.fromId, "bottom");
          } else {
            handleBranchFromNode(selectedId, "bottom");
          }
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && selectedId) {
        const src = elements.find((el) => el.id === selectedId);
        if (src) clipboardRef.current = src;
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && clipboardRef.current) {
        const src = clipboardRef.current;
        const copyId = `${src.type}-${Date.now()}`;
        if (src.type !== "connector" && src.type !== "path") {
          const pasted: CanvasElement = {
            ...src,
            id: copyId,
            x: src.x + 40,
            y: src.y + 40,
          };
          emitBoardUpdate([...elements, pasted], pan, zoom, true);
          setSelectedId(copyId);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setIsSpacePressed(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    editingId,
    selectedId,
    elements,
    isSpacePressed,
    pan,
    zoom,
    handleUndo,
    handleRedo,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleBranchFromNode,
    emitBoardUpdate,
  ]);

  // Export PNG / SVG (Light mode)
  useEffect(() => {
    if (!exportTrigger) return;
    if (!svgRef.current) return;

    if (exportTrigger.type === "svg") {
      const serializer = new XMLSerializer();
      const svgStr = serializer.serializeToString(svgRef.current);
      const blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${board.title.replace(/\s+/g, "_")}.svg`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (exportTrigger.type === "png") {
      void (async () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = 1600;
        canvas.height = 1000;
        ctx.fillStyle = "#f8f9fc";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw basic nodes snapshot (including attached images)
        for (const el of elements) {
          if (el.type === "sticky") {
            const c = PASTEL_COLORS[el.color] || PASTEL_COLORS.amber;
            ctx.fillStyle = c.bg;
            ctx.fillRect(el.x + pan.x, el.y + pan.y, el.width, el.height);
            ctx.fillStyle = c.text;
            ctx.font = "bold 14px sans-serif";
            ctx.fillText(el.text.split("\n")[0] || "", el.x + pan.x + 14, el.y + pan.y + 30);
          } else if (el.type === "rectangle" || el.type === "circle" || el.type === "diamond") {
            const norm = normalizeLightShapeColors(el);
            ctx.fillStyle = norm.bg;
            ctx.strokeStyle = norm.stroke;
            ctx.lineWidth = 2;
            ctx.fillRect(el.x + pan.x, el.y + pan.y, el.width, el.height);
            ctx.strokeRect(el.x + pan.x, el.y + pan.y, el.width, el.height);
            ctx.fillStyle = norm.text;
            ctx.font = "bold 13px sans-serif";
            ctx.fillText(el.label.split("\n")[0] || "", el.x + pan.x + 14, el.y + pan.y + 30);
          } else if (el.type === "image") {
            try {
              const imgEl = await new Promise<HTMLImageElement>((resolve, reject) => {
                const im = new Image();
                im.onload = () => resolve(im);
                im.onerror = () => reject(new Error("img load"));
                im.src = el.src;
              });
              ctx.drawImage(imgEl, el.x + pan.x, el.y + pan.y, el.width, el.height);
            } catch {}
          }
        }
        const url = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url;
        a.download = `${board.title.replace(/\s+/g, "_")}.png`;
        a.click();
      })();
    }
  }, [exportTrigger]);

  // Non-passive native wheel listener so Ctrl+Wheel / trackpad pinch zooms ONLY the canvas (never the browser page)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const { pan: curPan, zoom: curZoom } = panZoomRef.current;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
      const newZoom = Math.min(Math.max(curZoom * zoomFactor, 0.25), 2.5);
      const newPanX = mouseX - (mouseX - curPan.x) * (newZoom / curZoom);
      const newPanY = mouseY - (mouseY - curPan.y) * (newZoom / curZoom);
      setZoom(newZoom);
      setPan({ x: newPanX, y: newPanY });
    };
    el.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleNativeWheel);
  }, []);

  const handlePointerDownCanvas = (e: React.MouseEvent) => {
    const isCtrlPan = (e.ctrlKey || e.metaKey) && e.button === 0;
    if (e.button === 1 || activeTool === "pan" || isSpacePressed || isCtrlPan) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    const { x, y } = screenToCanvas(e.clientX, e.clientY);

    if (activeTool === "pen") {
      setCurrentPath([{ x, y }]);
      return;
    }

    if (activeTool === "connector") {
      if (!connectorStart) {
        setConnectorStart({ x, y });
        setTempConnectorEnd({ x, y });
      } else {
        const newConn: ConnectorElement = {
          id: `conn-${Date.now()}`,
          type: "connector",
          fromId: connectorStart.elementId,
          startX: connectorStart.x,
          startY: connectorStart.y,
          endX: x,
          endY: y,
          color: "#6c63ff",
          style: "bezier",
          zIndex: 1,
        };
        emitBoardUpdate([...elements, newConn], pan, zoom, true);
        setConnectorStart(null);
        setTempConnectorEnd(null);
        setActiveTool("select");
      }
      return;
    }

    if (activeTool === "sticky") {
      const id = `sticky-${Date.now()}`;
      const newEl: StickyNoteElement = {
        id,
        type: "sticky",
        x: Math.round(x - 95),
        y: Math.round(y - 70),
        width: 190,
        height: 140,
        text: "Nova nota",
        color: selectedColor,
        rotation: 0,
        zIndex: 2,
      };
      emitBoardUpdate([...elements, newEl], pan, zoom, true);
      setSelectedId(id);
      setEditingId(id);
      setActiveTool("select");
      return;
    }

    if (activeTool === "rectangle" || activeTool === "diamond" || activeTool === "circle") {
      const w = activeTool === "diamond" ? 160 : activeTool === "circle" ? 130 : 190;
      const h = activeTool === "diamond" ? 140 : activeTool === "circle" ? 130 : 95;
      const id = `${activeTool}-${Date.now()}`;
      const accentHex = PASTEL_COLORS[selectedColor]?.accent || "#6c63ff";
      const newEl: ShapeElement = {
        id,
        type: activeTool,
        x: Math.round(x - w / 2),
        y: Math.round(y - h / 2),
        width: w,
        height: h,
        label: activeTool === "diamond" ? "Decisão?" : "Nova etapa",
        fillColor: "#ffffff",
        strokeColor: accentHex,
        textColor: "#18181b",
        zIndex: 2,
      };
      emitBoardUpdate([...elements, newEl], pan, zoom, true);
      setSelectedId(id);
      setEditingId(id);
      setActiveTool("select");
      return;
    }

    if (activeTool === "text") {
      const id = `text-${Date.now()}`;
      const newEl: TextElement = {
        id,
        type: "text",
        x: Math.round(x - 70),
        y: Math.round(y - 16),
        text: "Texto livre",
        fontSize: 16,
        color: "#18181b",
        zIndex: 3,
      };
      emitBoardUpdate([...elements, newEl], pan, zoom, true);
      setSelectedId(id);
      setEditingId(id);
      setActiveTool("select");
      return;
    }

    // Deselect on empty canvas click
    setSelectedId(null);
    setEditingId(null);
  };

  const handlePointerMoveCanvas = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    const { x, y } = screenToCanvas(e.clientX, e.clientY);

    if (resizingState) {
      const dx = x - resizingState.startX;
      const dy = y - resizingState.startY;
      const nextW = Math.max(90, Math.round(resizingState.origW + dx));
      let nextH = Math.max(56, Math.round(resizingState.origH + dy));
      let updated = elements.map((el) => {
        if (el.id !== resizingState.id || !isNodeElement(el)) return el;
        if (el.type === "image" && !e.shiftKey) {
          const ratio = el.aspectRatio || resizingState.origW / Math.max(1, resizingState.origH);
          nextH = Math.max(60, Math.round(nextW / ratio));
        }
        return { ...el, width: nextW, height: nextH };
      });
      updated = syncConnectedEdges(updated, resizingState.id);
      onUpdateBoard({ ...board, elements: updated });
      return;
    }

    if (draggingId) {
      const nx = Math.round(x - dragOffset.x);
      const ny = Math.round(y - dragOffset.y);
      let updated = elements.map((el) =>
        el.id === draggingId && el.type !== "connector" && el.type !== "path"
          ? { ...el, x: nx, y: ny }
          : el
      );
      updated = syncConnectedEdges(updated, draggingId);
      onUpdateBoard({ ...board, elements: updated });
      return;
    }

    if (currentPath) {
      setCurrentPath((prev) => (prev ? [...prev, { x, y }] : null));
      return;
    }

    if (connectorStart) {
      setTempConnectorEnd({ x, y });
    }
  };

  const handlePointerUpCanvas = () => {
    if (isPanning) {
      setIsPanning(false);
      emitBoardUpdate(elements, pan, zoom, false);
    }
    if (draggingId) {
      setDraggingId(null);
      emitBoardUpdate(elements, pan, zoom, true);
    }
    if (resizingState) {
      setResizingState(null);
      emitBoardUpdate(elements, pan, zoom, true);
    }
    if (currentPath) {
      if (currentPath.length > 2) {
        const newPath: PathElement = {
          id: `path-${Date.now()}`,
          type: "path",
          points: currentPath,
          color: PASTEL_COLORS[selectedColor]?.accent || "#6c63ff",
          strokeWidth: 3,
          zIndex: 2,
        };
        emitBoardUpdate([...elements, newPath], pan, zoom, true);
      }
      setCurrentPath(null);
    }
  };

  const handleElementPointerDown = (e: React.MouseEvent, el: CanvasElement) => {
    if ((e.ctrlKey || e.metaKey) && e.button === 0) {
      // Allow Ctrl + click & hold anywhere (even over nodes) to pan the board
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }
    e.stopPropagation();
    if (activeTool === "pan" || isSpacePressed) return;

    const { x, y } = screenToCanvas(e.clientX, e.clientY);

    if (activeTool === "connector") {
      const b = getElementBounds(el);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;

      if (!connectorStart) {
        setConnectorStart({ elementId: el.id, x: cx, y: cy });
        setTempConnectorEnd({ x: cx, y: cy });
      } else if (connectorStart.elementId !== el.id) {
        const fromEl = connectorStart.elementId
          ? elements.find((n) => n.id === connectorStart.elementId)
          : null;
        const anchors = fromEl
          ? getBestAnchorPair(fromEl, el)
          : { startX: connectorStart.x, startY: connectorStart.y, endX: cx, endY: cy };

        const newConn: ConnectorElement = {
          id: `conn-${Date.now()}`,
          type: "connector",
          fromId: connectorStart.elementId,
          toId: el.id,
          ...anchors,
          color: "#6c63ff",
          style: "bezier",
          zIndex: 1,
        };
        emitBoardUpdate([...elements, newConn], pan, zoom, true);
        setConnectorStart(null);
        setTempConnectorEnd(null);
        setActiveTool("select");
      }
      return;
    }

    setSelectedId(el.id);
    if (el.type !== "connector" && el.type !== "path") {
      setDraggingId(el.id);
      setDragOffset({ x: x - el.x, y: y - el.y });
    }
  };

  const updateElementText = (id: string, textVal: string) => {
    const updated = elements.map((el) => {
      if (el.id !== id) return el;
      if (el.type === "sticky" || el.type === "text") return { ...el, text: textVal };
      if (el.type === "image") return { ...el, caption: textVal };
      if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
        return { ...el, label: textVal };
      }
      if (el.type === "connector") return { ...el, label: textVal };
      return el;
    });
    emitBoardUpdate(updated, pan, zoom, false);
  };

  const updateSelectedColor = (colorKey: PastelColor) => {
    setSelectedColor(colorKey);
    if (!selectedId) return;
    const def = PASTEL_COLORS[colorKey];
    const updated = elements.map((el) => {
      if (el.id !== selectedId) return el;
      if (el.type === "sticky") return { ...el, color: colorKey };
      if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
        return { ...el, fillColor: def.bg, strokeColor: def.border, textColor: def.text };
      }
      if (el.type === "connector" || el.type === "path") {
        return { ...el, color: def.accent };
      }
      return el;
    });
    emitBoardUpdate(updated, pan, zoom, true);
  };

  const resetSelectedShapeToWhite = () => {
    if (!selectedId) return;
    const updated = elements.map((el) => {
      if (el.id !== selectedId) return el;
      if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
        return { ...el, fillColor: "#ffffff", strokeColor: "#6c63ff", textColor: "#18181b" };
      }
      return el;
    });
    emitBoardUpdate(updated, pan, zoom, true);
  };

  const selectedElement = elements.find((el) => el.id === selectedId) || null;

  return (
    <div
      ref={containerRef}
      onMouseDown={handlePointerDownCanvas}
      onMouseMove={handlePointerMoveCanvas}
      onMouseUp={handlePointerUpCanvas}
      onMouseLeave={handlePointerUpCanvas}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          if (!isFileDragOver) setIsFileDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFileDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsFileDragOver(false);
          const pos = screenToCanvas(e.clientX, e.clientY);
          void insertImageFiles(e.dataTransfer.files, pos);
        }
      }}
      className={`relative w-full ${
        fullScreen
          ? "flex-1 min-h-0 rounded-none border-0"
          : "h-[680px] sm:h-[740px] rounded-[28px] border border-[#eef0f6] shadow-sm"
      } bg-[#f8f9fc] overflow-hidden select-none ${
        isFileDragOver ? "ring-2 ring-inset ring-[#6c63ff]/60 bg-[#f1effe]/40" : ""
      } ${
        isPanning
          ? "cursor-grabbing"
          : activeTool === "pan" || isSpacePressed
          ? "cursor-grab"
          : activeTool === "select"
          ? "cursor-default"
          : "cursor-crosshair"
      }`}
      style={{
        backgroundImage: `radial-gradient(#cbd5e1 1.25px, transparent 1.25px)`,
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void insertImageFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {isFileDragOver && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-[#6c63ff]/5 backdrop-blur-[1px]">
          <div className="px-5 py-3 rounded-2xl bg-white/95 border border-[#6c63ff]/40 shadow-xl flex items-center gap-2.5 text-xs font-bold text-[#6c63ff]">
            <ImagePlus className="w-4 h-4" />
            <span>Solte a imagem para anexar ao fluxograma</span>
          </div>
        </div>
      )}

      {/* Top-Left Subtle Hint Pill */}
      <div className="absolute top-4 left-4 z-30 hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-[#eef0f6] shadow-xs text-[11px] font-semibold text-[#64748b] pointer-events-none">
        <span>Dica:</span>
        <span className="px-1.5 py-0.5 rounded bg-[#f1effe] text-[#6c63ff] font-bold">Tab</span>
        <span>ramifica filho</span>
        <span>·</span>
        <span className="px-1.5 py-0.5 rounded bg-[#f1effe] text-[#6c63ff] font-bold">Enter</span>
        <span>irmão</span>
        <span>·</span>
        <span className="px-1.5 py-0.5 rounded bg-[#f1effe] text-[#6c63ff] font-bold">Ctrl + arrastar</span>
        <span>move o quadro</span>
        <span>·</span>
        <span className="px-1.5 py-0.5 rounded bg-[#f1effe] text-[#6c63ff] font-bold">Ctrl+V</span>
        <span>cola imagem</span>
      </div>

      {/* Selected Element Floating Mini-Toolbar (Top Center) */}
      {selectedElement && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute top-4 left-1/2 -translate-x-1/2 z-40 bg-white/95 backdrop-blur-md border border-[#eef0f6] rounded-full px-3 py-1.5 shadow-xl flex items-center gap-2 animate-scale-in"
        >
          {/* Pastel Color Dots (hidden for attached images) */}
          {selectedElement.type !== "image" && (
            <div className="flex items-center gap-1 pr-1.5 border-r border-[#eef0f6]">
              {(Object.keys(PASTEL_COLORS) as PastelColor[]).map((ck) => (
                <button
                  key={ck}
                  type="button"
                  onClick={() => updateSelectedColor(ck)}
                  title={PASTEL_COLORS[ck].name}
                  className="w-5 h-5 rounded-full border border-black/10 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: PASTEL_COLORS[ck].bg }}
                />
              ))}
              {(selectedElement.type === "rectangle" ||
                selectedElement.type === "diamond" ||
                selectedElement.type === "circle") && (
                <button
                  type="button"
                  onClick={resetSelectedShapeToWhite}
                  title="Branco padrão"
                  className="w-5 h-5 rounded-full bg-white border border-[#cbd5e1] hover:scale-110 transition-transform cursor-pointer"
                />
              )}
            </div>
          )}

          {/* Image Actions */}
          {selectedElement.type === "image" && (
            <div className="flex items-center gap-1 pr-1.5 border-r border-[#eef0f6]">
              <button
                type="button"
                title="Substituir imagem"
                onClick={() => {
                  replaceImageIdRef.current = selectedElement.id;
                  fileInputRef.current?.click();
                }}
                className="px-2.5 py-1 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[11px] font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1 cursor-pointer"
              >
                <ImagePlus className="w-3 h-3" />
                <span>Substituir</span>
              </button>
              <button
                type="button"
                title="Editar legenda"
                onClick={() => setEditingId(selectedElement.id)}
                className="px-2.5 py-1 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[11px] font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1 cursor-pointer"
              >
                <Tag className="w-3 h-3" />
                <span>Legenda</span>
              </button>
            </div>
          )}

          {/* Connector Style Switcher */}
          {selectedElement.type === "connector" && (
            <div className="flex items-center gap-1 pr-1.5 border-r border-[#eef0f6]">
              {(
                [
                  { id: "bezier", icon: Spline, title: "Curva" },
                  { id: "step", icon: CornerDownRight, title: "Degrau" },
                  { id: "straight", icon: Minus, title: "Reta" },
                ] as const
              ).map((st) => {
                const Icon = st.icon;
                const isAct = (selectedElement.style || "bezier") === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    title={st.title}
                    onClick={() => {
                      const updated = elements.map((el) =>
                        el.id === selectedElement.id && el.type === "connector"
                          ? { ...el, style: st.id }
                          : el
                      );
                      emitBoardUpdate(updated, pan, zoom, true);
                    }}
                    className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                      isAct
                        ? "bg-[#6c63ff] text-white"
                        : "text-[#64748b] hover:bg-[#f4f5f9]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                );
              })}
              <button
                type="button"
                title="Editar rótulo"
                onClick={() => setEditingId(selectedElement.id)}
                className="px-2.5 py-1 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[11px] font-bold text-[#475569] hover:text-[#6c63ff] flex items-center gap-1 cursor-pointer"
              >
                <Tag className="w-3 h-3" />
                <span>Rótulo</span>
              </button>
            </div>
          )}

          {/* Duplicate & Delete */}
          <button
            type="button"
            onClick={handleDuplicateSelected}
            title="Duplicar (Ctrl+D)"
            className="w-7 h-7 rounded-full hover:bg-[#f4f5f9] text-[#475569] hover:text-[#18181b] flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            title="Excluir (Del)"
            className="w-7 h-7 rounded-full hover:bg-red-50 text-[#475569] hover:text-red-500 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Transform Layer */}
      <div
        className="absolute inset-0 origin-top-left"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        {/* SVG Connectors & Freehand Paths */}
        <svg
          ref={svgRef}
          className="overflow-visible pointer-events-none absolute top-0 left-0 w-1 h-1"
        >
          <defs>
            <marker
              id="sumios-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#6c63ff" />
            </marker>
            <marker
              id="sumios-arrow-muted"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#94a3b8" />
            </marker>
          </defs>

          {elements
            .filter((el): el is ConnectorElement => el.type === "connector")
            .map((conn) => {
              const d = buildConnectorPath(conn);
              const isSel = selectedId === conn.id;
              const strokeColor = isSel ? "#6c63ff" : conn.color || "#94a3b8";

              return (
                <g
                  key={conn.id}
                  className="pointer-events-auto cursor-pointer"
                  onMouseDown={(e) => handleElementPointerDown(e, conn)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(conn.id);
                    setEditingId(conn.id);
                  }}
                >
                  <path d={d} fill="none" stroke="transparent" strokeWidth="16" />
                  <path
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSel ? 3 : 2.2}
                    markerEnd={isSel ? "url(#sumios-arrow)" : "url(#sumios-arrow-muted)"}
                  />
                </g>
              );
            })}

          {connectorStart && tempConnectorEnd && (
            <path
              d={buildConnectorPath({
                id: "temp",
                type: "connector",
                startX: connectorStart.x,
                startY: connectorStart.y,
                endX: tempConnectorEnd.x,
                endY: tempConnectorEnd.y,
                style: "bezier",
              })}
              fill="none"
              stroke="#6c63ff"
              strokeWidth="2.2"
              strokeDasharray="6 4"
              markerEnd="url(#sumios-arrow)"
            />
          )}

          {elements
            .filter((el): el is PathElement => el.type === "path")
            .map((p) => {
              const d = p.points.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
              return (
                <path
                  key={p.id}
                  d={d}
                  fill="none"
                  stroke={p.color || "#6c63ff"}
                  strokeWidth={p.strokeWidth || 3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-auto cursor-pointer"
                  onMouseDown={(e) => handleElementPointerDown(e, p)}
                />
              );
            })}

          {currentPath && currentPath.length > 1 && (
            <path
              d={currentPath.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ")}
              fill="none"
              stroke={PASTEL_COLORS[selectedColor]?.accent || "#6c63ff"}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>

        {/* Connector Label Pills (HTML overlay for crisp editing) */}
        {elements
          .filter((el): el is ConnectorElement => el.type === "connector")
          .map((conn) => {
            if (!conn.label && editingId !== conn.id) return null;
            const mx = (conn.startX + conn.endX) / 2;
            const my = (conn.startY + conn.endY) / 2;
            const isEditing = editingId === conn.id;

            return (
              <div
                key={`lbl-${conn.id}`}
                style={{ left: mx, top: my }}
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={() => setEditingId(conn.id)}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              >
                {isEditing ? (
                  <input
                    autoFocus
                    type="text"
                    value={conn.label || ""}
                    onChange={(e) => updateElementText(conn.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") setEditingId(null);
                    }}
                    placeholder="Rótulo..."
                    className="px-2.5 py-0.5 rounded-full bg-white border-2 border-[#6c63ff] text-[11px] font-bold text-[#18181b] outline-none shadow-md w-28 text-center"
                  />
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#eef0f6] shadow-xs text-[11px] font-bold text-[#475569] whitespace-nowrap">
                    {conn.label}
                  </span>
                )}
              </div>
            );
          })}

        {/* HTML Nodes (Sticky Notes, Shapes, Texts) */}
        {elements.map((el) => {
          if (el.type === "connector" || el.type === "path") return null;
          const isSel = selectedId === el.id;
          const isEditing = editingId === el.id;

          if (el.type === "sticky") {
            const c = PASTEL_COLORS[el.color] || PASTEL_COLORS.amber;
            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementPointerDown(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(el.id);
                }}
                style={{
                  left: el.x,
                  top: el.y,
                  width: el.width,
                  height: el.height,
                  backgroundColor: c.bg,
                  color: c.text,
                  transform: `rotate(${el.rotation || 0}deg)`,
                }}
                className={`absolute rounded-[20px] p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between cursor-grab active:cursor-grabbing ${
                  isSel ? "ring-2 ring-[#6c63ff] ring-offset-2 ring-offset-[#f8f9fc] z-20" : "z-10"
                }`}
              >
                {isEditing ? (
                  <textarea
                    autoFocus
                    value={el.text}
                    onChange={(e) => updateElementText(el.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="w-full h-full bg-transparent resize-none outline-none text-xs sm:text-[13px] font-bold leading-snug"
                  />
                ) : (
                  <p className="text-xs sm:text-[13px] font-bold leading-snug whitespace-pre-wrap break-words overflow-hidden">
                    {el.text}
                  </p>
                )}

                <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-50 self-end">
                  POST-IT
                </span>

                {/* 4 Quick-Branch + Handles */}
                {isSel && !isEditing && (
                  <>
                    {(
                      [
                        { dir: "top", cls: "-top-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "right", cls: "top-1/2 -right-3.5 -translate-y-1/2" },
                        { dir: "bottom", cls: "-bottom-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "left", cls: "top-1/2 -left-3.5 -translate-y-1/2" },
                      ] as const
                    ).map((h) => (
                      <button
                        key={h.dir}
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBranchFromNode(el.id, h.dir);
                        }}
                        title="Ramificar novo nó conectado"
                        className={`absolute ${h.cls} w-6 h-6 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white shadow-md flex items-center justify-center transition-transform hover:scale-110 cursor-pointer z-30`}
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.6} />
                      </button>
                    ))}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const pt = screenToCanvas(e.clientX, e.clientY);
                        setResizingState({
                          id: el.id,
                          startX: pt.x,
                          startY: pt.y,
                          origW: el.width,
                          origH: el.height,
                        });
                      }}
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#6c63ff] cursor-nwse-resize z-30"
                    />
                  </>
                )}
              </div>
            );
          }

          if (el.type === "rectangle" || el.type === "circle" || el.type === "diamond") {
            const norm = normalizeLightShapeColors(el);
            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementPointerDown(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(el.id);
                }}
                style={{
                  left: el.x,
                  top: el.y,
                  width: el.width,
                  height: el.height,
                }}
                className={`absolute flex items-center justify-center cursor-grab active:cursor-grabbing ${
                  isSel ? "z-20" : "z-10"
                }`}
              >
                <div
                  style={{
                    backgroundColor: norm.bg,
                    borderColor: isSel ? "#6c63ff" : norm.stroke,
                    color: norm.text,
                    transform: el.type === "diamond" ? "rotate(45deg) scale(0.76)" : undefined,
                  }}
                  className={`w-full h-full border-2 shadow-sm hover:shadow-md transition-all flex items-center justify-center p-3 ${
                    el.type === "circle"
                      ? "rounded-full"
                      : el.type === "diamond"
                      ? "rounded-2xl"
                      : "rounded-[20px]"
                  } ${isSel ? "ring-4 ring-[#6c63ff]/15" : ""}`}
                >
                  <div
                    style={{
                      transform: el.type === "diamond" ? "rotate(-45deg)" : undefined,
                    }}
                    className="w-full h-full flex items-center justify-center text-center"
                  >
                    {isEditing ? (
                      <textarea
                        autoFocus
                        value={el.label}
                        onChange={(e) => updateElementText(el.id, e.target.value)}
                        onBlur={() => setEditingId(null)}
                        onMouseDown={(e) => e.stopPropagation()}
                        className="w-full h-full bg-transparent resize-none outline-none text-xs font-bold text-center flex items-center justify-center"
                      />
                    ) : (
                      <p className="text-xs font-bold leading-snug whitespace-pre-wrap break-words">
                        {el.label}
                      </p>
                    )}
                  </div>
                </div>

                {/* 4 Quick-Branch + Handles */}
                {isSel && !isEditing && (
                  <>
                    {(
                      [
                        { dir: "top", cls: "-top-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "right", cls: "top-1/2 -right-3.5 -translate-y-1/2" },
                        { dir: "bottom", cls: "-bottom-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "left", cls: "top-1/2 -left-3.5 -translate-y-1/2" },
                      ] as const
                    ).map((h) => (
                      <button
                        key={h.dir}
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBranchFromNode(el.id, h.dir);
                        }}
                        title="Ramificar novo nó conectado"
                        className={`absolute ${h.cls} w-6 h-6 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white shadow-md flex items-center justify-center transition-transform hover:scale-110 cursor-pointer z-30`}
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.6} />
                      </button>
                    ))}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const pt = screenToCanvas(e.clientX, e.clientY);
                        setResizingState({
                          id: el.id,
                          startX: pt.x,
                          startY: pt.y,
                          origW: el.width,
                          origH: el.height,
                        });
                      }}
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#6c63ff] cursor-nwse-resize z-30"
                    />
                  </>
                )}
              </div>
            );
          }

          if (el.type === "image") {
            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementPointerDown(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(el.id);
                }}
                style={{
                  left: el.x,
                  top: el.y,
                  width: el.width,
                  height: el.height,
                }}
                className={`absolute rounded-[20px] bg-white border shadow-md p-1.5 flex flex-col cursor-grab active:cursor-grabbing transition-shadow ${
                  isSel
                    ? "border-[#6c63ff] ring-2 ring-[#6c63ff]/25 shadow-lg z-20"
                    : "border-[#eef0f6] hover:border-[#cbd5e1] z-10"
                }`}
              >
                <div className="w-full flex-1 min-h-0 rounded-[14px] overflow-hidden bg-[#f8f9fc] flex items-center justify-center">
                  <img
                    src={el.src}
                    alt={el.caption || "Imagem anexada"}
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                </div>

                {(isEditing || Boolean(el.caption?.trim())) && (
                  <div className="pt-1.5 px-1.5 pb-0.5 shrink-0">
                    {isEditing ? (
                      <input
                        autoFocus
                        type="text"
                        placeholder="Adicionar legenda..."
                        value={el.caption || ""}
                        onChange={(e) => updateElementText(el.id, e.target.value)}
                        onBlur={() => setEditingId(null)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === "Escape") setEditingId(null);
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                        className="w-full bg-[#f8f9fc] border border-[#eef0f6] focus:border-[#6c63ff] rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[#18181b] text-center outline-none"
                      />
                    ) : (
                      <p className="text-[11px] font-semibold text-[#475569] text-center truncate">
                        {el.caption}
                      </p>
                    )}
                  </div>
                )}

                {isSel && !isEditing && (
                  <>
                    {(
                      [
                        { dir: "top", cls: "-top-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "right", cls: "top-1/2 -right-3.5 -translate-y-1/2" },
                        { dir: "bottom", cls: "-bottom-3.5 left-1/2 -translate-x-1/2" },
                        { dir: "left", cls: "top-1/2 -left-3.5 -translate-y-1/2" },
                      ] as const
                    ).map((h) => (
                      <button
                        key={h.dir}
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleBranchFromNode(el.id, h.dir);
                        }}
                        title="Ramificar novo nó conectado"
                        className={`absolute ${h.cls} w-6 h-6 rounded-full bg-[#6c63ff] hover:bg-[#5a52e0] text-white shadow-md flex items-center justify-center transition-transform hover:scale-110 cursor-pointer z-30`}
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.6} />
                      </button>
                    ))}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const pt = screenToCanvas(e.clientX, e.clientY);
                        setResizingState({
                          id: el.id,
                          startX: pt.x,
                          startY: pt.y,
                          origW: el.width,
                          origH: el.height,
                        });
                      }}
                      className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-white border-2 border-[#6c63ff] cursor-nwse-resize z-30"
                    />
                  </>
                )}
              </div>
            );
          }

          if (el.type === "text") {
            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementPointerDown(e, el)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(el.id);
                }}
                style={{ left: el.x, top: el.y, minWidth: 120 }}
                className={`absolute px-3 py-1.5 rounded-xl cursor-grab active:cursor-grabbing ${
                  isSel ? "ring-2 ring-[#6c63ff] bg-white/80 z-20" : "z-10"
                }`}
              >
                {isEditing ? (
                  <input
                    autoFocus
                    type="text"
                    value={el.text}
                    onChange={(e) => updateElementText(el.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === "Escape") setEditingId(null);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="bg-transparent outline-none text-sm font-bold text-[#18181b]"
                  />
                ) : (
                  <span className="text-sm font-bold text-[#18181b] whitespace-pre-wrap">
                    {el.text}
                  </span>
                )}
              </div>
            );
          }

          return null;
        })}
      </div>

      {/* FLOATING BOTTOM CENTER TOOLBAR (Light Mode SumiOS Pill) */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute bottom-5 left-1/2 -translate-x-1/2 z-40 bg-white/95 backdrop-blur-md border border-[#eef0f6] rounded-full px-2.5 py-1.5 shadow-xl flex items-center gap-1 select-none"
      >
        {(
          [
            { id: "select", icon: MousePointer, title: "Selecionar (V)" },
            { id: "pan", icon: Hand, title: "Mover tela (Espaço)" },
            { id: "sticky", icon: StickyNote, title: "Post-it Pastel" },
            { id: "rectangle", icon: Square, title: "Etapa / Cartão" },
            { id: "diamond", icon: Diamond, title: "Decisão / Condição" },
            { id: "circle", icon: CircleIcon, title: "Início / Fim" },
            { id: "connector", icon: ArrowUpRight, title: "Conector Inteligente" },
            { id: "pen", icon: PenTool, title: "Caneta Livre" },
            { id: "text", icon: Type, title: "Texto Livre" },
          ] as { id: ToolType; icon: typeof MousePointer; title: string }[]
        ).map((t) => {
          const Icon = t.icon;
          const isAct = activeTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              title={t.title}
              onClick={() => {
                setActiveTool(t.id);
                setConnectorStart(null);
                setTempConnectorEnd(null);
              }}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                isAct
                  ? "bg-[#6c63ff] text-white shadow-sm"
                  : "text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={2} />
            </button>
          );
        })}

        <button
          type="button"
          title="Anexar imagem"
          onClick={() => {
            replaceImageIdRef.current = null;
            fileInputRef.current?.click();
          }}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all cursor-pointer text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9]"
        >
          <ImagePlus className="w-4 h-4" strokeWidth={2} />
        </button>

        <div className="h-5 w-px bg-[#eef0f6] mx-1" />

        <button
          type="button"
          onClick={handleUndo}
          disabled={undoStack.length === 0}
          title="Desfazer (Ctrl+Z)"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] disabled:opacity-35 cursor-pointer"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          title="Refazer (Ctrl+Y)"
          className="w-9 h-9 rounded-full flex items-center justify-center text-[#64748b] hover:text-[#18181b] hover:bg-[#f4f5f9] disabled:opacity-35 cursor-pointer"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* FLOATING BOTTOM RIGHT ZOOM & FIT CONTROLS (Light Mode SumiOS Pill) */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="hidden sm:flex absolute bottom-5 right-5 z-40 bg-white/95 backdrop-blur-md border border-[#eef0f6] rounded-full px-3 py-1.5 shadow-xl items-center gap-1.5 select-none"
      >
        <button
          type="button"
          onClick={() => {
            const newZ = Math.max(zoom * 0.85, 0.25);
            setZoom(newZ);
            emitBoardUpdate(elements, pan, newZ, false);
          }}
          title="Zoom Out"
          className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <span className="text-xs font-extrabold text-[#18181b] px-1.5 min-w-[44px] text-center">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={() => {
            const newZ = Math.min(zoom * 1.15, 2.5);
            setZoom(newZ);
            emitBoardUpdate(elements, pan, newZ, false);
          }}
          title="Zoom In"
          className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-[#eef0f6] mx-0.5" />

        <button
          type="button"
          onClick={handleFitView}
          title="Enquadrar tudo na tela"
          className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 50, y: 50 });
            emitBoardUpdate(elements, { x: 50, y: 50 }, 1, false);
          }}
          title="Resetar visualização (100%)"
          className="w-7 h-7 rounded-full bg-[#f4f5f9] hover:bg-[#f1effe] text-[#475569] hover:text-[#6c63ff] flex items-center justify-center transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
