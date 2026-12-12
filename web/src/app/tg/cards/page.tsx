import type { Metadata } from "next";
import Loader from "@/components/card-editor/loader";

export const metadata: Metadata = { title: "Kartochka muharriri", robots: { index: false, follow: false } };
export default function Page() { return <Loader />; }
