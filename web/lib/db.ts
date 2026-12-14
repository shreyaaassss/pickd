import "server-only";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@supabase/supabase-js";

function connect(key: string | undefined, accessToken?: () => Promise<string | null>) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key) throw new Error("Supabase keys are missing: run npm run check-env");
  return createClient(url, key, accessToken ? { accessToken } : { auth: { persistSession: false, autoRefreshToken: false } });
}

/** What any visitor may read. */
export const publicDb = () => connect(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

/** Full access, skipping every rule. Server only: always filter by the signed-in user's id yourself. */
export const adminDb = () => connect(process.env.SUPABASE_SECRET_KEY);

/** The signed-in shopper's own rows, enforced by the database. Null when signed out. */
export async function shopper() {
  const { userId, getToken } = await auth();
  return userId ? { userId, db: connect(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, () => getToken()) } : null;
}
