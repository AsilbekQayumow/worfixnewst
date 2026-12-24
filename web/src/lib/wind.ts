/** How hard the wind blows on every flag (0 = calm). The mouse stirs it; it dies down by itself. */
export const wind = { gust: 0 };
export function blow(force: number) { wind.gust = Math.min(1.6, wind.gust + force); }
