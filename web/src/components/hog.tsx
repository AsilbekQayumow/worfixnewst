/** The WORFIX hedgehog (public/brand/h). Decoration only: the words next to it say everything. */
export type HogPose = "aid" | "camera" | "cert" | "coin" | "cup" | "dog" | "elder" | "five" | "gift" | "hi" | "inspect" | "jump" | "litter" | "lost" | "loud" | "map" | "offline" | "phone" | "plant" | "point" | "river" | "sleep" | "sorry" | "sort" | "team" | "think" | "wait" | "waterer" | "wave";
export function Hog({ pose, size, className = "" }: { pose: HogPose; size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/brand/h/${pose}.webp`} alt="" className={`hog ${className}`} style={size ? { width: size, height: size } : undefined} width={440} height={440} loading="lazy" decoding="async" draggable={false} />;
}
