export type Role = "owner" | "admin" | "appraiser" | "cashier" | "viewer";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Pemilik",
  admin: "Admin",
  appraiser: "Penaksir",
  cashier: "Kasir",
  viewer: "Hanya lihat",
};

export const canAppraise = (role: Role) => isManager(role) || role === "appraiser";
export const canDisburse = (role: Role) => isManager(role) || role === "cashier";
export const canEditCustomer = (role: Role) => role !== "viewer";
export const isManager = (role: Role) => role === "owner" || role === "admin";

/** Peran yang boleh diberikan; aturan sebenarnya ditegakkan di database. */
export const assignableRoles = (actor: Role): Role[] =>
  actor === "owner" ? ["admin", "appraiser", "cashier", "viewer"] : ["appraiser", "cashier", "viewer"];
