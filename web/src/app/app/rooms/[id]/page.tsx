"use client";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { RoomsHub } from "@/components/rooms";

export default function RoomPage() {
  const { id } = useParams<{ id: string }>();
  return <Suspense fallback={null}><RoomsHub openId={decodeURIComponent(id)} /></Suspense>;
}
