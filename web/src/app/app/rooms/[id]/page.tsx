"use client";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

export default function RoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => { router.replace(`/app/chat/rm_${id}`); }, [id, router]);
  return null;
}
