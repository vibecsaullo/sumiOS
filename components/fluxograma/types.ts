export type PastelColor = "amber" | "mint" | "ice" | "lavender" | "coral";

export interface ColorDefinition {
  id: PastelColor;
  name: string;
  bg: string;
  text: string;
  border: string;
  accent: string;
}

export const PASTEL_COLORS: Record<PastelColor, ColorDefinition> = {
  amber: {
    id: "amber",
    name: "Amarelo Manteiga",
    bg: "#ffe9a8",
    text: "#78350f",
    border: "#fde047",
    accent: "#d97706",
  },
  mint: {
    id: "mint",
    name: "Verde Menta",
    bg: "#d8f3e5",
    text: "#14532d",
    border: "#86efac",
    accent: "#16a34a",
  },
  ice: {
    id: "ice",
    name: "Azul Gelo",
    bg: "#cff0f8",
    text: "#0c4a6e",
    border: "#7dd3fc",
    accent: "#0284c7",
  },
  lavender: {
    id: "lavender",
    name: "Lavanda",
    bg: "#ece8fd",
    text: "#4c1d95",
    border: "#c4b5fd",
    accent: "#7c5cfc",
  },
  coral: {
    id: "coral",
    name: "Coral Salmão",
    bg: "#ffdcd5",
    text: "#7f1d1d",
    border: "#fca5a5",
    accent: "#e11d48",
  },
};

export type ToolType =
  | "select"
  | "pan"
  | "sticky"
  | "rectangle"
  | "diamond"
  | "circle"
  | "connector"
  | "pen"
  | "text"
  | "eraser";

export interface BaseElement {
  id: string;
  x: number;
  y: number;
  rotation?: number;
  zIndex?: number;
}

export interface StickyNoteElement extends BaseElement {
  type: "sticky";
  width: number;
  height: number;
  text: string;
  color: PastelColor;
}

export interface ShapeElement extends BaseElement {
  type: "rectangle" | "diamond" | "circle";
  width: number;
  height: number;
  label: string;
  fillColor?: string;
  strokeColor?: string;
  textColor?: string;
}

export interface ConnectorElement {
  id: string;
  type: "connector";
  fromId?: string;
  toId?: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  label?: string;
  color?: string;
  style?: "bezier" | "straight" | "step";
  zIndex?: number;
}

export interface PathElement {
  id: string;
  type: "path";
  points: { x: number; y: number }[];
  color: string;
  strokeWidth: number;
  zIndex?: number;
}

export interface TextElement extends BaseElement {
  type: "text";
  text: string;
  fontSize: number;
  color: string;
}

export interface ImageElement extends BaseElement {
  type: "image";
  width: number;
  height: number;
  src: string;
  caption?: string;
  aspectRatio?: number;
}

export type CanvasElement =
  | StickyNoteElement
  | ShapeElement
  | ConnectorElement
  | PathElement
  | TextElement
  | ImageElement;

export interface Whiteboard {
  id: string;
  title: string;
  description?: string;
  updatedAt: string;
  pan: { x: number; y: number };
  zoom: number;
  elements: CanvasElement[];
}
