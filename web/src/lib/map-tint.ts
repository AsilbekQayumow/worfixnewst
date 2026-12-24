import type { Map as MlMap } from "maplibre-gl";

/** Recolours the basemap to the platform's palette (pale ground, white houses, green parks, teal water), so flags and areas are the brightest thing on it. */
export function tintBase(m: MlMap) {
  const set = (id: string, prop: string, color: string) => { try { m.setPaintProperty(id, prop as "fill-color", color); } catch { /* a layer this style does not have */ } };
  const dark = document.documentElement.dataset.theme === "dark";
  for (const l of m.getStyle().layers) {
    const id = l.id;
    if (dark) {
      if (l.type === "background") set(id, "background-color", "#121d18");
      else if (l.type === "fill" && id.includes("water")) set(id, "fill-color", "#1c454c");
      else if (l.type === "line" && id.includes("waterway")) set(id, "line-color", "#1f4f57");
      else if (l.type === "fill" && id.includes("building")) set(id, "fill-color", "#26372f");
      else if (l.type === "fill") set(id, "fill-color", "#172920");
      else if (l.type === "line" && /highway|road|street/.test(id)) set(id, "line-color", id.includes("casing") ? "#1a2822" : "#33463c");
      continue;
    }
    if (l.type === "background") set(id, "background-color", "#e6ebe7");
    else if (id === "building-3d") set(id, "fill-extrusion-color", "#fbfcfa");
    else if (id === "building") { set(id, "fill-color", "#f7f9f6"); set(id, "fill-outline-color", "#d3dad5"); }
    else if (l.type === "fill" && id === "water") set(id, "fill-color", "#8fc3cb");
    else if (l.type === "line" && id.startsWith("waterway")) set(id, "line-color", "#7fb9c2");
    else if (l.type === "fill" && /^(park|landcover_(wood|grass)|landuse_(pitch|track|cemetery))$/.test(id)) set(id, "fill-color", id === "landcover_wood" ? "#b9cfbf" : "#cbdccf");
    else if (l.type === "fill" && /^landuse_/.test(id)) set(id, "fill-color", "#e1e7e2");
    else if (l.type === "line" && /^(road|bridge|tunnel)_/.test(id) && !id.includes("rail")) set(id, "line-color", id.includes("casing") ? "#cdd5cf" : "#ffffff");
    else if (l.type === "symbol" && /^(poi|highway-name|label|airport)/.test(id)) { set(id, "text-color", id.startsWith("label") ? "#13231c" : "#5a6962"); set(id, "text-halo-color", "#f7f9f6"); }
  }
}
