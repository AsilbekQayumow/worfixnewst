/** v14: tables leave the app as CSV (opens in Excel and Google Sheets; BOM so Cyrillic and o‘ read right). */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name.replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** v14 · proposal 8: a calendar file (.ics) for a joined mission: phones add it to their calendar with one tap. */
export function downloadIcs(o: { id: string; title: string; start: string; minutes: number; place: string; url: string; note: string }) {
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const end = new Date(Date.parse(o.start) + o.minutes * 60_000).toISOString();
  const text = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//WORFIX//Missions//UZ", "BEGIN:VEVENT",
    `UID:${o.id}@worfix.site`, `DTSTAMP:${stamp(new Date().toISOString())}`, `DTSTART:${stamp(o.start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(o.title)}`, `LOCATION:${esc(o.place)}`, `DESCRIPTION:${esc(`${o.note}\n${o.url}`)}`, `URL:${o.url}`,
    "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", `DESCRIPTION:${esc(o.title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "worfix-mission.ics";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
