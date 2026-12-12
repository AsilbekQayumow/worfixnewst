/**
 * v14: the vector map style names POI icons (atm, office, water_park…) its sprite sheet lacks. MapLibre then logs a
 * warning for every one and leaves a gap. An empty 1×1 image answers each request once, so the console stays clean.
 */
type IconMap = { on: (ev: "styleimagemissing", cb: (e: { id: string }) => void) => unknown; hasImage: (id: string) => boolean; addImage: (id: string, img: { width: number; height: number; data: Uint8Array }) => void };
const EMPTY = { width: 1, height: 1, data: new Uint8Array(4) };
export function quietMissingIcons(m: IconMap) {
  m.on("styleimagemissing", (e) => { try { if (!m.hasImage(e.id)) m.addImage(e.id, EMPTY); } catch { /* style is reloading */ } });
}
