"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveNextInvoiceNumber } from "@/lib/actions/finance-settings-actions";

export function InvoiceNumberSettings({ year, serial, years }: { year: number; serial: number; years: number[] }) {
  const router = useRouter();
  const [value, setValue] = useState(String(serial));
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const fy = (startYear: number) => String(startYear).slice(-2) + "-" + String(startYear + 1).slice(-2);
  return <form className="space-y-3" onSubmit={event => {
    event.preventDefault();
    start(async () => {
      try {
        const result = await saveNextInvoiceNumber(year, Number(value));
        setMessage(result.ok ? "Next invoice number saved." : result.error);
        router.refresh();
      } catch { setMessage("Could not confirm the change. Refresh to check the next number."); }
    });
  }}>
    <h2 className="font-semibold">Invoice numbering</h2>
    <p className="text-sm text-muted-foreground">If you issued invoice 025 outside the ERP, enter 26 for the next invoice.</p>
    <div className="flex flex-wrap items-end gap-4">
      <div><Label htmlFor="invoice-year">Financial year</Label><select id="invoice-year" className="block h-10 rounded-md border bg-background px-3" value={year}
        onChange={event => router.push("/settings/finance?invoiceYear=" + event.target.value)}>
        {years.map(y => <option key={y} value={y}>{y}–{y + 1}</option>)}</select></div>
      <div><Label htmlFor="next-invoice">Next invoice number</Label><Input id="next-invoice" required type="number" min={serial} max={999999999} step={1}
        value={value} onChange={event => { setValue(event.target.value); setMessage(""); }} /></div>
      <Button type="submit" disabled={pending}>Save number</Button>
    </div>
    <p className="text-sm">Next invoice in this series · <b>RE/INV/{fy(year)}/{String(serial).padStart(3, "0")}</b></p>
    <div role="status" className="text-sm">{message}</div>
  </form>;
}
