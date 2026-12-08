"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { deleteInvoice, finalizeInvoice } from "@/lib/actions/invoice-actions";

export function InvoiceDraftActions({ id, number, canFinalize, canDelete }: {
  id: string; number: string; canFinalize: boolean; canDelete: boolean;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const finalize = useAction(finalizeInvoice, {
    successMessage: "Invoice finalized",
    onSuccess: () => router.refresh(),
  });
  const remove = useAction(deleteInvoice, {
    successMessage: "Draft deleted",
    onSuccess: () => router.replace("/invoices"),
  });
  const busy = finalize.loading || remove.loading;

  return <>
    {canFinalize && <Button variant="outline" disabled={busy} loading={finalize.loading} onClick={() => void finalize.run(id)}>
      Finalize invoice
    </Button>}
    {canDelete && <Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete draft</Button>}
    <Dialog open={confirmDelete} onOpenChange={open => { if (!remove.loading) setConfirmDelete(open); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete draft {number}?</DialogTitle>
          <DialogDescription>This permanently deletes the draft and its line items.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={remove.loading} onClick={() => setConfirmDelete(false)}>Cancel</Button>
          <Button variant="destructive" disabled={remove.loading} loading={remove.loading} onClick={() => void remove.run(id)}>Delete draft</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
