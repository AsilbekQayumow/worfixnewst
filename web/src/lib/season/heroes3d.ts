/**
 * v8: the 3D people you walk the map as — built from simple shapes (no model files to download), matte, in the colours of the
 * scale model on the landing, with a walk cycle. Units are metres, feet at the origin, facing +Z, about 1.8 m tall.
 */
import * as THREE from "three";
import type { HeroId } from "./winter";

export interface Hero {
  root: THREE.Group;
  /** t = seconds; moving = walking (legs swing) or standing (breathing) */
  update: (t: number, moving: boolean) => void;
  dispose: () => void;
}

const INK = "#17231f", GREEN = "#0b8446", LEAF = "#9be8b0", IVORY = "#ffffff", BRICK = "#ee4a34", BLUE = "#1f86ff", BRASS = "#ffc61a", WOOD = "#6e4a33";

class Kit {
  geos: THREE.BufferGeometry[] = [];
  mats = new Map<string, THREE.Material>();
  tex: THREE.Texture[] = [];
  mat(color: string | THREE.Texture, basic = false) {
    const key = typeof color === "string" ? `${color}${basic}` : color.uuid;
    let m = this.mats.get(key);
    if (!m) {
      m = typeof color === "string"
        ? (basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }))
        : new THREE.MeshLambertMaterial({ map: color });
      this.mats.set(key, m);
    }
    return m;
  }
  g<T extends THREE.BufferGeometry>(geo: T) { this.geos.push(geo); return geo; }
  add(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: string | THREE.Texture, x = 0, y = 0, z = 0, opts: { s?: [number, number, number]; r?: [number, number, number]; basic?: boolean } = {}) {
    const m = new THREE.Mesh(this.g(geo), this.mat(color, opts.basic));
    m.position.set(x, y, z);
    if (opts.s) m.scale.set(...opts.s);
    if (opts.r) m.rotation.set(...opts.r);
    parent.add(m);
    return m;
  }
  stripes(colors: string[], vertical = true) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const n = colors.length * 2;
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[i % colors.length];
      if (vertical) g.fillRect((i * 64) / n, 0, 64 / n + 1, 64); else g.fillRect(0, (i * 64) / n, 64, 64 / n + 1);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(vertical ? 3 : 1, vertical ? 1 : 3);
    t.colorSpace = THREE.SRGBColorSpace;
    this.tex.push(t);
    return t;
  }
  dispose() { this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); this.tex.forEach((t) => t.dispose()); }
}

const sphere = (r: number) => new THREE.SphereGeometry(r, 32, 22);
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 10, 24);
const cyl = (top: number, bottom: number, h: number, seg = 36) => new THREE.CylinderGeometry(top, bottom, h, seg);
const cone = (r: number, h: number) => new THREE.ConeGeometry(r, h, 36);
const torus = (r: number, tube: number) => new THREE.TorusGeometry(r, tube, 14, 40);

interface Look {
  skin: string; coat: string | THREE.Texture; trim?: string; pants: string | THREE.Texture; boots: string; gloves?: string; sleeve?: string | THREE.Texture;
  long?: boolean; belt?: string; buckle?: string; beard?: boolean; hair?: string; braid?: string; ears?: boolean;
  hat?: "santa" | "kokoshnik" | "elf" | "doppi" | "cap"; hatColor?: string; vest?: string; backpack?: string; collar?: string;
}

/** A model-maker's face: two small eyes and nothing else. */
function face(k: Kit, head: THREE.Object3D, skin: string) {
  k.add(head, sphere(0.19), skin);
  for (const x of [-0.062, 0.062]) k.add(head, sphere(0.019), INK, x, 0.02, 0.177, { s: [1, 1.25, 0.5], basic: true });
}

