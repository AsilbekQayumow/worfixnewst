import { redirect } from "next/navigation";

/** v14: the emergency pages live at /org/emergency/<id>; the bare address leads to where emergencies are listed. */
export default function EmergencyIndex() {
  redirect("/org");
}
