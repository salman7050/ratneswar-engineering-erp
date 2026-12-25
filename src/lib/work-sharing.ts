export const partners = ["Salman", "Jaydipsinh Parmar"] as const;
export const commonWork = "[[ratneswar:common-work]]";

// Both participants share a single row, so completion and restore stay in sync.
export function workLabel(task: { notes?: string | null; assignedTo?: { name: string }; createdBy?: { name: string } }) {
  if (task.notes === commonWork) return "Common";
  const from = task.createdBy?.name;
  const to = task.assignedTo?.name;
  return from && to && from !== to ? from + " → " + to : "";
}

export function participantFilter(id: string) {
  return { OR: [{ assignedToId: id }, { createdById: id }] };
}
