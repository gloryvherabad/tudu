"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { GoogleMark } from "@/components/ui/GoogleMark";
import { createClient } from "@/lib/supabase/client";

export function LoginButton({ next }: { next?: string }) {
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      },
    });
    if (error) {
      setLoading(false);
      window.location.href = "/login?error=signin";
    }
  };

  return (
    <Button variant="primary" className="w-full" loading={loading} onClick={signIn}>
      {!loading && <GoogleMark />}
      Continue with Google
    </Button>
  );
}
