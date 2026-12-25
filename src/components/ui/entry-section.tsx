"use client";

import type { ReactNode } from "react";

export function EntrySection({ title, children, expanded = false, grid = "grid gap-4 sm:grid-cols-2", hint }: {
  title: ReactNode; children: ReactNode; expanded?: boolean; grid?: string; hint?: string;
}) {
  return <details open={expanded} className="entry-section"
    onInvalidCapture={event => { event.currentTarget.open = true; }}>
    <summary>{title}</summary>
    {hint && <p className="mb-4 text-xs text-muted-foreground">{hint}</p>}
    <div className={grid}>{children}</div>
  </details>;
}