function person(k: Kit, l: Look): Hero {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  // legs (pivot at the hip)
  const legs = [-0.1, 0.1].map((x) => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.86, 0);
    k.add(leg, capsule(0.075, 0.6), l.pants, 0, -0.38, 0);
    k.add(leg, sphere(0.1), l.boots, 0, -0.8, 0.04, { s: [0.9, 0.6, 1.35] });
    body.add(leg);
    return leg;
  });
  // the coat
  if (l.long) {
    k.add(body, cyl(0.2, 0.36, 1.05), l.coat, 0, 0.92, 0);
    if (l.trim) k.add(body, torus(0.36, 0.035), l.trim, 0, 0.41, 0, { r: [Math.PI / 2, 0, 0] });
    if (l.trim) k.add(body, new THREE.BoxGeometry(0.07, 0.95, 0.02), l.trim, 0, 0.92, 0.27, { r: [-0.13, 0, 0] });
  } else {
    k.add(body, cyl(0.2, 0.25, 0.58), l.coat, 0, 1.14, 0);
    if (l.trim) k.add(body, torus(0.25, 0.035), l.trim, 0, 0.86, 0, { r: [Math.PI / 2, 0, 0] });
    if (l.vest) k.add(body, cyl(0.215, 0.262, 0.46), l.vest, 0, 1.12, 0);
  }
  if (l.belt) {
    k.add(body, cyl(l.long ? 0.235 : 0.245, l.long ? 0.24 : 0.25, 0.07), l.belt, 0, 0.94, 0);
    if (l.buckle) k.add(body, new THREE.BoxGeometry(0.09, 0.07, 0.03), l.buckle, 0, 0.94, l.long ? 0.24 : 0.25);
  }
  if (l.collar) k.add(body, cone(0.26, 0.14), l.collar, 0, 1.4, 0);
  if (l.backpack) {
    k.add(body, new THREE.BoxGeometry(0.34, 0.4, 0.16), l.backpack, 0, 1.14, -0.26);
    k.add(body, new THREE.BoxGeometry(0.26, 0.14, 0.06), l.backpack, 0, 1.04, -0.36);
  }
  // arms (pivot at the shoulder)
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.27, 1.36, 0);
    arm.rotation.z = side * 0.14;
    k.add(arm, capsule(0.062, 0.4), l.sleeve ?? l.coat, 0, -0.23, 0);
    if (l.trim && !l.vest) k.add(arm, torus(0.066, 0.024), l.trim, 0, -0.45, 0, { r: [Math.PI / 2, 0, 0] });
    k.add(arm, sphere(0.07), l.gloves ?? l.skin, 0, -0.52, 0);
    body.add(arm);
    return arm;
  });
  // head
  const head = new THREE.Group();
  head.position.set(0, 1.64, 0);
  body.add(head);
  k.add(body, cyl(0.07, 0.08, 0.1), l.skin, 0, 1.47, 0);
  face(k, head, l.skin);
  // hair: a cap over the top and the back, leaving the face open
  if (l.hair) k.add(head, new THREE.SphereGeometry(0.205, 20, 12, 0, Math.PI * 2, 0, 1.35), l.hair, 0, 0.01, -0.02, { r: [-0.5, 0, 0] });
  if (l.braid) for (let i = 0; i < 6; i++) k.add(head, sphere(0.055 - i * 0.004), l.braid, 0, -0.12 - i * 0.09, -0.19 - i * 0.012);
  if (l.ears) {
    k.add(head, cone(0.045, 0.16), l.skin, -0.2, 0.02, 0, { r: [0, 0, Math.PI / 2 + 0.5] });
    k.add(head, cone(0.045, 0.16), l.skin, 0.2, 0.02, 0, { r: [0, 0, -Math.PI / 2 - 0.5] });
  } else {
    k.add(head, sphere(0.04), l.skin, -0.19, 0, 0, { s: [0.6, 1, 0.8] });
    k.add(head, sphere(0.04), l.skin, 0.19, 0, 0, { s: [0.6, 1, 0.8] });
  }
  if (l.beard) {
    k.add(head, sphere(0.18), IVORY, 0, -0.12, 0.07, { s: [1, 1.2, 0.75] });
    k.add(head, sphere(0.05), IVORY, -0.05, -0.04, 0.18, { s: [1.4, 0.7, 0.7] });
    k.add(head, sphere(0.05), IVORY, 0.05, -0.04, 0.18, { s: [1.4, 0.7, 0.7] });
  }
  // hats
  const hc = l.hatColor ?? BRICK;
  if (l.hat === "santa") {
    k.add(head, torus(0.18, 0.05), IVORY, 0, 0.12, 0, { r: [Math.PI / 2 + 0.15, 0, 0] });
    const tip = new THREE.Group();
    tip.position.set(0, 0.15, -0.02);
    tip.rotation.x = -0.55;
    k.add(tip, cone(0.18, 0.42), hc, 0, 0.2, 0);
    k.add(tip, sphere(0.065), IVORY, 0, 0.42, 0);
    head.add(tip);
  } else if (l.hat === "elf") {
    k.add(head, torus(0.18, 0.04), BRICK, 0, 0.12, 0, { r: [Math.PI / 2 + 0.1, 0, 0] });
    const tip = new THREE.Group();
    tip.position.set(0, 0.15, -0.02);
    tip.rotation.x = -0.75;
    k.add(tip, cone(0.17, 0.55), hc, 0, 0.26, 0);
    k.add(tip, sphere(0.05), BRASS, 0, 0.55, 0);
    head.add(tip);
  } else if (l.hat === "kokoshnik") {
    const half = new THREE.CircleGeometry(0.3, 28, 0, Math.PI);
    k.add(head, half, hc, 0, 0.1, 0.02, { r: [-0.15, 0, 0] });
    k.add(head, new THREE.TorusGeometry(0.3, 0.025, 8, 28, Math.PI), IVORY, 0, 0.1, 0.03, { r: [-0.15, 0, 0] });
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) k.add(head, new THREE.BoxGeometry(0.02, 0.16, 0.012), IVORY, 0, 0.26, 0.045, { r: [-0.15, 0, a] });
    k.add(head, new THREE.SphereGeometry(0.21, 20, 12, 0, Math.PI * 2, 0, 1.3), hc, 0, 0.02, -0.02, { r: [-0.45, 0, 0] });
  } else if (l.hat === "doppi") {
    const d = k.add(head, new THREE.CylinderGeometry(0.17, 0.195, 0.13, 4), k.stripes(["#151515", "#151515", "#f2f2f2"], false), 0, 0.17, 0);
    d.rotation.y = Math.PI / 4;
  } else if (l.hat === "cap") {
    k.add(head, new THREE.SphereGeometry(0.205, 20, 12, 0, Math.PI * 2, 0, 1.25), hc, 0, 0.03, 0, { r: [-0.15, 0, 0] });
    k.add(head, cyl(0.15, 0.15, 0.02), hc, 0, 0.08, 0.17, { s: [1, 1, 0.8] });
  }
  return {
    root,
    update(t, moving) {
      const w = moving ? Math.sin(t * 9) : 0;
      legs[0].rotation.x = w * 0.6;
      legs[1].rotation.x = -w * 0.6;
      arms[0].rotation.x = -w * 0.55 + (moving ? 0 : Math.sin(t * 1.6) * 0.05);
      arms[1].rotation.x = w * 0.55 - (moving ? 0 : Math.sin(t * 1.6) * 0.05);
      body.position.y = moving ? Math.abs(Math.sin(t * 9)) * 0.05 : Math.sin(t * 2) * 0.008;
      head.rotation.z = moving ? Math.sin(t * 4.5) * 0.04 : Math.sin(t * 0.8) * 0.06;
    },
    dispose: () => k.dispose(),
  };
}

