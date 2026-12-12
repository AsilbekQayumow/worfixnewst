"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Group chats now live inside the Chat menu. */
export default function Rooms() {
  const router = useRouter();
  useEffect(() => { router.replace("/app/chat?tab=rooms"); }, [router]);
  return null;
}
