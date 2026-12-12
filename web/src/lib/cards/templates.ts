/** Starting points for the editor: the 102 channel cards as editable documents, plus a few designed layouts. */
import cards from "../server/channel-cards.json";
import { boxOf } from "./render";
import { blankBg, blankDoc, newIcon, newLogo, newShape, newText, type CardDoc } from "./types";

const POOLS = (cards as { pools: Record<string, { icon: string; title: string }[]> }).pools;
export const POOL_LABEL: Record<string, string> = {
  environment: "Tabiat", community: "Mahalla", animals: "Hayvonlar", education: "Ta’lim", water: "Suv", recycling: "Qayta ishlash",
  reminder: "Eslatma", result: "Natija", weekly: "Haftalik", poll: "So‘rovnoma", tip: "Maslahat", spotlight: "Ko‘ngilli", season: "Fasl",
};
export const POOL_KEYS = Object.keys(POOLS);
export const poolSize = (pool: string) => POOLS[pool]?.length ?? 0;
/** The ready-made picture of a channel card (used as its thumbnail). */
export const cardPicture = (pool: string, i: number) => `/channel/${pool}-${i + 1}.jpg`;

const GRADS: [string, string][] = [["#086B2E", "#4DAA27"], ["#0b6b34", "#5fb42b"], ["#07612e", "#3fa23a"], ["#0a6a3f", "#6bb83a"], ["#0d6a2b", "#52a82e"], ["#075a2c", "#2f9a45"], ["#0a6b4b", "#3aa96a"], ["#06552a", "#46a233"]];
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** The same design scripts/channel-cards.mjs draws, as editable layers. */
export function fromChannelCard(pool: string, i: number): CardDoc {
  const spec = POOLS[pool]?.[i];
  if (!spec) return blankDoc();
  const h = hash(`${pool}-${i}`);
  const [from, to] = GRADS[h % GRADS.length];
  const layout = h % 3;
  const doc = blankDoc();
  doc.bg = { ...blankBg(), color: from, grad: { angle: 100 + (h % 8) * 15, from, to } };
  const blob = (x: number, y: number, o: number) => newShape("ellipse", { x, y, w: 620, h: 620, fill: "#ffffff", opacity: o, name: "Bezak" });
  doc.layers.push(h % 2 ? blob(1280 - 620 + 140, -160, 0.08) : blob(-160, -140, 0.08), h % 2 ? blob(-200, 720 - 640 + 260, 0.06) : blob(1280 - 640 + 220, 720 - 640 + 240, 0.06));
  doc.layers.push(newLogo({ x: layout === 1 ? 1280 - 96 - 84 : 96, y: 90 }));
  doc.layers.push(newText("WORFIX", { x: layout === 1 ? 1280 - 96 - 84 - 22 - 190 : 96 + 84 + 22, y: 111, w: 190, size: 44, weight: 800, spacing: 2, align: layout === 1 ? "right" : "left", name: "Nom" }));
  if (layout === 2) doc.layers.push(newIcon(spec.icon, { x: 1280 - 80 - 560, y: 120, w: 560, h: 560, strokeWidth: 0.8, opacity: 0.16 }));
  else doc.layers.push(newIcon(spec.icon, { x: layout === 0 ? 1280 - 130 - 400 : 110, y: 190, w: 400, h: 400 }));
  const size = spec.title.length > 22 ? 78 : spec.title.length > 14 ? 88 : 96;
  const w = layout === 1 ? 640 : 760;
  const x = layout === 1 ? 1280 - 96 - w : 96;
  const title = newText(spec.title, { x, y: 0, w, size, weight: 800, lineHeight: 1.08, align: layout === 1 ? "right" : "left", name: "Sarlavha" });
  title.y = 610 - boxOf(title).h;
  doc.layers.push(newText("WORFIX · ko‘ngillilik", { x, y: title.y - 50, w, size: 30, weight: 500, opacity: 0.85, spacing: 1, align: layout === 1 ? "right" : "left", name: "Kichik matn" }), title);
  return doc;
}

