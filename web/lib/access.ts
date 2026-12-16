import "server-only";
import { auth } from "@clerk/nextjs/server";
import { notFound } from "next/navigation";
import { adminDb } from "./db";
import { can, type Access, type Need } from "./roles";

/** The signed-in person's powers, read fresh so a removed role stops working at once. Null when signed out. */
export async function getAccess(): Promise<Access | null> {
  const { userId } = await auth();
  if (!userId) return null;
  const db = adminDb();
  const [roles, brands] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", userId).overrideTypes<{ role: Access["roles"][number] }[], { merge: false }>(),
    db.from("brand_members").select("brand_id, role").eq("user_id", userId).overrideTypes<{ brand_id: number; role: "owner" | "editor" }[], { merge: false }>(),
  ]);
  const failed = roles.error ?? brands.error;
  if (failed) throw new Error(`Could not read roles: ${failed.message}`);
  return { userId, roles: roles.data!.map((r) => r.role), brands: brands.data!.map((b) => ({ id: b.brand_id, role: b.role })) };
}

/** Call first in every staff, brand or rider page and action. Anyone else sees "page not found". */
export async function requireAccess(need: Need): Promise<Access> {
  const me = await getAccess();
  if (!me || !can(me, need)) notFound();
  return me;
}

/** The brands this person manages. Staff see every active brand, to help out. */
export async function myBrands() {
  const me = await getAccess();
  if (!me) return null;
  const staff = me.roles.includes("admin") || me.roles.includes("staff");
  let q = adminDb().from("brands").select("id, slug, name").eq("status", "active").order("id");
  if (!staff) q = q.in("id", me.brands.map((b) => b.id));
  const { data, error } = await q;
  if (error) throw new Error(`Could not load your brands: ${error.message}`);
  return data;
}
