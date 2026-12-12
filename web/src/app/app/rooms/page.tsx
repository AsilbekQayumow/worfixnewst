"use client";
import { Suspense } from "react";
import { RoomsHub } from "@/components/rooms";

export default function Rooms() {
  return <Suspense fallback={null}><RoomsHub openId={null} /></Suspense>;
}
