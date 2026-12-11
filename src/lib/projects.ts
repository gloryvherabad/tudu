import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_IMAGE_BYTES, WISHLIST_BUCKET, storagePathOf } from "@/lib/wishlist";

export { MAX_IMAGE_BYTES };

export type ProjectFormValues = {
  name: string;
  /** "YYYY-MM-DD" or null for no target date. */
  target_date: string | null;
  /** Current image to keep (null when none or removed). Ignored when imageFile is set. */
  image_url: string | null;
  /** A new image to upload. */
  imageFile: File | null;
};

/** Uploads a cover image to the user's own folder and returns its public link. */
export async function uploadProjectImage(supabase: SupabaseClient, userId: string, file: File): Promise<string | null> {
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(WISHLIST_BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
  if (error) return null;
  return supabase.storage.from(WISHLIST_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function removeProjectImage(supabase: SupabaseClient, url: string | null | undefined) {
  const path = storagePathOf(url ?? null);
  if (path) await supabase.storage.from(WISHLIST_BUCKET).remove([path]);
}

/** Whole days from `from` to `to` (both "YYYY-MM-DD"). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "12 days left", "Due today", "3 days overdue". */
export function daysLeftLabel(target: string, today: string): { text: string; overdue: boolean } {
  const d = daysBetween(today, target);
  if (d === 0) return { text: "Due today", overdue: false };
  if (d > 0) return { text: `${d} ${d === 1 ? "day" : "days"} left`, overdue: false };
  return { text: `${-d} ${d === -1 ? "day" : "days"} overdue`, overdue: true };
}
