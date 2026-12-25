// Site cost is based on the existing ERP financial ledger. Pending submissions
// and member payments are separate control streams, not duplicate expenses.
type LedgerEntry = { siteId: string | null; amount: number; transactionType: string; source: string };
type SalaryEntry = { site: { id: string } | null; amount: number };
type PendingItem = { siteId: string | null; amount: number; date: string };
export function siteExpenseReport<E extends LedgerEntry, S extends SalaryEntry>(allExpenses: E[], allSalary: S[], pending: PendingItem[], site: string, from: string, to: string) {
  const matches = (id: string | null) => site === "ALL" || (id || "GENERAL") === site;
  const expenses = allExpenses.filter(e => matches(e.siteId));
  const salaryCosts = allSalary.filter(e => matches(e.site?.id ?? null));
  const sum = (rows: { amount: number }[]) => rows.reduce((n, row) => n + Math.round(row.amount * 100), 0) / 100;
  const outflows = sum(expenses.filter(e => !["INTERNAL_TRANSFER", "REFUND_RECOVERY"].includes(e.transactionType)));
  const recoveries = sum(expenses.filter(e => e.transactionType === "REFUND_RECOVERY"));
  const salaryCost = sum(salaryCosts);
  const netCost = (Math.round(outflows * 100) - Math.round(recoveries * 100) + Math.round(salaryCost * 100)) / 100;
  return { expenses, salaryCosts, outflows, recoveries, salaryCost, netCost,
    transfers: sum(expenses.filter(e => e.transactionType === "INTERNAL_TRANSFER")),
    employeeCost: sum(expenses.filter(e => e.source === "EMPLOYEE_LINK")),
    pendingAmount: sum(pending.filter(i => matches(i.siteId) && i.date.slice(0,10) >= from && i.date.slice(0,10) <= to)),
  };
}
