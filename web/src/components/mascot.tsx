/**
 * v10: the WORFIX mascot in 2D — the same character as the 3D avatar (white round head, green cap with the WORFIX globe,
 * dark green hoodie, lime cuffs and hem, backpack, cargo trousers, white sneakers), drawn as one SVG with a few poses
 * for the home page, empty screens and errors. No images to download; it follows the theme only through its frame.
 */
import type { CSSProperties } from "react";

export type MascotPose = "thumbs" | "wave" | "cheer" | "plant" | "think" | "sleep" | "map";

const INK = "#0b3d1c", DK = "#11592a", MID = "#1f8a35", LIME = "#72c82f", LIGHT = "#3aa944", WHITE = "#ffffff", SLEEVE = "#f3f7f2", PANTS = "#1c6430", CUFF = "#3c9e46";

/** A limb: a dark outline under a white (or coloured) stroke, so it reads like the line art of the reference. */
function Limb({ d, color = SLEEVE, w = 17 }: { d: string; color?: string; w?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={INK} strokeWidth={w + 5} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}
const Hand = ({ x, y, r = 10 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill={WHITE} stroke={INK} strokeWidth={2.5} />;
const Cuff = ({ x, y, a = 0 }: { x: number; y: number; a?: number }) => <rect x={x - 10} y={y - 4} width={20} height={8} rx={4} fill={LIME} stroke={INK} strokeWidth={2} transform={`rotate(${a} ${x} ${y})`} />;
/** The WORFIX globe (lime bands, ink cuts), at (x, y), scale s — the same four bands as public/worfix-logo.svg. */
const GLOBE = [
  "M-125 -33.47C-21.08 -19.74 -40.69 -128.66 125 -64.84L125 -140L-125 -140Z",
  "M-125 -17.03C-2.68 -5.11 -32.4 -107.16 125 -59.66L125 -28C17.76 -112.78 -19.94 77.96 -125 8.99Z",
  "M-125 21.35C-19.18 107 19.32 -90.11 125 -15.43L125 24.23C17.37 -35.06 39.58 105.13 -125 81.48Z",
  "M-125 77.95C62.14 138.6 21.73 -29.02 125 45.72L125 140L-125 140Z",
];
const Logo = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => {
  const id = `wfx-globe-${x}-${y}`;
  return (
    <g transform={`translate(${x} ${y}) scale(${s * 0.1})`}>
      <defs><clipPath id={id}><circle r={100} /></clipPath></defs>
      <circle r={100} fill={INK} stroke={INK} strokeWidth={22} />
      <g clipPath={`url(#${id})`}>{GLOBE.map((d) => <path key={d} d={d} fill={LIME} />)}</g>
    </g>
  );
};

export function Mascot({ pose = "thumbs", size = 160, className, style, title }: { pose?: MascotPose; size?: number; className?: string; style?: CSSProperties; title?: string }) {
  const eyesClosed = pose === "sleep";
  const mouth = pose === "think" ? "o" : pose === "sleep" ? "rest" : pose === "plant" || pose === "map" ? "smile" : "open";
  return (
    <svg viewBox="0 0 200 260" width={size} height={(size * 260) / 200} className={className} style={style} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <ellipse cx={100} cy={250} rx={58} ry={7} fill={INK} opacity={0.14} />

      {/* backpack behind */}
      <rect x={46} y={120} width={108} height={80} rx={26} fill={LIGHT} stroke={INK} strokeWidth={3} />
      {pose !== "cheer" && <path d="M44 178 l-8 10 m8 -10 l2 14" stroke="#b8c2bc" strokeWidth={2} />}
      {pose !== "cheer" && <path d="M30 192 C 28 182, 36 176, 42 178 C 44 186, 38 194, 30 192 Z" fill={LIME} stroke={INK} strokeWidth={2} />}

      {/* legs, cargo pockets, cuffs, sneakers */}
      <rect x={72} y={188} width={26} height={40} rx={8} fill={PANTS} stroke={INK} strokeWidth={3} />
      <rect x={102} y={188} width={26} height={40} rx={8} fill={PANTS} stroke={INK} strokeWidth={3} />
      <rect x={65} y={198} width={10} height={16} rx={3} fill={MID} stroke={INK} strokeWidth={2} />
      <rect x={125} y={198} width={10} height={16} rx={3} fill={MID} stroke={INK} strokeWidth={2} />
      <rect x={70} y={220} width={30} height={9} rx={4} fill={CUFF} stroke={INK} strokeWidth={2.5} />
      <rect x={100} y={220} width={30} height={9} rx={4} fill={CUFF} stroke={INK} strokeWidth={2.5} />
      {[[60, 84], [104, 128]].map(([a, b], i) => (
        <g key={i}>
          <path d={`M${a} 238 q0 -10 12 -10 h${b - a - 14} q10 0 12 8 v6 q0 4 -4 4 h-${b - a + 2} q-6 0 -6 -6z`} fill="#135a29" stroke={INK} strokeWidth={2.5} />
          <path d={`M${a + (i ? 18 : 0)} 240 h${b - a - 2}`} stroke={WHITE} strokeWidth={6} strokeLinecap="round" />
          <circle cx={i ? b - 6 : a + 8} cy={234} r={5} fill={WHITE} stroke={INK} strokeWidth={1.5} />
        </g>
      ))}

      {/* hoodie with the W, hem and straps */}
      <path d="M66 128 Q66 118 80 116 H120 Q134 118 134 128 L138 192 Q138 198 132 198 H68 Q62 198 62 192 Z" fill={DK} stroke={INK} strokeWidth={3} />
      <rect x={60} y={184} width={80} height={14} rx={7} fill={LIME} stroke={INK} strokeWidth={2.5} />
      <path d="M82 116 Q100 132 118 116" fill={LIME} stroke={INK} strokeWidth={2.5} />
      <path d="M94 124 v14 M106 124 v14" stroke={WHITE} strokeWidth={2.4} strokeLinecap="round" />
      <rect x={72} y={118} width={9} height={66} rx={4} fill={LIME} stroke={INK} strokeWidth={2} />
      <rect x={119} y={118} width={9} height={66} rx={4} fill={LIME} stroke={INK} strokeWidth={2} />
      <Logo x={99} y={158} s={1.05} />

      {/* arms by pose */}
      {pose === "thumbs" && <>
        <Limb d="M68 130 Q46 150 52 168 Q58 176 70 174" />
        <Cuff x={64} y={174} a={-10} /><Hand x={74} y={176} />
        <Limb d="M132 130 Q156 146 158 128 Q160 116 158 110" />
        <Cuff x={158} y={114} a={90} /><Hand x={158} y={102} r={11} />
        <rect x={154} y={80} width={10} height={20} rx={5} fill={WHITE} stroke={INK} strokeWidth={2.5} />
      </>}
      {pose === "wave" && <>
        <Limb d="M68 130 Q56 154 60 176" /><Cuff x={60} y={174} a={84} /><Hand x={60} y={184} />
        <Limb d="M132 130 Q156 120 164 96" /><Cuff x={163} y={100} a={70} />
        <circle cx={166} cy={86} r={11} fill={WHITE} stroke={INK} strokeWidth={2.5} />
        <path d="M178 70 q6 6 4 14 M184 62 q9 9 6 22" fill="none" stroke={LIME} strokeWidth={3} strokeLinecap="round" />
      </>}
      {pose === "cheer" && <>
        <Limb d="M68 130 Q48 110 40 86" /><Cuff x={42} y={92} a={65} /><Hand x={38} y={80} r={11} />
        <Limb d="M132 130 Q152 110 160 86" /><Cuff x={158} y={92} a={-65} /><Hand x={162} y={80} r={11} />
        <path d="M30 56 l-6 -8 M40 50 l0 -10 M170 56 l6 -8 M160 50 l0 -10" stroke={LIME} strokeWidth={3.5} strokeLinecap="round" />
      </>}
      {pose === "plant" && <>
        <Limb d="M68 130 Q60 152 84 158" /><Limb d="M132 130 Q140 152 116 158" />
        <path d="M84 150 h32 l-4 24 h-24z" fill="#8a5a2b" stroke={INK} strokeWidth={2.5} />
        <ellipse cx={100} cy={150} rx={16} ry={4} fill="#5b3a1a" stroke={INK} strokeWidth={2} />
        <path d="M100 150 v-16" stroke={MID} strokeWidth={3} strokeLinecap="round" />
        <path d="M100 138 C 90 136, 86 128, 88 122 C 96 122, 101 130, 100 138 Z" fill={LIME} stroke={INK} strokeWidth={2} />
        <path d="M100 134 C 110 132, 116 122, 114 116 C 104 116, 99 126, 100 134 Z" fill={LIGHT} stroke={INK} strokeWidth={2} />
        <Hand x={84} y={160} r={9} /><Hand x={116} y={160} r={9} />
      </>}
      {pose === "think" && <>
        <Limb d="M68 130 Q56 154 60 176" /><Cuff x={60} y={174} a={84} /><Hand x={60} y={184} />
        <Limb d="M132 130 Q150 140 136 118 Q130 110 124 108" /><Hand x={122} y={106} r={10} />
        <text x={160} y={52} fontSize={34} fontWeight={900} fill={LIME} stroke={INK} strokeWidth={1.5} fontFamily="Nunito, system-ui, sans-serif">?</text>
      </>}
      {pose === "sleep" && <>
        <Limb d="M68 130 Q56 154 62 176" /><Hand x={62} y={182} />
        <Limb d="M132 130 Q144 154 138 176" /><Hand x={138} y={182} />
        <text x={150} y={46} fontSize={20} fontWeight={900} fill={LIME} fontFamily="Nunito, system-ui, sans-serif">z</text>
        <text x={162} y={30} fontSize={26} fontWeight={900} fill={LIME} fontFamily="Nunito, system-ui, sans-serif">Z</text>
      </>}
      {pose === "map" && <>
        <Limb d="M68 130 Q58 150 70 156" /><Limb d="M132 130 Q142 150 130 156" />
        <path d="M66 140 L86 134 L106 142 L134 134 L134 170 L106 178 L86 170 L66 176 Z" fill="#fef9e7" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <path d="M86 134 V170 M106 142 V178" stroke="#d6cfb2" strokeWidth={2} />
        <path d="M74 162 q14 -16 26 -4 t26 -10" fill="none" stroke={MID} strokeWidth={2.5} strokeDasharray="4 3" />
        <circle cx={120} cy={150} r={4} fill="#ef4444" stroke={INK} strokeWidth={1.5} />
        <Hand x={68} y={158} r={9} /><Hand x={132} y={158} r={9} />
      </>}

      {/* head */}
      <ellipse cx={100} cy={74} rx={50} ry={46} fill={WHITE} stroke={INK} strokeWidth={3.2} />
      {eyesClosed ? (
        <>
          <path d="M74 78 q8 6 16 0" fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
          <path d="M110 78 q8 6 16 0" fill="none" stroke={INK} strokeWidth={3.5} strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx={82} cy={77} rx={7.5} ry={10.5} fill="#0a1710" />
          <ellipse cx={118} cy={77} rx={7.5} ry={10.5} fill="#0a1710" />
          <circle cx={85} cy={72} r={3.2} fill={WHITE} /><circle cx={121} cy={72} r={3.2} fill={WHITE} />
          <circle cx={80} cy={82} r={1.4} fill={WHITE} /><circle cx={116} cy={82} r={1.4} fill={WHITE} />
        </>
      )}
      <ellipse cx={66} cy={94} rx={8} ry={5} fill="#9ad84f" opacity={0.85} />
      <ellipse cx={134} cy={94} rx={8} ry={5} fill="#9ad84f" opacity={0.85} />
      {mouth === "open" && <>
        <path d="M86 94 Q100 100 114 94 Q112 112 100 112 Q88 112 86 94 Z" fill="#0d3b1d" stroke={INK} strokeWidth={2} />
        <path d="M92 107 Q100 102 108 107 Q104 112 100 112 Q96 112 92 107 Z" fill="#9ad84f" />
      </>}
      {mouth === "smile" && <path d="M88 98 Q100 108 112 98" fill="none" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />}
      {mouth === "o" && <ellipse cx={100} cy={102} rx={5} ry={6} fill="#0d3b1d" />}
      {mouth === "rest" && <path d="M93 102 Q100 106 107 102" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />}

      {/* cap: crown, a lighter side panel, seam, brim and the logo */}
      <path d="M50 66 Q50 22 100 20 Q150 22 152 64 Q126 54 100 54 Q72 54 50 66 Z" fill={DK} stroke={INK} strokeWidth={3} />
      <path d="M118 22 Q148 30 152 64 Q140 58 128 56 Q126 36 118 22 Z" fill={LIGHT} stroke={INK} strokeWidth={2} />
      <path d="M100 20 V54" stroke={INK} strokeWidth={1.6} opacity={0.6} />
      <circle cx={100} cy={20} r={3.5} fill={DK} stroke={INK} strokeWidth={2} />
      <path d="M96 56 Q140 48 168 66 Q160 76 140 74 Q118 64 96 62 Z" fill={MID} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <Logo x={88} y={40} s={1.05} />
    </svg>
  );
}
