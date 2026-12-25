"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { partners } from "@/lib/work-sharing";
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
  const [recipient, setRecipient] = React.useState<typeof partners[number] | "Common">();
  const [work, setWork] = React.useState("");
  const { run, loading } = useAction(createTask, {
    successMessage: "Work added",
    onSuccess: () => {
      setRecipient(undefined);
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
    void run({ recipient, title: work.trim(), dueDate: new Date(today), priority: "MEDIUM", category: "OTHER" });
  }

  return (
    <Dialog open={open} onOpenChange={next => {
      if (loading) return;
      setOpen(next);
      if (!next) { setWork(""); setRecipient(undefined); }
    }}>
      <DialogTrigger asChild>
        {trigger ?? <Button size="sm"><Plus className="h-4 w-4" /> Add work</Button>}
      </DialogTrigger>
      <DialogContent className="max-w-[432px]" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Add work</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Input autoFocus required aria-label="Work" placeholder="What needs to be done?"
            value={work} onChange={e => setWork(e.target.value)} maxLength={200} disabled={loading} />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Assign To</legend>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              {([...partners, "Common"] as const).map(name => (
                <label key={name} className="cursor-pointer">
                  <input className="peer sr-only" type="radio" name="recipient" value={name}
                    checked={recipient === name} onChange={() => setRecipient(name)} disabled={loading} />
                  <span className="block rounded-md py-2 text-center text-xs text-slate-700 peer-checked:bg-slate-800 peer-checked:text-white peer-focus-visible:ring-2">
                    {name.split(" ")[0]}
                  </span>
                </label>
              ))}
            </div>
            {!recipient && <p className="mt-1 text-xs text-muted-foreground">Leave blank for yourself.</p>}
          </fieldset>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline" disabled={loading}>Cancel</Button></DialogClose>
            <Button type="submit" loading={loading} disabled={loading || work.trim().length < 2}>Save work</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
