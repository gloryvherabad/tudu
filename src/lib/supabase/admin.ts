import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase client with the service role key. Server only: it bypasses row
 * level security, so every query must filter by the user it acts for.
 */
export function createAdminClient() {
  return createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AdminClient = ReturnType<typeof createAdminClient>;
