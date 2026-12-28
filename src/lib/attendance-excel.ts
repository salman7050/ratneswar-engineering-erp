import type { FieldData } from "@/app/(dashboard)/attendance/page";
import * as XLSX from "xlsx";
export function workbook({
  month,
  staff,
  records,
}: Pick<FieldData, "month" | "staff" | "records">) {
  const book = XLSX.utils.book_new();
  const days = Array.from(
    {
      length: new Date(
        Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
      ).getUTCDate(),
    },
    (_, i) => String(i + 1).padStart(2, "0"),
  );
  const people = new Map([...staff, ...records].map((r) => [r.code, r.name]));
  const summary = [
    ["Code", "Employee", ...days, "Check-ins", "Complete", "Open", "Hours"],
    ...[...people].map(([code, name]) => {
      const punches = records.filter((r) => r.code === code);
      return [
        code,
        name,
        ...days.map(
          (d) =>
            punches
              .filter((r) => r.day === month + "-" + d)
              .map((r) => r.shift[0] + (r.exit ? "" : "*"))
              .join("/") || "-",
        ),
        punches.length,
        punches.filter((r) => r.exit).length,
        punches.filter((r) => !r.exit).length,
        +punches.reduce((n, r) => n + (r.hours ?? 0), 0).toFixed(2),
      ];
    }),
    [],
    [
      "D = Day, N = Night, * = missing check-out, - = no GPS record. Hours include breaks.",
    ],
  ];
  const detail = [
    [
      "Date IST",
      "Code",
      "Employee",
      "Site",
      "Shift",
      "In IST",
      "Out date IST",
      "Out IST",
      "Hours",
      "In distance (m)",
      "In accuracy (m)",
      "Out distance (m)",
      "Out accuracy (m)",
    ],
    ...records.map((r) => [
      r.day,
      r.code,
      r.name,
      r.site,
      r.shift,
      r.arrival,
      r.endDay ?? "",
      r.departure ?? "",
      r.hours == null ? "" : +r.hours.toFixed(2),
      Math.round(r.distance),
      Math.ceil(r.accuracy),
      r.outDistance == null ? "" : Math.round(r.outDistance),
      r.outAccuracy == null ? "" : Math.ceil(r.outAccuracy),
    ]),
  ];
  for (const [title, rows, widths] of [
    [month, summary, [18, 26, ...days.map(() => 5), 13, 12, 9, 12]],
    [
      "Shift details",
      detail,
      [16, 18, 26, 36, 12, 12, 16, 12, 12, 18, 18, 18, 18],
    ],
  ] as const) {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet["!cols"] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, sheet, title);
  }
  return book;
}
export function download(data: Pick<FieldData, "month" | "staff" | "records">) {
  XLSX.writeFile(
    workbook(data),
    "Ratneswar-Attendance-" + data.month + ".xlsx",
    { compression: true },
  );
}