export interface Template { key: string; label: string; build: () => CardDoc }
export const DESIGNS: Template[] = [
  { key: "blank", label: "Bo‘sh", build: () => blankDoc() },
  {
    key: "announce", label: "E’lon", build: () => {
      const d = blankDoc();
      d.layers.push(
        newShape("ellipse", { x: 820, y: -200, w: 700, h: 700, fill: "#ffffff", opacity: 0.08 }),
        newLogo({ x: 96, y: 80 }),
        newText("Yangi missiya", { x: 96, y: 230, w: 880, size: 110, weight: 900, name: "Sarlavha" }),
        newText("Shanba kuni soat 09:00 da. Birga tozalaymiz, birga o‘zgartiramiz.", { x: 96, y: 380, w: 820, size: 40, weight: 500, opacity: 0.92, lineHeight: 1.3, name: "Matn" }),
        newText("Joyingizni band qiling", { x: 96, y: 560, w: 520, size: 36, weight: 800, color: "#086B2E", align: "center", box: { color: "#ffffff", padX: 40, padY: 22, radius: 60 }, name: "Tugma" }),
        newIcon("leaf", { x: 900, y: 270, w: 280, h: 280, strokeWidth: 1.2 }),
      );
      return d;
    },
  },
  {
    key: "number", label: "Katta raqam", build: () => {
      const d = blankDoc();
      d.bg = { ...blankBg(), kind: "radial", color: "#086B2E", grad: { angle: 0, from: "#4DAA27", to: "#064d21" } };
      d.layers.push(
        newText("1 248", { x: 90, y: 150, w: 1100, size: 300, weight: 900, align: "center", spacing: -4, name: "Raqam" }),
        newText("ko‘ngilli shu oyda missiyalarga qatnashdi", { x: 140, y: 500, w: 1000, size: 48, weight: 600, align: "center", name: "Izoh" }),
        newLogo({ x: 598, y: 40, w: 84, h: 84 }),
      );
      return d;
    },
  },
  {
    key: "quote", label: "Iqtibos", build: () => {
      const d = blankDoc();
      d.bg = { ...blankBg(), kind: "solid", color: "#f4f8f1" };
      d.layers.push(
        newIcon("quote", { x: 96, y: 80, w: 160, h: 160, color: "#4DAA27", strokeWidth: 1.6 }),
        newText("Kichik yaxshilik ham katta o‘zgarishning boshlanishi.", { x: 96, y: 270, w: 1088, size: 80, weight: 800, color: "#0e1915", lineHeight: 1.2, name: "Iqtibos" }),
        newText("— WORFIX ko‘ngillilari", { x: 96, y: 580, w: 700, size: 36, weight: 600, color: "#086B2E", name: "Muallif" }),
        newShape("rect", { x: 96, y: 540, w: 140, h: 10, fill: "#4DAA27", radius: 5 }),
      );
      return d;
    },
  },
  {
    key: "thanks", label: "Rahmat", build: () => {
      const d = blankDoc();
      d.layers.push(
        newShape("ellipse", { x: -160, y: -140, w: 620, h: 620, fill: "#ffffff", opacity: 0.08 }),
        newText("🎉", { x: 440, y: 60, w: 400, size: 200, weight: 400, align: "center", name: "Emoji" }),
        newText("Rahmat, ko‘ngillilar!", { x: 90, y: 320, w: 1100, size: 120, weight: 900, align: "center", name: "Sarlavha" }),
        newText("Siz bilan shahar toza va mehribon", { x: 140, y: 500, w: 1000, size: 46, weight: 500, align: "center", opacity: 0.92, name: "Matn" }),
      );
      return d;
    },
  },
  {
    key: "list", label: "Ro‘yxat", build: () => {
      const d = blankDoc();
      d.layers.push(
        newText("Olib keling", { x: 96, y: 70, w: 700, size: 84, weight: 900, name: "Sarlavha" }),
        ...["Qulay poyabzal va kiyim", "Suv va yengil ovqat", "Yaxshi kayfiyat"].flatMap((t, i) => [
          newShape("ellipse", { x: 96, y: 250 + i * 130, w: 70, h: 70, fill: "#ffffff", name: "Nuqta" }),
          newIcon("check", { x: 106, y: 260 + i * 130, w: 50, h: 50, color: "#086B2E", strokeWidth: 3, name: "Belgi" }),
          newText(t, { x: 200, y: 262 + i * 130, w: 900, size: 52, weight: 700, name: `Band ${i + 1}` }),
        ]),
      );
      return d;
    },
  },
];
