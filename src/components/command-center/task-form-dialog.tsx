"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createTask } from "@/lib/actions/command-center-actions";
import { useAction } from "@/hooks/use-action";

export function TaskFormDialog({ trigger, onCreated }: {
  trigger?: React.ReactNode;
  onCreated?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [work, setWork] = React.useState("");
  const { run, loading } = useAction(createTask, {
    successMessage: "Work added",
    onSuccess: () => {
      setWork("");
      setOpen(false);
      onCreated?.();
      router.refresh();
    },
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || work.trim().length < 2) return;
    // Use today's Indian calendar day for the dashboard, without a time or reminder.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    void run({ title: work.trim(), dueDate: new Date(today), priority: "MEDIUM", category: "OTHER" });
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (loading) return;
      setOpen(next);
      if (!next) setWork("");
    }}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm"><Plus className="h-4 w-4" /> Add work</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-[432px]" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add work</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input autoFocus required aria-label="Work" placeholder="What needs to be done?"
            value={work} onChange={e => setWork(e.target.value)} maxLength={200} disabled={loading} />
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline" disabled={loading}>Cancel</Button></DialogClose>
            <Button type="submit" loading={loading} disabled={loading || work.trim().length < 2}>Save work</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
