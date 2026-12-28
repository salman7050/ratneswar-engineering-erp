import type { AppRole, Module, Permission } from "@/types";

type Matrix = Record<Module, Partial<Record<Permission, AppRole[]>>>;
const CORE: AppRole[] = ["ADMIN", "OWNER"];
const OWNER_ADMIN: AppRole[] = ["OWNER", "ADMIN"];

/**
 * Final access model: only OWNER and ADMIN logins are accepted by auth.
 * Owner and Admin can independently approve commercial actions.
 */
export const PERMISSIONS: Matrix = {
  dashboard: { view: CORE },
  command_center: { view: CORE, create: CORE, edit: CORE, delete: CORE },
  sites: { view: CORE, create: CORE, edit: CORE, delete: CORE },
  tenders: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  documents: { view: CORE, create: CORE, edit: CORE, delete: CORE },
  expenses: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  employees: { view: CORE, create: CORE, edit: CORE, delete: [] },
  salary: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: [] },
  quotations: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  invoices: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  billing: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  purchase_orders: { view: CORE, create: CORE, edit: CORE, delete: CORE, approve: CORE },
  inventory: { view: CORE, create: CORE, edit: CORE, delete: [] },
  reports: { view: CORE },
  users: { view: ["OWNER"], create: ["OWNER"], edit: ["OWNER"], delete: ["OWNER"] },
  settings: { view: OWNER_ADMIN, edit: OWNER_ADMIN },
};

export function can(role: AppRole, module: Module, permission: Permission): boolean {
  const allowed = PERMISSIONS[module]?.[permission];
  return Boolean(allowed?.includes(role));
}

export function visibleModules(role: AppRole): Module[] {
  return (Object.keys(PERMISSIONS) as Module[]).filter((m) => can(role, m, "view"));
}
