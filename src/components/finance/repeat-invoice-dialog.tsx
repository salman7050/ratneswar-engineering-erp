"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { repeatInvoice } from "@/lib/actions/invoice-actions";

export function RepeatInvoiceDialog({ invoiceId, buyer }: { invoiceId: string; buyer: string }) {
  const router = useRouter();
  const dateId = useId();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [requestId, setRequestId] = useState("");
  const { run, loading } = useAction(repeatInvoice, {
    successMessage: "Invoice draft created",
    onSuccess: (invoice) => { setOpen(false); router.push("/invoices/" + invoice.id); },
  });

  return <Dialog open={open} onOpenChange={next => {
    if (loading) return;
    if (next) {
      setDate(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
      setRequestId(crypto.randomUUID());
    }
    setOpen(next);
  }}>
    <DialogTrigger asChild><Button>Repeat invoice</Button></DialogTrigger>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle>Repeat invoice</DialogTitle>
        <DialogDescription>Use the saved details and rates for {buyer}.</DialogDescription>
      </DialogHeader>
      <form className="space-y-5" onSubmit={event => {
        event.preventDefault();
        if (!loading && date && requestId) void run(invoiceId, date, requestId);
      }}>
        <div><Label htmlFor={dateId}>Invoice date</Label><Input id={dateId} type="date" required value={date} onChange={event => setDate(event.target.value)} /></div>
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline" disabled={loading}>Cancel</Button></DialogClose>
          <Button type="submit" loading={loading}>Create draft</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