function snowman(k: Kit): Hero {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  k.add(body, sphere(0.42), IVORY, 0, 0.38, 0);
  k.add(body, sphere(0.31), IVORY, 0, 0.98, 0);
  const head = new THREE.Group();
  head.position.set(0, 1.45, 0);
  body.add(head);
  k.add(head, sphere(0.22), IVORY);
  k.add(head, sphere(0.03), INK, -0.075, 0.04, 0.19, { basic: true });
  k.add(head, sphere(0.03), INK, 0.075, 0.04, 0.19, { basic: true });
  k.add(head, cone(0.04, 0.22), "#d4703a", 0, -0.01, 0.29, { r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 5; i++) { const a = -0.5 + i * 0.25; k.add(head, sphere(0.016), INK, Math.sin(a) * 0.13, -0.1 - Math.cos(a * 2) * 0.012, 0.185, { basic: true }); }
  k.add(head, cyl(0.3, 0.3, 0.03), INK, 0, 0.17, 0);
  k.add(head, cyl(0.17, 0.18, 0.32), INK, 0, 0.34, 0);
  k.add(head, cyl(0.182, 0.185, 0.07), BRICK, 0, 0.22, 0);
  k.add(body, torus(0.24, 0.07), BRICK, 0, 1.24, 0, { r: [Math.PI / 2, 0, 0] });
  k.add(body, new THREE.BoxGeometry(0.12, 0.34, 0.05), BRICK, 0.12, 1.08, 0.24, { r: [0.2, 0, 0.15] });
  for (const y of [0.88, 1.0, 1.12]) k.add(body, sphere(0.035), INK, 0, y, 0.3 - (y - 1) * 0.1, { basic: true });
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.28, 1.05, 0);
    arm.rotation.z = side * -0.9;
    k.add(arm, cyl(0.018, 0.024, 0.55, 6), WOOD, 0, 0.27, 0);
    k.add(arm, cyl(0.012, 0.014, 0.15, 6), WOOD, side * 0.05, 0.45, 0, { r: [0, 0, side * -0.7] });
    body.add(arm);
    return arm;
  });
  return {
    root,
    update(t, moving) {
      const hop = moving ? Math.abs(Math.sin(t * 7)) : 0;
      body.position.y = hop * 0.12;
      body.rotation.z = moving ? Math.sin(t * 7) * 0.08 : Math.sin(t * 1.2) * 0.03;
      arms[0].rotation.z = 0.9 + (moving ? Math.sin(t * 7) * 0.3 : Math.sin(t * 2) * 0.1);
      arms[1].rotation.z = -0.9 - (moving ? Math.sin(t * 7) * 0.3 : Math.sin(t * 2) * 0.1);
      head.rotation.y = Math.sin(t * 0.9) * 0.15;
    },
    dispose: () => k.dispose(),
  };
}

