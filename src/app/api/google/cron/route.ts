import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isGoogleConfigured } from "@/lib/google/oauth";
import { syncUser } from "@/lib/google/sync";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Background sync for everyone who connected Google Calendar. Called by Vercel
 * Cron, which sends "Authorization: Bearer <CRON_SECRET>".
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  if (!isGoogleConfigured()) return NextResponse.json({ skipped: "Google Calendar isn't set up." });

  const admin = createAdminClient();
  const { data: accounts } = await admin.from("google_accounts").select("user_id, last_sync_error");
  let ok = 0;
  let failed = 0;
  for (const a of accounts ?? []) {
    // Access was revoked: only the person can fix that, by reconnecting.
    if ((a.last_sync_error as string | null)?.includes("Reconnect")) continue;
    try {
      await syncUser(admin, a.user_id as string);
      ok++;
    } catch {
      failed++;
    }
  }
  return NextResponse.json({ ok, failed });
}
