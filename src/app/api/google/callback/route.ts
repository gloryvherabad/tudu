import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { emailFromIdToken, exchangeCode, isGoogleConfigured, STATE_COOKIE } from "@/lib/google/oauth";
import { syncUser } from "@/lib/google/sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sameText = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Google sends the person back here after they allow (or refuse) access. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const params = request.nextUrl.searchParams;
  const back = (reason: string) => {
    const res = NextResponse.redirect(new URL(`/today?view=week&google=${reason}`, origin));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/google", maxAge: 0 });
    return res;
  };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/today", origin));
  if (!isGoogleConfigured()) return back("not-configured");
  if (params.get("error")) return back("cancelled");

  const [state, stateUser] = (request.cookies.get(STATE_COOKIE)?.value ?? "").split(".");
  const code = params.get("code");
  if (!code || !state || !sameText(state, params.get("state") ?? "") || stateUser !== user.id) return back("failed");

  let tokens;
  try {
    tokens = await exchangeCode(code, origin);
  } catch {
    return back("failed");
  }
  if (!tokens.refresh_token) return back("failed");
  if (!tokens.scope?.includes("calendar.readonly")) return back("no-calendar-access");

  const admin = createAdminClient();
  const { error } = await admin.from("google_accounts").upsert({
    user_id: user.id,
    google_email: emailFromIdToken(tokens.id_token),
    refresh_token: tokens.refresh_token,
    access_token: tokens.access_token,
    access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    connected_at: new Date().toISOString(),
    last_synced_at: null,
    last_sync_error: null,
  });
  if (error) return back(error.code === "42P01" || error.code === "PGRST205" ? "setup-needed" : "failed");

  // First import: the main calendar is switched on. The person can pick more next.
  try {
    await syncUser(admin, user.id, { firstTime: true });
  } catch {
    // The connection is saved; the calendar page shows the sync error and can retry.
  }
  return back("connected");
}