const W_PATH = "M1041.9,519.3 L1040.6,518.5 L1038,518.1 L1008.5,518 L997.5,517.1 L971,518 L957.8,517.9 L949.2,517.1 L937.2,518 L925.5,517 L903.5,517 L883.8,518.5 L878.8,520.3 L873.6,523.5 L869,527.7 L865.8,532.5 L852.6,562 L793.7,705.6 L794,708.5 L796.4,709.6 L805.5,710.7 L847.8,710.7 L861,709 L865.7,707.2 L869.9,704.6 L874.8,699.6 L878.8,692.5 L918.5,595.8 L920.9,592 L923.4,590.3 L927.3,589.8 L991.8,589.6 L998.5,588.1 L1005.7,584.6 L1013.4,578.5 L1019.9,569.5 L1037.7,533.8 L1042,522.6Z M1118.2,352.3 L1117,349.8 L1112.5,349 L951.2,349.1 L932.8,350.3 L915.8,353.2 L901.8,357.7 L889.8,363.1 L879.5,369.4 L866.6,379.9 L855.7,391.8 L848.1,403 L840.6,416.8 L826,448 L817.9,466.8 L795.2,522.7 L793.7,525.7 L792.4,526.7 L790.7,525.9 L788.6,522.5 L749.5,438.5 L745.5,430.8 L741.5,424.8 L733.3,416.5 L725.5,412.4 L720.8,411.3 L715.5,411.1 L710.8,411.7 L706,413.1 L699.8,416.3 L695.2,419.8 L690,425.8 L685.1,433 L675,451 L658.5,483 L625.5,550.4 L624,552.6 L622.5,553.5 L621.4,553 L620,551.3 L613.6,538.5 L546.4,393.2 L539.8,381 L532.1,371.3 L525.2,366 L518.5,362.3 L510.2,359.3 L500.8,357.6 L423,358 L419.5,358.8 L418.4,361 L419.8,366 L432.6,395.8 L459.2,455 L554.5,661.8 L563.1,678.8 L576.5,697.6 L581.1,701.9 L586.8,705.6 L592.8,708.1 L599,709.5 L622.2,709.7 L630.2,708.7 L639,704.9 L646.2,699.4 L651.9,692 L657.8,681.8 L690.8,610.8 L708.1,575.3 L711.1,570.4 L712.2,570.1 L713.4,570.7 L716.6,576 L761,673.7 L764.3,679.8 L765.5,680.9 L766.6,680.8 L768.1,678.8 L802.2,592.8 L818,554.8 L829.5,529.5 L838.1,512.2 L846.5,497 L857.3,480.5 L868.1,466.4 L883.4,449.8 L900.3,435.8 L916.2,424.9 L932.2,416.1 L948.2,409.4 L964.5,403.6 L987.5,398.2 L1001.2,396 L1023.4,394.4 L1024.2,395.1 L1022.5,396 L1009,399 L996,402.8 L973.8,410.9 L956.5,419.3 L941.8,428.1 L933,434.2 L925,440.9 L912.1,453.5 L902.3,466.8 L897.7,475 L896.9,478.5 L897.9,479.8 L900.3,480.3 L909,479.8 L970.5,479.7 L982.2,478.8 L1007.8,478.7 L1028.8,475.4 L1042.8,471.1 L1057.2,463.9 L1067,457.3 L1079.4,444.5 L1084.9,437 L1093.4,421.5 L1100.4,405 L1116.2,360.8Z", F_PATH = "M1117.4,351 L1115,349.5 L1109.5,349 L951.5,349.1 L932.2,350.4 L916.2,353.1 L902.2,357.5 L890,363 L878.5,370.2 L865.6,380.9 L855.2,392.6 L847,405 L839.8,418.5 L818.4,465.5 L812.4,480.7 L811,489.1 L809.5,493.5 L804.8,500.2 L802.1,505.8 L797.4,517.7 L797.1,522 L798.8,523.1 L801.4,522.8 L807.9,518.5 L811.1,517.3 L813.9,517.4 L816,518.7 L817.9,521.8 L819.1,526.1 L817.3,531.8 L817.3,543.8 L818.7,546.2 L820.9,546 L824.3,540.7 L828,530.7 L842.2,504.4 L850.3,491 L866.7,468.1 L884.1,449.3 L904.5,432.7 L917,424.5 L929.2,417.6 L940.2,412.6 L959.2,405.4 L981.5,399.5 L1001.8,396 L1019.6,394.6 L1023.4,395 L1020.9,396.3 L1008.2,399.3 L994.2,403.4 L975.8,410.1 L957,419 L940.8,428.8 L924.6,441.3 L911.1,454.7 L904.6,463.3 L899.4,471.7 L897.5,476.4 L898.1,479.1 L901.9,480.1 L969,479.7 L983,478.8 L1009.2,478.5 L1023.5,476.4 L1034,474.1 L1043.5,470.7 L1054.5,465.4 L1064,459.5 L1071.5,453 L1081.6,441.6 L1089.2,429.8 L1096.6,414.2 L1107.9,384.8 L1117,358 L1117.9,353.5Z";

