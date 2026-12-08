import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authUrl, isGoogleConfigured, STATE_COOKIE } from "@/lib/google/oauth";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Starts "Connect Google Calendar": sends the person to Google to allow read-only access. */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const back = (reason: string) => NextResponse.redirect(new URL(`/today?view=week&google=${reason}`, origin));

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/today", origin));
  if (!isGoogleConfigured()) return back("not-configured");

  // Random state, kept in a short-lived cookie, ties Google's answer to this browser.
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(origin, state));
  res.cookies.set(STATE_COOKIE, `${state}.${user.id}`, {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}
