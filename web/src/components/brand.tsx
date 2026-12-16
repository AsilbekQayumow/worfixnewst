import Link from "next/link";

/** The WORFIX globe mark (public/worfix-logo.svg, the team's Dec 2026 logo) with the spaced wordmark. */
export function Logo({ href = "/", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="logo" aria-label="WORFIX">
      <img src="/worfix-logo.svg" alt="" width={30} height={30} />
      {!compact && <span className="logo-word">WORFIX</span>}
    </Link>
  );
}