/** The WORFIX figure: a volunteer of the scale model, in a green vest (white sleeves keep it visible on any area colour), with the WF flag flying from the backpack. */
function flagBearer(k: Kit): Hero {
  const h = person(k, { skin: "#e2b793", coat: IVORY, vest: GREEN, sleeve: IVORY, pants: "#39463f", boots: INK, backpack: BRASS, hair: "#2b211a" });
  const c = document.createElement("canvas"); c.width = 384; c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = GREEN; g.fillRect(0, 0, 384, 256);
  g.translate(62, 60); g.scale(0.37, 0.37); g.translate(-416, -347);
  g.fillStyle = IVORY; g.fill(new Path2D(W_PATH), "evenodd");
  g.fillStyle = LEAF; g.fill(new Path2D(F_PATH));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; k.tex.push(tex);
  const carry = h.root.children[0];
  k.add(carry, cyl(0.016, 0.016, 1.75, 12), "#b99a55", -0.13, 1.72, -0.36);
  k.add(carry, sphere(0.034), BRASS, -0.13, 2.6, -0.36);
  const cloth = k.g(new THREE.PlaneGeometry(0.84, 0.56, 24, 8));
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
  k.mats.set("flag", mat);
  const flag = new THREE.Mesh(cloth, mat);
  flag.position.set(0.3, 2.28, -0.36);
  carry.add(flag);
  const pos = cloth.attributes.position as THREE.BufferAttribute;
  const x0 = Array.from({ length: pos.count }, (_, i) => pos.getX(i));
  return {
    ...h,
    update(t, moving) {
      h.update(t, moving);
      const speed = moving ? 7 : 3;
      for (let i = 0; i < pos.count; i++) {
        const u = (x0[i] + 0.42) / 0.84; // 0 at the pole, 1 at the free edge
        pos.setZ(i, Math.sin(u * 6 - t * speed) * 0.07 * u);
      }
      pos.needsUpdate = true;
      cloth.computeVertexNormals();
    },
  };
}

