/** The card editor's document: a background plus layers, drawn on one canvas and exported as a JPEG. */

export type FontKey = "sans" | "rounded" | "serif" | "display" | "mono" | "hand";
export const FONTS: Record<FontKey, { label: string; css: string }> = {
  sans: { label: "WORFIX", css: `"Nunito Variable", Nunito, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif` },
  rounded: { label: "Yumaloq", css: `"Trebuchet MS", "Avenir Next Rounded", "Varela Round", system-ui, sans-serif` },
  serif: { label: "Serif", css: `Georgia, "Times New Roman", Times, serif` },
  display: { label: "Qalin", css: `"Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif` },
  mono: { label: "Mono", css: `"JetBrains Mono Variable", ui-monospace, Menlo, Consolas, monospace` },
  hand: { label: "Qo‘lyozma", css: `"Marker Felt", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive` },
};

export interface Shadow { color: string; blur: number; dx: number; dy: number }
export interface Grad { angle: number; from: string; to: string }
export interface Stroke { color: string; width: number }

interface Common {
  id: string;
  name?: string;
  x: number; y: number; w: number; h: number;
  /** degrees, clockwise */
  rot: number;
  opacity: number;
  hidden?: boolean;
  locked?: boolean;
  shadow?: Shadow | null;
}
export interface TextLayer extends Common {
  type: "text";
  text: string; font: FontKey; size: number; weight: number; italic: boolean; underline: boolean; upper: boolean;
  align: "left" | "center" | "right"; lineHeight: number; spacing: number; color: string;
  stroke: Stroke | null;
  box: { color: string; padX: number; padY: number; radius: number } | null;
}
export type ShapeKind = "rect" | "ellipse" | "triangle" | "star" | "heart" | "line";
export interface ShapeLayer extends Common { type: "shape"; shape: ShapeKind; fill: string | Grad | null; stroke: Stroke | null; radius: number }
export interface IconLayer extends Common { type: "icon"; icon: string; color: string; strokeWidth: number }
export interface ImageLayer extends Common { type: "image"; src: string; fit: "cover" | "contain"; radius: number; border: Stroke | null }
export interface LogoLayer extends Common { type: "logo"; radius: number }
export type Layer = TextLayer | ShapeLayer | IconLayer | ImageLayer | LogoLayer;

export interface Bg {
  kind: "solid" | "linear" | "radial";
  color: string;
  grad: Grad;
  image: string | null;
  overlay: { color: string; opacity: number };
}
export interface CardDoc { v: 1; w: number; h: number; bg: Bg; layers: Layer[] }

export const SIZES = [
  { key: "wide", label: "Keng 16:9", w: 1280, h: 720 },
  { key: "square", label: "Kvadrat 1:1", w: 1080, h: 1080 },
  { key: "portrait", label: "Portret 4:5", w: 1080, h: 1350 },
  { key: "story", label: "Hikoya 9:16", w: 1080, h: 1920 },
] as const;

/** WORFIX brand colours, for quick picking. */
export const BRAND = ["#086B2E", "#4DAA27", "#0b6b34", "#5fb42b", "#ffffff", "#f4f8f1", "#0e1915", "#1f2937", "#facc15", "#f59e0b", "#ef4444", "#38bdf8", "#a3e635", "#14b8a6"];

export const uid = () => Math.random().toString(36).slice(2, 10);
export const LOGO_SRC = "/icons/icon-512.png";

export const blankBg = (): Bg => ({ kind: "linear", color: "#086B2E", grad: { angle: 135, from: "#086B2E", to: "#4DAA27" }, image: null, overlay: { color: "#000000", opacity: 0 } });
export const blankDoc = (w = 1280, h = 720): CardDoc => ({ v: 1, w, h, bg: blankBg(), layers: [] });

const base = (o: Partial<Layer> & { x: number; y: number; w: number; h: number }) => ({ id: uid(), rot: 0, opacity: 1, shadow: null, ...o });

export const newText = (text: string, o: Partial<TextLayer> = {}): TextLayer => ({
  ...base({ x: 96, y: 260, w: 700, h: 120 }), type: "text", text, font: "sans", size: 72, weight: 800, italic: false, underline: false, upper: false,
  align: "left", lineHeight: 1.12, spacing: 0, color: "#ffffff", stroke: null, box: null, ...o,
});
export const newShape = (shape: ShapeKind, o: Partial<ShapeLayer> = {}): ShapeLayer => ({
  ...base({ x: 200, y: 200, w: 300, h: shape === "line" ? 12 : 300 }), type: "shape", shape, fill: "#ffffff", stroke: null, radius: shape === "rect" ? 24 : 0, ...o,
}) as ShapeLayer;
export const newIcon = (icon: string, o: Partial<IconLayer> = {}): IconLayer => ({
  ...base({ x: 440, y: 160, w: 400, h: 400 }), type: "icon", icon, color: "#ffffff", strokeWidth: 1.1, ...o,
});
export const newImage = (src: string, w: number, h: number, o: Partial<ImageLayer> = {}): ImageLayer => ({
  ...base({ x: 120, y: 80, w, h }), type: "image", src, fit: "cover", radius: 0, border: null, ...o,
});
export const newLogo = (o: Partial<LogoLayer> = {}): LogoLayer => ({ ...base({ x: 96, y: 90, w: 84, h: 84 }), type: "logo", radius: 22, ...o });

export const layerLabel = (l: Layer) =>
  l.name || (l.type === "text" ? (l.text.replace(/\s+/g, " ").trim().slice(0, 24) || "Matn") : l.type === "icon" ? `Ikonka · ${l.icon}` : l.type === "shape" ? `Shakl · ${l.shape}` : l.type === "image" ? "Rasm" : "Logo");
