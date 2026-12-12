"use client";
import dynamic from "next/dynamic";
// canvas and Telegram's script exist only in the browser
const CardEditor = dynamic(() => import("./editor").then((m) => m.CardEditor), { ssr: false, loading: () => <p style={{ padding: 24, font: "14px system-ui" }}>Yuklanmoqda…</p> });
export default function Loader() { return <CardEditor />; }
