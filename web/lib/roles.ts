/* Who may do what. Everyone signed in is a customer; the database lists anything extra. */
export type Access = {
  userId: string;
  roles: ("admin" | "staff" | "rider")[];
  brands: { id: number; role: "owner" | "editor" }[];
};
export type Need = "admin" | "staff" | "rider" | { brand: number; owner?: boolean };

/** Admins can do everything. Staff can also act for any brand, but not as its owner. */
export function can({ roles, brands }: Access, need: Need): boolean {
  if (roles.includes("admin")) return true;
  if (typeof need === "string") return need !== "admin" && roles.includes(need);
  if (!need.owner && roles.includes("staff")) return true;
  return brands.some((b) => b.id === need.brand && (!need.owner || b.role === "owner"));
}
