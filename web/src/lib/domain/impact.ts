/**
 * v14: standard impact units. A mission stores "@kg" instead of free text, so the same thing is added up the same
 * way across missions and shown in each reader's language. Older free-text labels still show as written.
 */
export const IMPACT_UNITS = ["kg", "trees", "m2", "bags", "books", "animals"] as const;
export type ImpactUnit = (typeof IMPACT_UNITS)[number];
export const impactToken = (u: ImpactUnit) => `@${u}`;
export const isImpactToken = (label: string) => label.startsWith("@") && (IMPACT_UNITS as readonly string[]).includes(label.slice(1));
export const impactText = (label: string, t: (k: string) => string) => (isImpactToken(label) ? t(`imp.${label.slice(1)}`) : label);
