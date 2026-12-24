"use client";
import { useEffect, useRef, type CSSProperties } from "react";
import { FLAG_H, FLAG_PALETTE, FLAG_W, readFlag } from "@/lib/game/pixel-flag";
import { WF_LEAF, WF_LETTERS } from "@/lib/logo-paths";
import { isLite } from "@/lib/perf";
import { wind } from "@/lib/wind";

type Pt = readonly [number, number];
/** Where the four corners of the resting flag sit in the box: top hoist, top fly, bottom hoist, bottom fly (0–1, y down). */
export type FlagCorners = readonly [Pt, Pt, Pt, Pt];

const NX = 56, NY = 20;
const VERT = `
attribute vec2 a; uniform vec2 c[4]; uniform float t, amp, asp; varying vec2 uv; varying float sh;
const float P = 6.2831853;
float d(vec2 p){ return pow(p.x, .75) * (sin(P*(1.35*p.x - .30*p.y) - t) + .38*sin(P*(2.3*p.x + .55*p.y) - 2.*t + 1.) + .14*sin(P*(4.1*p.x - 1.2*p.y) - 3.*t + 2.1)); }
void main(){
  float z = d(a), e = .012;
  vec2 g = vec2(d(a + vec2(e, 0.)) - z, d(a + vec2(0., e)) - z) / e * amp;
  sh = dot(normalize(vec3(-g.x, -g.y, 1.)), normalize(vec3(-.55, -.45, .8)));
  vec2 p = mix(mix(c[0], c[1], a.x), mix(c[2], c[3], a.x), a.y);
  p += vec2(z * amp * .10, z * amp * .30) * vec2(length(c[1] - c[0]), length(c[1] - c[0]) * asp);
  uv = a; gl_Position = vec4(p.x*2. - 1., 1. - p.y*2., 0., 1.);
}`;
const FRAG = `
precision mediump float; uniform sampler2D s; uniform float weave; varying vec2 uv; varying float sh;
void main(){
  vec4 k = texture2D(s, uv);
  vec2 q = abs(fract(uv * vec2(32., 20.)) - .5);
  float w = 1. - weave * .09 * smoothstep(.40, .5, max(q.x, q.y));
  float l = .46 + .68 * clamp(sh, 0., 1.);
  gl_FragColor = vec4(min(k.rgb * w * l + pow(clamp(sh, 0., 1.), 14.) * .07, 1.), 1.);
}`;

function picture(data: string | null) {
  const c = document.createElement("canvas");
  c.width = 1024; c.height = 512;
  const g = c.getContext("2d")!;
  if (data) {
    const w = 1024 / FLAG_W, h = 512 / FLAG_H;
    for (let y = 0; y < FLAG_H; y++) for (let x = 0; x < FLAG_W; x++) {
      g.fillStyle = FLAG_PALETTE[parseInt(data[y * FLAG_W + x], 16)];
      g.fillRect(Math.floor(x * w), Math.floor(y * h), Math.ceil(w) + 1, Math.ceil(h) + 1);
    }
  } else {
    g.fillStyle = "#0b8446"; g.fillRect(0, 0, 1024, 512);
    g.setTransform(0.92, 0, 0, 0.736, 1024 / 2 - 768 * 0.92, 256 - 530 * 0.736);
    g.fillStyle = "#ffffff"; g.fill(new Path2D(WF_LETTERS), "evenodd");
    g.fillStyle = "#9be8b0"; g.fill(new Path2D(WF_LEAF));
  }
  return c;
}

/**
 * A flag that really flies: a small cloth simulated in the graphics chip, lit so the folds show. It flies any pixel flag, or the WF
 * logo when `data` is empty. It rests while off screen, and stands still for people who asked for less motion or are on a slow connection.
 */
export function WavingFlag({ data, corners, amp = 0.13, pole, className, style }: {
  data?: string | null; corners?: FlagCorners; amp?: number; pole?: boolean; className?: string; style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const flag = readFlag(data);
  const at = corners ? JSON.stringify(corners) : "";
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gl = el.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
    const box: FlagCorners = at ? JSON.parse(at) : [[0.045, 0.1], [0.955, 0.13], [0.045, 0.86], [0.955, 0.89]];
    if (!gl) { // no graphics chip: the flat picture
      const g = el.getContext("2d");
      const [a, , , z] = box;
      el.width = 640; el.height = 400;
      g?.drawImage(picture(flag), a[0] * 640, a[1] * 400, (z[0] - a[0]) * 640, (z[1] - a[1]) * 400);
      return;
    }
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    const v: number[] = [];
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) v.push((x + i) / NX, (y + j) / NY);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "a");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture(flag));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const u = (n: string) => gl.getUniformLocation(pr, n);
    gl.uniform2fv(u("c"), new Float32Array(box.flat())); gl.uniform1f(u("weave"), flag ? 1 : 0);
    const time = u("t"), asp = u("asp"), ampl = u("amp");
    const phase = (box[0][0] * 37 + box[0][1] * 91) % 6.28;
    let raf = 0, seen = false, clock = 900 * 0.0026 + phase, last = 0, gust = 0;
    const draw = (now: number) => {
      // its own clock: a gust makes the cloth run faster and deeper without a jump
      const dt = last ? Math.min(60, Math.max(0, now - last)) : 0; last = now;
      wind.gust *= Math.pow(0.9988, dt); gust += (wind.gust - gust) * Math.min(1, dt * 0.004);
      clock += dt * 0.0026 * (1 + gust * 1.1);
      gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(ampl, amp * (1 + gust * 0.55)); gl.uniform1f(time, clock); gl.drawArrays(gl.TRIANGLES, 0, v.length / 2);
    };
    const size = () => {
      const r = el.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.max(1, Math.round(el.clientWidth * k)); el.height = Math.max(1, Math.round(el.clientHeight * k));
      gl.viewport(0, 0, el.width, el.height); gl.uniform1f(asp, r.width / Math.max(1, r.height));
      if (!raf) draw(last);
    };
    const still = isLite() || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = (now: number) => { draw(now); raf = requestAnimationFrame(tick); };
    const run = () => { cancelAnimationFrame(raf); raf = 0; last = 0; if (seen && !document.hidden && !still) raf = requestAnimationFrame(tick); };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }, { rootMargin: "80px" }); io.observe(el);
    document.addEventListener("visibilitychange", run);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", run); };
  }, [flag, at, amp]);
  return (
    <span className={`wflag${pole ? " has-pole" : ""}${className ? ` ${className}` : ""}`} style={style} aria-hidden>
      <canvas ref={ref} />
    </span>
  );
}

/** Lays a flying flag over a picture that has a bare flagpole: `on` = the flag's corners in the picture (0–1). */
export function FlagOn({ data, on }: { data?: string | null; on: FlagCorners }) {
  const xs = on.map((p) => p[0]), ys = on.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const x0 = Math.min(...xs) - w * 0.06, y0 = Math.min(...ys) - h * 0.35, W = w * 1.2, H = h * 1.7;
  const rel = on.map(([x, y]) => [(x - x0) / W, (y - y0) / H] as const) as unknown as FlagCorners;
  return <WavingFlag data={data} corners={rel} amp={0.12} className="wflag-on" style={{ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${W * 100}%`, height: `${H * 100}%` }} />;
}
