"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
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
  Palette,
  Check,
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
} from "./types";

interface WhiteboardCanvasProps {
  board: Whiteboard;
  onUpdateBoard: (updated: Whiteboard) => void;
  exportTrigger?: { type: "png" | "svg"; timestamp: number } | null;
}

export const WhiteboardCanvas: React.FC<WhiteboardCanvasProps> = ({
  board,
  onUpdateBoard,
  exportTrigger,
}) => {
  // Viewport transformation
  const [pan, setPan] = useState(board.pan || { x: 50, y: 50 });
  const [zoom, setZoom] = useState(board.zoom || 1);

  // Tools state
  const [activeTool, setActiveTool] = useState<ToolType>("select");
  const [selectedColor, setSelectedColor] = useState<PastelColor>("amber");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [colorMenuOpen, setColorMenuOpen] = useState(false);

  // Dragging / Drawing state
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [isDraggingElement, setIsDraggingElement] = useState(false);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Freehand path drawing state
  const [currentPath, setCurrentPath] = useState<{ x: number; y: number }[] | null>(null);

  // Connector drawing state
  const [connectorStart, setConnectorStart] = useState<{
    elementId?: string;
    x: number;
    y: number;
  } | null>(null);
  const [tempConnectorEnd, setTempConnectorEnd] = useState<{ x: number; y: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Elements state synced with active board
  const elements = board.elements;

  // Debounced auto-save notification to parent
  const emitBoardUpdate = useCallback(
    (newElements: CanvasElement[], newPan = pan, newZoom = zoom) => {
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
    [board, pan, zoom, onUpdateBoard]
  );

  // ----------------------------------------------------
  // COORDINATE TRANSFORMS (Screen <-> Canvas)
  // ----------------------------------------------------
  const screenToCanvas = useCallback(
    (screenX: number, screenY: number) => {
      if (!containerRef.current) return { x: 0, y: 0 };
      const rect = containerRef.current.getBoundingClientRect();
      const x = (screenX - rect.left - pan.x) / zoom;
      const y = (screenY - rect.top - pan.y) / zoom;
      return { x, y };
    },
    [pan, zoom]
  );

  // ----------------------------------------------------
  // KEYBOARD SHORTCUTS
  // ----------------------------------------------------
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if editing text
      if (editingId) return;

      if (e.code === "Space" && !isSpacePressed) {
        setIsSpacePressed(true);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedId) {
          const updated = elements.filter((el) => el.id !== selectedId);
          emitBoardUpdate(updated);
          setSelectedId(null);
        }
      } else if (e.key === "Escape") {
        setSelectedId(null);
        setEditingId(null);
        setConnectorStart(null);
        setTempConnectorEnd(null);
        setActiveTool("select");
      } else if ((e.ctrlKey || e.metaKey) && e.key === "d") {
        e.preventDefault();
        handleDuplicateSelected();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setIsSpacePressed(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [editingId, selectedId, elements, isSpacePressed, emitBoardUpdate]);

  // ----------------------------------------------------
  // WHEEL ZOOM (Centered on mouse cursor)
  // ----------------------------------------------------
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const zoomFactor = e.deltaY < 0 ? 1.1 : 0.9;
    const newZoom = Math.min(Math.max(zoom * zoomFactor, 0.25), 2.5);

    // Keep point under cursor invariant:
    // (mouseX - newPan.x) / newZoom === (mouseX - pan.x) / zoom
    const newPanX = mouseX - (mouseX - pan.x) * (newZoom / zoom);
    const newPanY = mouseY - (mouseY - pan.y) * (newZoom / zoom);

    setZoom(newZoom);
    setPan({ x: newPanX, y: newPanY });
    emitBoardUpdate(elements, { x: newPanX, y: newPanY }, newZoom);
  };

  // ----------------------------------------------------
  // ELEMENT CREATION HELPERS
  // ----------------------------------------------------
  const handleCanvasClick = (e: React.MouseEvent) => {
    // If we just finished a drag or pan, do not create
    if (isPanning || isDraggingElement) return;

    const { x, y } = screenToCanvas(e.clientX, e.clientY);

    if (activeTool === "sticky") {
      const newSticky: StickyNoteElement = {
        id: `sticky-${Date.now()}`,
        type: "sticky",
        x: Math.round(x - 90),
        y: Math.round(y - 70),
        width: 190,
        height: 140,
        text: "Nova Nota\nClique duplo para editar",
        color: selectedColor,
        rotation: Math.floor(Math.random() * 5) - 2, // -2 to +2 deg
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newSticky];
      emitBoardUpdate(updated);
      setSelectedId(newSticky.id);
      setActiveTool("select");
    } else if (activeTool === "rectangle") {
      const newShape: ShapeElement = {
        id: `rect-${Date.now()}`,
        type: "rectangle",
        x: Math.round(x - 100),
        y: Math.round(y - 50),
        width: 200,
        height: 100,
        label: "Novo Bloco",
        fillColor: "#18191e",
        strokeColor: PASTEL_COLORS[selectedColor].border,
        textColor: "#ffffff",
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newShape];
      emitBoardUpdate(updated);
      setSelectedId(newShape.id);
      setActiveTool("select");
    } else if (activeTool === "diamond") {
      const newDiamond: ShapeElement = {
        id: `diamond-${Date.now()}`,
        type: "diamond",
        x: Math.round(x - 80),
        y: Math.round(y - 75),
        width: 160,
        height: 150,
        label: "Decisão?",
        fillColor: "#18191e",
        strokeColor: PASTEL_COLORS[selectedColor].border,
        textColor: "#ffffff",
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newDiamond];
      emitBoardUpdate(updated);
      setSelectedId(newDiamond.id);
      setActiveTool("select");
    } else if (activeTool === "circle") {
      const newCircle: ShapeElement = {
        id: `circle-${Date.now()}`,
        type: "circle",
        x: Math.round(x - 70),
        y: Math.round(y - 70),
        width: 140,
        height: 140,
        label: "Início / Fim",
        fillColor: "#18191e",
        strokeColor: PASTEL_COLORS[selectedColor].border,
        textColor: "#ffffff",
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newCircle];
      emitBoardUpdate(updated);
      setSelectedId(newCircle.id);
      setActiveTool("select");
    } else if (activeTool === "text") {
      const newText: TextElement = {
        id: `text-${Date.now()}`,
        type: "text",
        x: Math.round(x),
        y: Math.round(y),
        text: "Novo Texto",
        fontSize: 16,
        color: "#ffffff",
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newText];
      emitBoardUpdate(updated);
      setSelectedId(newText.id);
      setEditingId(newText.id);
      setActiveTool("select");
    }
  };

  // ----------------------------------------------------
  // MOUSE DOWN / PAN / DRAW
  // ----------------------------------------------------
  const handleMouseDown = (e: React.MouseEvent) => {
    // If middle click or spacebar is held or tool is pan:
    if (e.button === 1 || isSpacePressed || activeTool === "pan") {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (activeTool === "pen") {
      const pt = screenToCanvas(e.clientX, e.clientY);
      setCurrentPath([pt]);
      return;
    }

    // Clicked background in select mode -> deselect
    if (e.target === containerRef.current || (e.target as HTMLElement).tagName === "svg") {
      setSelectedId(null);
      setEditingId(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      const newPan = {
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      };
      setPan(newPan);
      return;
    }

    if (activeTool === "pen" && currentPath) {
      const pt = screenToCanvas(e.clientX, e.clientY);
      setCurrentPath((prev) => (prev ? [...prev, pt] : [pt]));
      return;
    }

    if (connectorStart) {
      const pt = screenToCanvas(e.clientX, e.clientY);
      setTempConnectorEnd(pt);
      return;
    }

    if (isDraggingElement && selectedId) {
      const { x, y } = screenToCanvas(e.clientX, e.clientY);
      const newX = Math.round(x - dragOffset.x);
      const newY = Math.round(y - dragOffset.y);

      // Move element
      const updated = elements.map((el) => {
        if (el.id === selectedId && "x" in el) {
          return { ...el, x: newX, y: newY };
        }
        return el;
      });

      // Update connected connectors if this element moved
      const reconnected = updated.map((el) => {
        if (el.type === "connector") {
          let startX = el.startX;
          let startY = el.startY;
          let endX = el.endX;
          let endY = el.endY;

          if (el.fromId === selectedId) {
            const movedEl = updated.find((it) => it.id === selectedId) as any;
            if (movedEl && "x" in movedEl) {
              startX = movedEl.x + (movedEl.width ? movedEl.width / 2 : 0);
              startY = movedEl.y + (movedEl.height ? movedEl.height / 2 : 0);
            }
          }
          if (el.toId === selectedId) {
            const movedEl = updated.find((it) => it.id === selectedId) as any;
            if (movedEl && "x" in movedEl) {
              endX = movedEl.x + (movedEl.width ? movedEl.width / 2 : 0);
              endY = movedEl.y + (movedEl.height ? movedEl.height / 2 : 0);
            }
          }
          return { ...el, startX, startY, endX, endY };
        }
        return el;
      });

      emitBoardUpdate(reconnected);
    }
  };

  const handleMouseUp = () => {
    if (isPanning) {
      setIsPanning(false);
      emitBoardUpdate(elements, pan, zoom);
    }

    if (activeTool === "pen" && currentPath && currentPath.length > 1) {
      const newPathEl: PathElement = {
        id: `path-${Date.now()}`,
        type: "path",
        points: currentPath,
        color: PASTEL_COLORS[selectedColor].accent,
        strokeWidth: 3,
        zIndex: elements.length + 1,
      };
      const updated = [...elements, newPathEl];
      emitBoardUpdate(updated);
      setCurrentPath(null);
      setSelectedId(newPathEl.id);
    } else {
      setCurrentPath(null);
    }

    if (isDraggingElement) {
      setIsDraggingElement(false);
    }
  };

  // ----------------------------------------------------
  // ELEMENT INTERACTION (Select / Start Drag)
  // ----------------------------------------------------
  const handleElementMouseDown = (e: React.MouseEvent, element: CanvasElement) => {
    e.stopPropagation();

    if (isSpacePressed || activeTool === "pan") {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (activeTool === "connector") {
      const pt = screenToCanvas(e.clientX, e.clientY);
      if (!connectorStart) {
        setConnectorStart({
          elementId: element.id,
          x: "x" in element ? element.x + (("width" in element ? element.width : 0) / 2) : pt.x,
          y: "y" in element ? element.y + (("height" in element ? element.height : 0) / 2) : pt.y,
        });
        setTempConnectorEnd(pt);
      } else {
        // Complete connector
        const endCenter = {
          x: "x" in element ? element.x + (("width" in element ? element.width : 0) / 2) : pt.x,
          y: "y" in element ? element.y + (("height" in element ? element.height : 0) / 2) : pt.y,
        };

        const newConn: ConnectorElement = {
          id: `conn-${Date.now()}`,
          type: "connector",
          fromId: connectorStart.elementId,
          toId: element.id,
          startX: connectorStart.x,
          startY: connectorStart.y,
          endX: endCenter.x,
          endY: endCenter.y,
          color: PASTEL_COLORS[selectedColor].accent,
          style: "bezier",
        };

        const updated = [...elements, newConn];
        emitBoardUpdate(updated);
        setConnectorStart(null);
        setTempConnectorEnd(null);
        setActiveTool("select");
        setSelectedId(newConn.id);
      }
      return;
    }

    if (activeTool === "select") {
      setSelectedId(element.id);
      if ("x" in element) {
        const { x, y } = screenToCanvas(e.clientX, e.clientY);
        setDragOffset({ x: x - element.x, y: y - element.y });
        setIsDraggingElement(true);
      }
    }
  };

  // ----------------------------------------------------
  // ACTIONS: DUPLICATE, DELETE, CHANGE COLOR
  // ----------------------------------------------------
  const handleDuplicateSelected = () => {
    if (!selectedId) return;
    const item = elements.find((el) => el.id === selectedId);
    if (!item) return;

    const duplicated = {
      ...item,
      id: `${item.type}-${Date.now()}`,
      ...( "x" in item ? { x: item.x + 30, y: item.y + 30 } : {} ),
    };
    const updated = [...elements, duplicated];
    emitBoardUpdate(updated);
    setSelectedId(duplicated.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    const updated = elements.filter((el) => el.id !== selectedId);
    emitBoardUpdate(updated);
    setSelectedId(null);
    setEditingId(null);
  };

  const handleChangeSelectedColor = (color: PastelColor) => {
    if (!selectedId) return;
    const updated = elements.map((el) => {
      if (el.id === selectedId) {
        if (el.type === "sticky") {
          return { ...el, color };
        } else if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
          return { ...el, strokeColor: PASTEL_COLORS[color].border };
        } else if (el.type === "connector" || el.type === "path") {
          return { ...el, color: PASTEL_COLORS[color].accent };
        }
      }
      return el;
    });
    emitBoardUpdate(updated);
    setSelectedColor(color);
    setColorMenuOpen(false);
  };

  const handleUpdateText = (id: string, text: string) => {
    const updated = elements.map((el) => {
      if (el.id === id) {
        if (el.type === "sticky") return { ...el, text };
        if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
          return { ...el, label: text };
        }
        if (el.type === "text") return { ...el, text };
      }
      return el;
    });
    emitBoardUpdate(updated);
  };

  // ----------------------------------------------------
  // EXPORT SVG & PNG HANDLER
  // ----------------------------------------------------
  useEffect(() => {
    if (!exportTrigger || !svgRef.current) return;

    if (exportTrigger.type === "svg") {
      const svgData = new XMLSerializer().serializeToString(svgRef.current);
      const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
      const svgUrl = URL.createObjectURL(svgBlob);
      const downloadLink = document.createElement("a");
      downloadLink.href = svgUrl;
      downloadLink.download = `${board.title.replace(/\s+/g, "_")}.svg`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(svgUrl);
    } else if (exportTrigger.type === "png") {
      const svgElement = svgRef.current;
      const svgData = new XMLSerializer().serializeToString(svgElement);
      const img = new Image();
      const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);

      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = svgElement.clientWidth * 2;
        canvas.height = svgElement.clientHeight * 2;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#0e0e11";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL("image/png");
          const downloadLink = document.createElement("a");
          downloadLink.href = pngUrl;
          downloadLink.download = `${board.title.replace(/\s+/g, "_")}.png`;
          document.body.appendChild(downloadLink);
          downloadLink.click();
          document.body.removeChild(downloadLink);
        }
        URL.revokeObjectURL(url);
      };
      img.src = url;
    }
  }, [exportTrigger, board.title]);

  // Selected item reference
  const selectedElement = useMemo(
    () => elements.find((el) => el.id === selectedId),
    [elements, selectedId]
  );

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onWheel={handleWheel}
      onClick={handleCanvasClick}
      className={`w-full h-[calc(100vh-160px)] rounded-[32px] overflow-hidden border border-white/10 shadow-2xl relative select-none bg-[#0e0e11] ${
        activeTool === "pan" || isSpacePressed
          ? isPanning
            ? "cursor-grabbing"
            : "cursor-grab"
          : activeTool === "pen"
          ? "cursor-crosshair"
          : activeTool === "connector"
          ? "cursor-cell"
          : "cursor-default"
      }`}
      style={{
        backgroundImage: `radial-gradient(rgba(255, 255, 255, 0.12) 1px, transparent 1px)`,
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* ---------------------------------------------------- */}
      {/* SVG CANVAS LAYER (TRANSFORMED BY PAN & ZOOM)        */}
      {/* ---------------------------------------------------- */}
      <svg
        ref={svgRef}
        className="w-full h-full absolute inset-0 pointer-events-none"
        style={{
          overflow: "visible",
        }}
      >
        <defs>
          {/* Arrowhead markers */}
          <marker
            id="arrowhead-mint"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="#86efac" />
          </marker>
          <marker
            id="arrowhead-ice"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="#7dd3fc" />
          </marker>
          <marker
            id="arrowhead-lavender"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="#c4b5fd" />
          </marker>
          <marker
            id="arrowhead-amber"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="#ffe9a8" />
          </marker>
          <marker
            id="arrowhead-coral"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="#fca5a5" />
          </marker>
          <marker
            id="arrowhead-default"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="4"
            orient="auto"
          >
            <polygon points="0 1, 7 4, 0 7" fill="rgba(255, 255, 255, 0.7)" />
          </marker>
        </defs>

        <g
          transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
          className="pointer-events-auto"
        >
          {/* 1. RENDER CONNECTORS (ARROWS) */}
          {elements
            .filter((el): el is ConnectorElement => el.type === "connector")
            .map((conn) => {
              const isSelected = selectedId === conn.id;
              const color = conn.color || "rgba(255, 255, 255, 0.6)";

              // Smooth Bézier curve calculation
              const dx = conn.endX - conn.startX;
              const dy = conn.endY - conn.startY;
              const cx1 = conn.startX + dx * 0.5;
              const cy1 = conn.startY;
              const cx2 = conn.startX + dx * 0.5;
              const cy2 = conn.endY;

              const pathData = `M ${conn.startX} ${conn.startY} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${conn.endX} ${conn.endY}`;

              // Determine arrow marker
              let markerId = "url(#arrowhead-default)";
              if (color.includes("86efac") || color.includes("16a34a")) markerId = "url(#arrowhead-mint)";
              else if (color.includes("7dd3fc") || color.includes("0284c7")) markerId = "url(#arrowhead-ice)";
              else if (color.includes("c4b5fd") || color.includes("7c5cfc")) markerId = "url(#arrowhead-lavender)";
              else if (color.includes("ffe9a8") || color.includes("d97706")) markerId = "url(#arrowhead-amber)";
              else if (color.includes("fca5a5") || color.includes("e11d48")) markerId = "url(#arrowhead-coral)";

              return (
                <g
                  key={conn.id}
                  onClick={(e) => handleElementMouseDown(e, conn)}
                  className="cursor-pointer group"
                >
                  {/* Thick transparent hit-area */}
                  <path
                    d={pathData}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="16"
                  />
                  {/* Visible curved line */}
                  <path
                    d={pathData}
                    fill="none"
                    stroke={color}
                    strokeWidth={isSelected ? 3.5 : 2}
                    strokeDasharray={conn.style === "straight" ? "none" : undefined}
                    markerEnd={markerId}
                    className="transition-all"
                  />
                  {/* Connector label */}
                  {conn.label && (
                    <g transform={`translate(${(conn.startX + conn.endX) / 2}, ${(conn.startY + conn.endY) / 2})`}>
                      <rect
                        x="-30"
                        y="-12"
                        width="60"
                        height="24"
                        rx="12"
                        fill="#18191e"
                        stroke="rgba(255,255,255,0.15)"
                        strokeWidth="1"
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="#ffffff"
                        fontSize="11"
                        fontWeight="600"
                        fontFamily="sans-serif"
                      >
                        {conn.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Active temporary connector while dragging */}
          {connectorStart && tempConnectorEnd && (
            <path
              d={`M ${connectorStart.x} ${connectorStart.y} L ${tempConnectorEnd.x} ${tempConnectorEnd.y}`}
              fill="none"
              stroke="#7dd3fc"
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
          )}

          {/* 2. RENDER FREEHAND PATHS */}
          {elements
            .filter((el): el is PathElement => el.type === "path")
            .map((p) => {
              if (p.points.length < 2) return null;
              const d = p.points.reduce(
                (acc, pt, idx) => (idx === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`),
                ""
              );
              const isSelected = selectedId === p.id;

              return (
                <path
                  key={p.id}
                  d={d}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={p.strokeWidth + (isSelected ? 2 : 0)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  onClick={(e) => handleElementMouseDown(e, p)}
                  className="cursor-pointer"
                />
              );
            })}

          {/* Active drawing path */}
          {currentPath && currentPath.length > 1 && (
            <path
              d={currentPath.reduce(
                (acc, pt, idx) => (idx === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`),
                ""
              )}
              fill="none"
              stroke={PASTEL_COLORS[selectedColor].accent}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </g>
      </svg>

      {/* ---------------------------------------------------- */}
      {/* HTML / SHAPES LAYER (FOR CRISP TEXT & INTERACTION)  */}
      {/* ---------------------------------------------------- */}
      <div
        className="w-full h-full absolute inset-0 pointer-events-none"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: "0 0",
        }}
      >
        {/* SHAPES & STICKIES */}
        {elements.map((el) => {
          if (el.type === "connector" || el.type === "path") return null;

          const isSelected = selectedId === el.id;
          const isEditing = editingId === el.id;

          // 1. STICKY NOTE
          if (el.type === "sticky") {
            const colorDef = PASTEL_COLORS[el.color || "amber"];

            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementMouseDown(e, el)}
                onDoubleClick={() => setEditingId(el.id)}
                style={{
                  position: "absolute",
                  left: `${el.x}px`,
                  top: `${el.y}px`,
                  width: `${el.width}px`,
                  minHeight: `${el.height}px`,
                  backgroundColor: colorDef.bg,
                  color: colorDef.text,
                  transform: `rotate(${el.rotation || 0}deg)`,
                  zIndex: isSelected ? 50 : el.zIndex || 1,
                }}
                className={`pointer-events-auto rounded-[20px] p-4 shadow-xl border transition-shadow cursor-grab active:cursor-grabbing flex flex-col justify-between ${
                  isSelected
                    ? "ring-2 ring-white border-white/60 shadow-2xl"
                    : "border-black/10 hover:shadow-2xl"
                }`}
              >
                {/* Top Tape Accent */}
                <div className="w-8 h-2 rounded-full bg-black/10 mx-auto mb-2 opacity-50" />

                {isEditing ? (
                  <textarea
                    autoFocus
                    value={el.text}
                    onChange={(e) => handleUpdateText(el.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    className="w-full h-full bg-transparent resize-none outline-none font-semibold text-xs leading-relaxed"
                  />
                ) : (
                  <p className="font-semibold text-xs leading-relaxed whitespace-pre-wrap select-none">
                    {el.text}
                  </p>
                )}

                <div className="text-[10px] opacity-40 font-bold uppercase tracking-wider text-right mt-2">
                  Post-it
                </div>
              </div>
            );
          }

          // 2. SHAPE: RECTANGLE, DIAMOND, CIRCLE
          if (el.type === "rectangle" || el.type === "diamond" || el.type === "circle") {
            const isDiamond = el.type === "diamond";
            const isCircle = el.type === "circle";

            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementMouseDown(e, el)}
                onDoubleClick={() => setEditingId(el.id)}
                style={{
                  position: "absolute",
                  left: `${el.x}px`,
                  top: `${el.y}px`,
                  width: `${el.width}px`,
                  height: `${el.height}px`,
                  zIndex: isSelected ? 50 : el.zIndex || 1,
                }}
                className={`pointer-events-auto flex items-center justify-center cursor-grab active:cursor-grabbing ${
                  isSelected ? "ring-2 ring-white/60 rounded-[24px]" : ""
                }`}
              >
                {/* SVG Backdrop for geometry */}
                <svg
                  className="absolute inset-0 w-full h-full overflow-visible"
                  style={{ pointerEvents: "none" }}
                >
                  {el.type === "rectangle" && (
                    <rect
                      x="2"
                      y="2"
                      width={el.width - 4}
                      height={el.height - 4}
                      rx="20"
                      fill={el.fillColor || "#18191e"}
                      stroke={el.strokeColor || "rgba(255,255,255,0.2)"}
                      strokeWidth={isSelected ? "2.5" : "1.8"}
                      className="shadow-xl"
                    />
                  )}
                  {isCircle && (
                    <ellipse
                      cx={el.width / 2}
                      cy={el.height / 2}
                      rx={el.width / 2 - 4}
                      ry={el.height / 2 - 4}
                      fill={el.fillColor || "#18191e"}
                      stroke={el.strokeColor || "rgba(255,255,255,0.2)"}
                      strokeWidth={isSelected ? "2.5" : "1.8"}
                      className="shadow-xl"
                    />
                  )}
                  {isDiamond && (
                    <polygon
                      points={`${el.width / 2},4 ${el.width - 4},${el.height / 2} ${el.width / 2},${
                        el.height - 4
                      } 4,${el.height / 2}`}
                      fill={el.fillColor || "#18191e"}
                      stroke={el.strokeColor || "rgba(255,255,255,0.2)"}
                      strokeWidth={isSelected ? "2.5" : "1.8"}
                      className="shadow-xl"
                    />
                  )}
                </svg>

                {/* Text Content */}
                <div className="relative z-10 px-4 text-center max-w-[85%]">
                  {isEditing ? (
                    <textarea
                      autoFocus
                      value={el.label}
                      onChange={(e) => handleUpdateText(el.id, e.target.value)}
                      onBlur={() => setEditingId(null)}
                      className="w-full bg-transparent resize-none outline-none font-bold text-xs text-white text-center leading-snug"
                    />
                  ) : (
                    <p className="font-bold text-xs text-white leading-snug whitespace-pre-wrap select-none">
                      {el.label}
                    </p>
                  )}
                </div>
              </div>
            );
          }

          // 3. TEXT ELEMENT
          if (el.type === "text") {
            return (
              <div
                key={el.id}
                onMouseDown={(e) => handleElementMouseDown(e, el)}
                onDoubleClick={() => setEditingId(el.id)}
                style={{
                  position: "absolute",
                  left: `${el.x}px`,
                  top: `${el.y}px`,
                  zIndex: isSelected ? 50 : el.zIndex || 1,
                }}
                className={`pointer-events-auto px-3 py-1.5 rounded-full cursor-grab active:cursor-grabbing ${
                  isSelected ? "bg-white/10 ring-1 ring-white/30" : ""
                }`}
              >
                {isEditing ? (
                  <input
                    autoFocus
                    value={el.text}
                    onChange={(e) => handleUpdateText(el.id, e.target.value)}
                    onBlur={() => setEditingId(null)}
                    className="bg-transparent border-none outline-none text-white font-bold text-sm"
                  />
                ) : (
                  <span className="text-white font-bold text-sm select-none tracking-tight">
                    {el.text}
                  </span>
                )}
              </div>
            );
          }

          return null;
        })}
      </div>

      {/* ---------------------------------------------------- */}
      {/* FLOATING SELECTED ELEMENT CONTEXT BAR                */}
      {/* ---------------------------------------------------- */}
      {selectedElement && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 z-40 bg-[#18191e]/95 backdrop-blur-md border border-white/15 rounded-full px-4 py-2 shadow-2xl flex items-center gap-2 animate-scale-in">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#a1a1aa] pr-1">
            {selectedElement.type}
          </span>

          <div className="h-4 w-px bg-white/10" />

          {/* Color Switcher */}
          <div className="flex items-center gap-1.5">
            {(Object.keys(PASTEL_COLORS) as PastelColor[]).map((cKey) => {
              const def = PASTEL_COLORS[cKey];
              return (
                <button
                  key={cKey}
                  type="button"
                  onClick={() => handleChangeSelectedColor(cKey)}
                  title={def.name}
                  style={{ backgroundColor: def.bg }}
                  className="w-5 h-5 rounded-full border border-black/20 hover:scale-125 transition-transform cursor-pointer"
                />
              );
            })}
          </div>

          <div className="h-4 w-px bg-white/10 ml-1" />

          {/* Duplicate Button */}
          <button
            type="button"
            onClick={handleDuplicateSelected}
            title="Duplicar (Ctrl+D)"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          {/* Delete Button */}
          <button
            type="button"
            onClick={handleDeleteSelected}
            title="Excluir (Del)"
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-red-500/20 hover:text-red-400 text-[#a1a1aa] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* FLOATING PILL TOOLBAR (MAIN CONTROLS)                */}
      {/* ---------------------------------------------------- */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#18191e]/95 backdrop-blur-md border border-white/15 rounded-full p-2 shadow-2xl flex items-center gap-1.5 select-none">
        {/* Pointer / Select */}
        <button
          type="button"
          onClick={() => setActiveTool("select")}
          title="Selecionar e mover (V)"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "select"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <MousePointer className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Hand / Pan */}
        <button
          type="button"
          onClick={() => setActiveTool("pan")}
          title="Mão para arrastar canvas (H / Espaço)"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "pan"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <Hand className="w-4 h-4" strokeWidth={2.2} />
        </button>

        <div className="h-5 w-px bg-white/10 mx-0.5" />

        {/* Sticky Note Tool with color dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setActiveTool("sticky");
              setColorMenuOpen(!colorMenuOpen);
            }}
            title="Nota Adesiva / Post-it Pastel"
            style={{
              backgroundColor: activeTool === "sticky" ? PASTEL_COLORS[selectedColor].bg : undefined,
              color: activeTool === "sticky" ? PASTEL_COLORS[selectedColor].text : undefined,
            }}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
              activeTool === "sticky"
                ? "shadow-sm font-bold"
                : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
            }`}
          >
            <StickyNote className="w-4 h-4" strokeWidth={2.2} />
          </button>

          {/* Sticky Color Popover */}
          {colorMenuOpen && (
            <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-[#18191e] border border-white/15 rounded-full p-2 shadow-2xl flex items-center gap-2 animate-scale-in">
              {(Object.keys(PASTEL_COLORS) as PastelColor[]).map((cKey) => {
                const def = PASTEL_COLORS[cKey];
                const isCurrent = selectedColor === cKey;
                return (
                  <button
                    key={cKey}
                    type="button"
                    onClick={() => {
                      setSelectedColor(cKey);
                      setColorMenuOpen(false);
                      setActiveTool("sticky");
                    }}
                    title={def.name}
                    style={{ backgroundColor: def.bg }}
                    className="w-6 h-6 rounded-full border border-black/20 flex items-center justify-center hover:scale-125 transition-transform cursor-pointer"
                  >
                    {isCurrent && <Check className="w-3.5 h-3.5 text-black/70" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Rectangle Shape */}
        <button
          type="button"
          onClick={() => setActiveTool("rectangle")}
          title="Bloco Retangular"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "rectangle"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <Square className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Decision Diamond Shape */}
        <button
          type="button"
          onClick={() => setActiveTool("diamond")}
          title="Losango de Decisão"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "diamond"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <Diamond className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Circle Shape */}
        <button
          type="button"
          onClick={() => setActiveTool("circle")}
          title="Círculo / Início-Fim"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "circle"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <CircleIcon className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Smart Curved Connector */}
        <button
          type="button"
          onClick={() => {
            setActiveTool("connector");
            setConnectorStart(null);
          }}
          title="Conector Curvo Inteligente"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "connector"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <ArrowUpRight className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Freehand Pen */}
        <button
          type="button"
          onClick={() => setActiveTool("pen")}
          title="Caneta Livre / Desenho"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "pen"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <PenTool className="w-4 h-4" strokeWidth={2.2} />
        </button>

        {/* Text */}
        <button
          type="button"
          onClick={() => setActiveTool("text")}
          title="Caixa de Texto"
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            activeTool === "text"
              ? "bg-white text-[#131316] shadow-sm font-bold"
              : "text-[#a1a1aa] hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <Type className="w-4 h-4" strokeWidth={2.2} />
        </button>
      </div>

      {/* ---------------------------------------------------- */}
      {/* FLOATING ZOOM & VIEW CONTROLS (BOTTOM RIGHT)         */}
      {/* ---------------------------------------------------- */}
      <div className="absolute bottom-6 right-6 z-40 bg-[#18191e]/90 backdrop-blur-md border border-white/10 rounded-full px-3 py-1.5 shadow-2xl flex items-center gap-2 select-none">
        <button
          type="button"
          onClick={() => {
            const newZ = Math.max(zoom * 0.85, 0.25);
            setZoom(newZ);
            emitBoardUpdate(elements, pan, newZ);
          }}
          title="Zoom Out (-)"
          className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <span className="text-xs font-bold text-white px-1">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={() => {
            const newZ = Math.min(zoom * 1.15, 2.5);
            setZoom(newZ);
            emitBoardUpdate(elements, pan, newZ);
          }}
          title="Zoom In (+)"
          className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>

        <div className="h-4 w-px bg-white/10" />

        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 50, y: 50 });
            emitBoardUpdate(elements, { x: 50, y: 50 }, 1);
          }}
          title="Resetar visualização (100%)"
          className="w-7 h-7 rounded-full bg-white/[0.06] hover:bg-white/10 text-[#a1a1aa] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
