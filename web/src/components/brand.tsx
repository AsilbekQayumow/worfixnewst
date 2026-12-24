import Link from "next/link";
import { WF_LEAF, WF_LETTERS } from "@/lib/logo-paths";

/** The WF mark. The letters take the text colour, the leaf takes --logo-leaf, so it is right on any background. */
export function WfMark({ height = 28, className }: { height?: number; className?: string }) {
  return (
    <svg className={className} viewBox="416 347 704 366" height={height} width={Math.round((height * 704) / 366)} aria-hidden="true" focusable="false" style={{ flex: "none" }}>
      <path fill="currentColor" fillRule="evenodd" d={WF_LETTERS} />
      <path style={{ fill: "var(--logo-leaf)" }} d={WF_LEAF} />
    </svg>
  );
}

/** The WORFIX logo (the team's WF mark). `compact` is the smaller size used in the app's top bar. */
export function Logo({ href = "/", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="logo" aria-label="WORFIX">
      <WfMark height={compact ? 28 : 34} />
    </Link>
  );
}
