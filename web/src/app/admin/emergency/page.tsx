import { redirect } from "next/navigation";

/** v14: the emergency pages live at /admin/emergency/<id>; the bare address leads to where emergencies are listed. */
export default function EmergencyIndex() {
  redirect("/admin");
}
