export type AppRole = "manager" | "supervisor" | "qc_expert" | "support_agent";

export const ALL_ROLES: AppRole[] = ["manager", "supervisor", "qc_expert", "support_agent"];
export const MANAGER_LIKE_ROLES: AppRole[] = ["manager", "supervisor"];

export function hasAny(userRoles: AppRole[], allowed: AppRole[]): boolean {
  return allowed.some((r) => userRoles.includes(r));
}

export function isManagerLike(roles: AppRole[]): boolean {
  return hasAny(roles, MANAGER_LIKE_ROLES);
}

/** Managers and supervisors may see QC agent names on evaluations / objections. */
export function canSeeQcIdentity(roles: AppRole[]): boolean {
  return roles.includes("manager") || roles.includes("supervisor");
}

export function canManageRoles(roles: AppRole[]): boolean {
  return roles.includes("manager");
}

export function primaryRole(roles: AppRole[]): AppRole {
  if (roles.includes("manager")) return "manager";
  if (roles.includes("supervisor")) return "supervisor";
  if (roles.includes("qc_expert")) return "qc_expert";
  return "support_agent";
}
