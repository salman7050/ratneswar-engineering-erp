"use client";
import { Bell } from "lucide-react";
import { useState, useEffect } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import Link from "next/link";
export function FieldAlerts() {
  const [open, setOpen] = useState(false);
  const [alerts, set] = useState<{ label: string; href: string }[]>([]);
  const [status, say] = useState("Checking alerts…");
  useEffect(() => {
    let alive = true;
    async function refresh() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/alerts", { cache: "no-store" });
        const list = await res.json();
        if (!res.ok || !Array.isArray(list)) throw Error();
        if (alive) {
          set(list);
          say(list.length ? "" : "No outstanding alerts.");
        }
      } catch {
        if (alive) say("Could not refresh alerts. Reopen to retry.");
      }
    }
    void refresh();
    const timer = setInterval(refresh, 180000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [open]);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          className="relative rounded-md border bg-white p-2"
          aria-label="Notifications"
        >
          <Bell size={17} />
          {alerts.length > 0 && (
            <span className="absolute -right-1 -top-2 rounded-md bg-red-600 px-1 text-xs text-white">
              {alerts.length}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent className="overflow-auto bg-white">
        <h2 className="mb-5 text-xl font-semibold">Notifications</h2>
        <p className="text-sm">{status}</p>
        {alerts.map((a, i) => (
          <Link
            onClick={() => setOpen(false)}
            key={i}
            href={a.href}
            className="block border-b py-4 text-sm hover:text-blue-700"
          >
            {a.label}
          </Link>
        ))}
      </SheetContent>
    </Sheet>
  );
}
