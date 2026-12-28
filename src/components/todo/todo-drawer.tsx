"use client";

import * as React from "react";
import { Check, CheckCircle2, ListChecks, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TaskFormDialog } from "@/components/command-center/task-form-dialog";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { updateTaskStatus } from "@/lib/actions/command-center-actions";

import { workLabel } from "@/lib/work-sharing";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/toast";

type TodoTask = {
  notes: string | null;
  assignedTo: { name: string };
  createdBy: { name: string };
  id: string;
  title: string;
  status: "PENDING" | "IN_PROGRESS" | "WAITING" | "COMPLETED" | "CANCELLED";
};

type TodoPayload = {
  tasks: TodoTask[];
};

type View = "all" | "completed";

function isOpen(task: TodoTask) {
  return !["COMPLETED", "CANCELLED"].includes(task.status);
}

export function TodoDrawer({ collapsed = false, mobile = false }: { collapsed?: boolean; mobile?: boolean }) {

  const [open, setOpen] = React.useState(false);
  const [payload, setPayload] = React.useState<TodoPayload | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [view, setView] = React.useState<View>("all");
  const [query, setQuery] = React.useState("");
  const [problem, setProblem] = React.useState("");
  const active = React.useRef<AbortController | null>(null);
  const load = React.useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setLoading(true);
    setProblem("");
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (signal.aborted) return;
        try {
          const response = await fetch("/api/todo", { cache: "no-store", signal });
          if (response.redirected || [401, 403].includes(response.status)) {
            setPayload(null);
            setProblem("Session expired. Sign in again.");
            return;
          }
          if (!response.ok) throw new Error("Task list unavailable");
          const data = await response.json() as TodoPayload;
          if (!Array.isArray(data.tasks)) throw new Error("Invalid task list");
          if (!signal.aborted) setPayload(data);
          return;
        } catch {
          if (signal.aborted) return;
          if (attempt === 0 && navigator.onLine) {
            await new Promise(resolve => setTimeout(resolve, 800));
            continue;
          }
          setProblem("Could not refresh work. Check the list before saving again.");
          return;
        }
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    void load();
    const retry = () => void load();
    window.addEventListener("online", retry);
    return () => {
      active.current?.abort();
      window.removeEventListener("online", retry);
    };
  }, [open, load]);

  const filtered = (payload?.tasks ?? []).filter(task =>
    (view === "completed" ? task.status === "COMPLETED" : isOpen(task)) &&
    task.title.toLowerCase().includes(query.trim().toLowerCase())
  );

  async function toggleComplete(task: TodoTask) {
    try {
      const result = await updateTaskStatus({ id: task.id, status: task.status === "COMPLETED" ? "PENDING" : "COMPLETED" });
      if (!result.ok) return toast.error("To Do", result.error);
    } catch { toast.error("To Do", "Checking the latest status."); }
    await load();
  }

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button
            type="button"
            title={collapsed ? "To Do" : undefined}
            className={cn(
              "group flex w-full items-center rounded-xl text-[13px] font-semibold text-slate-600 transition hover:bg-blue-50 hover:text-blue-800",
              collapsed ? "justify-center px-2 py-2.5" : "gap-3 px-3 py-2.5",
              mobile && "w-full"
            )}
          >
            <ListChecks className="h-[18px] w-[18px] shrink-0 text-blue-600" />
            {!collapsed && <span>To Do</span>}
          </button>
        </SheetTrigger>

        <SheetContent side="left" className="w-[96vw] max-w-[520px] overflow-hidden border-blue-100 bg-slate-50 p-0 sm:max-w-[520px]">
          <div className="grid h-full min-h-0 grid-cols-1">
            <section className="flex min-h-0 min-w-0 flex-col bg-slate-50">
              <header className="border-b border-slate-200 bg-white px-4 py-4 md:px-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
                  <h2 className="text-xl font-bold">To Do</h2>
                  <TaskFormDialog onCreated={() => { setView("all"); setQuery(""); void load(); }} />
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant={view === "all" ? "default" : "outline"} onClick={() => setView("all")}>Open</Button>
                  <Button size="sm" variant={view === "completed" ? "default" : "outline"} onClick={() => setView("completed")}>Completed</Button>
                </div>
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3">
                  <Search className="h-4 w-4 text-slate-400" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search work" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none" />
                  {query && <button onClick={() => setQuery("")}><X className="h-4 w-4 text-slate-400" /></button>}
                </div>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-4">
                {problem && <div role="alert" className="mb-3 rounded-md border bg-white p-3 text-sm">
                  {problem} {payload && "Showing the last loaded list."}
                  <Button className="mt-2 block" variant="outline" size="sm" onClick={() => void load()}>Retry</Button>
                </div>}
                {!payload ? (problem ? null : <TodoSkeleton />) : filtered.length ? (
                  <div className="space-y-1.5">
                    {filtered.map(task => (
                      <button type="button" disabled={loading || !!problem} key={task.id} onClick={() => void toggleComplete(task)}
                        aria-pressed={task.status === "COMPLETED"}
                        className="flex w-full items-start gap-3 rounded-lg border bg-white p-3 text-left text-sm hover:border-blue-300">
                        <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", task.status === "COMPLETED" && "bg-emerald-600 text-white")}>
                          {task.status === "COMPLETED" && <Check className="h-3 w-3" />}
                        </span>
                        <span className={cn("min-w-0 break-words", task.status === "COMPLETED" && "line-through")}>{task.title}{workLabel(task) && <span className="block text-xs text-blue-700">{workLabel(task)}</span>}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[320px] flex-col items-center justify-center text-center text-slate-400">
                    <CheckCircle2 className="h-9 w-9 text-emerald-300" />
                    <p className="mt-3 text-sm font-medium text-slate-600">No tasks in this view.</p>
                  </div>
                )}
              </div>
            </section>

          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function TodoSkeleton() {
  return <div className="space-y-2">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-16 animate-pulse rounded-xl bg-white" />)}</div>;
}
