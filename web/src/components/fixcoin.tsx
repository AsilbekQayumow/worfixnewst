/** The Fixcoin mark: a flat brass coin with the F of the WF logo (the file is public/fixcoin.svg). */
export function FixcoinMark({ size = 20, className }: { size?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/fixcoin.svg" alt="" width={size} height={size} className={className ? `fixcoin ${className}` : "fixcoin"} draggable={false} />;
}