export function buildHero(id: HeroId): Hero {
  const k = new Kit();
  switch (id) {
    case "santa": return person(k, { skin: "#f5cfae", coat: BRICK, trim: IVORY, pants: "#8c3527", boots: INK, gloves: INK, belt: INK, buckle: BRASS, beard: true, hat: "santa" });
    case "snowmaiden": return person(k, { skin: "#f7dcc4", coat: BLUE, trim: IVORY, pants: BLUE, boots: IVORY, gloves: IVORY, long: true, braid: "#c99a4a", hair: "#c99a4a", hat: "kokoshnik", hatColor: BLUE });
    case "snowman": return snowman(k);
    case "worfix": return flagBearer(k);
    case "elf": return person(k, { skin: "#f5cfae", coat: GREEN, pants: k.stripes([BRICK, IVORY], false), boots: WOOD, belt: INK, buckle: BRASS, collar: BRICK, ears: true, hat: "elf", hatColor: GREEN, hair: "#9c4a22" });
    case "chopon": {
      const robe = k.stripes(["#1f4fa8", "#2f9e7a", "#7a1f3d", "#c99a4a"]);
      return person(k, { skin: "#e0b089", coat: robe, sleeve: robe, long: true, pants: "#2b2b33", boots: "#3a2414", belt: BRICK, hair: "#22170f", hat: "doppi" });
    }
    default: return person(k, { skin: "#e8b48f", coat: IVORY, vest: GREEN, sleeve: IVORY, pants: "#3a4a44", boots: INK, hat: "cap", hatColor: GREEN, backpack: BRASS, hair: "#3d2717" });
  }
}

/** The soft round shadow under the feet. */
export function shadowDisc() {
  const geo = new THREE.CircleGeometry(0.45, 24);
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.005;
  return m;
}

export function lights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c4bd, 2.1));
  const sun = new THREE.DirectionalLight(0xfff6e8, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
}
export { THREE };
