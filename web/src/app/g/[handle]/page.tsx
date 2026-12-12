"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

/** worfix.site/g/<handle> — the shared link. The app shell asks for sign-in, then shows the room card. */
export default function ShortLink() {
  const { handle } = useParams<{ handle: string }>();
  const router = useRouter();
  useEffect(() => { router.replace(`/app/g/${handle}`); }, [handle, router]);
  return null;
}
