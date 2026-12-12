"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RoomCard } from "@/components/rooms";
import { cg, type Room } from "@/lib/store/cgroups";
import { Empty, Skeleton } from "@/components/ui";

export default function JoinByHandle() {
  const { handle } = useParams<{ handle: string }>();
  const [room, setRoom] = useState<Room | null | undefined>(undefined);
  useEffect(() => { void cg.findByHandle(decodeURIComponent(handle)).then(setRoom).catch(() => setRoom(null)); }, [handle]);
  return (
    <div className="stack g16" style={{ maxWidth: 520, margin: "40px auto" }}>
      {room === undefined ? <Skeleton rows={2} height={64} /> : room === null ? <Empty icon="users" title="Guruh topilmadi" /> : <RoomCard room={room} />}
    </div>
  );
}
