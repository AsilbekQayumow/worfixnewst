/** One of the platform's own 3D objects (public/brand/o, rendered for WORFIX). Decoration only. */
export type ObjectName = "water" | "environment" | "animals" | "education" | "community" | "recycling" | "fixcoin" | "flame" | "trophy" | "lifebuoy";
export function Object3D({ name }: { name: ObjectName }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/brand/o/${name}.webp`} alt="" width={440} height={440} className="o3" loading="lazy" decoding="async" draggable={false} />;
}
