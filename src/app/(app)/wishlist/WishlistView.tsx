"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { Gift, Plus, ShoppingBag } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { SearchInput } from "@/components/ui/SearchInput";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "@/lib/app-context";
import { cn } from "@/lib/cn";
import type { WishlistItem, WishlistStatus } from "@/lib/types";
import {
  daysOnWishlist,
  SORT_LABELS,
  sortItems,
  storagePathOf,
  WISHLIST_BUCKET,
  type WishlistSort,
} from "@/lib/wishlist";
import { WishlistCard, WishlistCardSkeleton } from "./WishlistCard";
import { WishlistFormDialog, type WishlistFormValues } from "./WishlistFormDialog";

type Confirm = { kind: "purchase" | "restore" | "delete"; item: WishlistItem } | null;

const SORTS: Record<WishlistStatus, WishlistSort[]> = {
  active: ["recent", "oldest", "longest", "alpha"],
  purchased: ["purchased", "recent", "oldest", "longest", "alpha"],
};

/** Things you want to buy, how long they've waited, and what you've bought. */
export function WishlistView() {
  const { supabase, profile, today } = useApp();
  const toast = useToast();
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [tab, setTab] = useState<WishlistStatus>("active");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<WishlistSort>("recent");
  const [editing, setEditing] = useState<WishlistItem | null | undefined>(undefined);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const sortId = useId();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const { data, error } = await supabase.from("wishlist_items").select("*").order("created_at", { ascending: false });
    setLoading(false);
    if (error) {
      // 42P01 / PGRST205: the table doesn't exist yet.
      if (error.code === "42P01" || error.code === "PGRST205") setSetupNeeded(true);
      else setLoadFailed(true);
      return;
    }
    setItems(data as WishlistItem[]);
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  // `today` changes at midnight, so the day counts move on by themselves.
  const days = useCallback((i: WishlistItem) => daysOnWishlist(i, today, profile.timezone), [today, profile.timezone]);

  const active = items.filter((i) => i.status === "active");
  const purchased = items.filter((i) => i.status === "purchased");
  const avgDays =
    purchased.length > 0 ? purchased.reduce((sum, i) => sum + days(i), 0) / purchased.length : null;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (i) =>
        i.status === tab &&
        (!q || i.item_name.toLowerCase().includes(q) || (i.notes ?? "").toLowerCase().includes(q)),
    );
    return sortItems(list, SORTS[tab].includes(sort) ? sort : SORTS[tab][0], days);
  }, [items, tab, query, sort, days]);

  const switchTab = (t: WishlistStatus) => {
    setTab(t);
    if (!SORTS[t].includes(sort)) setSort(SORTS[t][0]);
  };

  const replace = (item: WishlistItem) => setItems((list) => list.map((i) => (i.id === item.id ? item : i)));

  const removeStoredImage = async (url: string | null) => {
    const path = storagePathOf(url);
    if (path) await supabase.storage.from(WISHLIST_BUCKET).remove([path]);
  };

  /** Uploads a picked image to the user's own folder and returns its link. */
  const upload = async (file: File): Promise<string | null> => {
    const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${profile.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from(WISHLIST_BUCKET)
      .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (error) return null;
    return supabase.storage.from(WISHLIST_BUCKET).getPublicUrl(path).data.publicUrl;
  };

  const save = async (values: WishlistFormValues): Promise<string | null> => {
    const { imageFile, ...fields } = values;
    let image_url = fields.image_url;
    if (imageFile) {
      image_url = await upload(imageFile);
      if (!image_url) return "Couldn't upload the image. Try again, or use an image link instead.";
    }
    const row = { ...fields, image_url };
    const current = editing ?? null;

    if (current) {
      // created_at is never sent: the database keeps the original.
      const { data, error } = await supabase.from("wishlist_items").update(row).eq("id", current.id).select().single();
      if (error) {
        if (imageFile) await removeStoredImage(image_url);
        return "Couldn't save your changes. Check your connection and try again.";
      }
      if (current.image_url !== image_url) void removeStoredImage(current.image_url);
      replace(data as WishlistItem);
      toast({ message: "Changes saved" });
    } else {
      const { data, error } = await supabase.from("wishlist_items").insert(row).select().single();
      if (error) {
        if (imageFile) await removeStoredImage(image_url);
        return "Couldn't add the item. Check your connection and try again.";
      }
      setItems((list) => [data as WishlistItem, ...list]);
      setTab("active");
      setSort("recent");
      setQuery("");
      toast({ message: `Added "${(data as WishlistItem).item_name}" to your wishlist` });
    }
    setEditing(undefined);
    return null;
  };

  const runConfirm = async () => {
    if (!confirm || busy) return;
    const { kind, item } = confirm;
    setBusy(true);
    if (kind === "delete") {
      const { error } = await supabase.from("wishlist_items").delete().eq("id", item.id);
      setBusy(false);
      if (error) return toast({ message: "Couldn't delete the item. Try again.", tone: "error" });
      setItems((list) => list.filter((i) => i.id !== item.id));
      void removeStoredImage(item.image_url);
      toast({ message: `Deleted "${item.item_name}"` });
    } else {
      // The database records (or clears) the purchase time.
      const status: WishlistStatus = kind === "purchase" ? "purchased" : "active";
      const { data, error } = await supabase
        .from("wishlist_items")
        .update({ status })
        .eq("id", item.id)
        .select()
        .single();
      setBusy(false);
      if (error) return toast({ message: "Couldn't update the item. Try again.", tone: "error" });
      const updated = data as WishlistItem;
      replace(updated);
      toast(
        kind === "purchase"
          ? { message: `Moved "${item.item_name}" to Purchased`, action: { label: "View", onClick: () => switchTab("purchased") } }
          : { message: `"${item.item_name}" is back on your wishlist` },
      );
    }
    setConfirm(null);
  };

  const confirmText = confirm && {
    purchase: {
      title: "Have you purchased this item?",
      description: `"${confirm.item.item_name}" moves to Purchased, and today is saved as its purchase date.`,
      action: "Mark as purchased",
    },
    restore: {
      title: "Move back to your wishlist?",
      description: `The purchase date for "${confirm.item.item_name}" is cleared. Its time on your wishlist counts from when you first added it.`,
      action: "Move back to wishlist",
    },
    delete: {
      title: `Delete "${confirm.item.item_name}"?`,
      description: "This permanently removes it from your wishlist. You can't undo this.",
      action: "Delete item",
    },
  }[confirm.kind];

  const addButton = (
    <Button variant="primary" size="sm" onClick={() => setEditing(null)}>
      <Plus className="size-4" aria-hidden />
      Add to Wishlist
    </Button>
  );

  return (
    <div data-wide>
      <PageHeader title="Wishlist" actions={!setupNeeded && !loading && addButton} />

      {loading ? (
        <div aria-busy="true" aria-label="Loading your wishlist" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <WishlistCardSkeleton key={i} />
          ))}
        </div>
      ) : setupNeeded ? (
        <p role="alert" className="text-body text-text-secondary">
          The wishlist needs a one-time database update. In Supabase, run{" "}
          <code className="text-text">supabase/migrations/0012_wishlist.sql</code> in the SQL Editor, then refresh.
        </p>
      ) : loadFailed ? (
        <EmptyState
          title="Couldn't load your wishlist"
          description="Check your connection, then try again."
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      ) : (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Total items" value={items.length} />
            <Stat label="On wishlist" value={active.length} />
            <Stat label="Purchased" value={purchased.length} />
            <Stat
              label="Avg. days before purchase"
              value={avgDays === null ? "–" : Number.isInteger(avgDays) ? avgDays : avgDays.toFixed(1)}
            />
          </dl>

          <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div role="tablist" aria-label="Wishlist sections" className="inline-flex w-fit rounded-md bg-surface p-0.5">
              {(
                [
                  ["active", "Active wishlist", active.length],
                  ["purchased", "Purchased", purchased.length],
                ] as const
              ).map(([t, label, n]) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => switchTab(t)}
                  className={cn(
                    "h-9 rounded-sm px-3 text-secondary font-medium",
                    tab === t ? "bg-bg text-text shadow-popover" : "text-text-secondary hover:text-text",
                  )}
                >
                  {label} <span className="tabular-nums text-text-secondary">{n}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <SearchInput
                value={query}
                onValueChange={setQuery}
                label="Search wishlist"
                placeholder="Search items"
                className="min-w-0 flex-1 md:w-64"
              />
              <label htmlFor={sortId} className="sr-only">
                Sort by
              </label>
              <select
                id={sortId}
                value={SORTS[tab].includes(sort) ? sort : SORTS[tab][0]}
                onChange={(e) => setSort(e.target.value as WishlistSort)}
                className="h-10 shrink-0 rounded-md border border-border bg-bg px-2 text-secondary hover:border-border-strong focus:border-primary focus:outline-none"
              >
                {SORTS[tab].map((s) => (
                  <option key={s} value={s}>
                    {SORT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {shown.length === 0 ? (
            query.trim() ? (
              <EmptyState
                title="No matching items"
                description={`Nothing in ${tab === "active" ? "your wishlist" : "Purchased"} matches “${query.trim()}”.`}
                action={<Button onClick={() => setQuery("")}>Clear search</Button>}
              />
            ) : tab === "active" ? (
              <EmptyState
                icon={<Gift className="size-8" />}
                title="Your wishlist is empty"
                description="Save things you'd like to buy. Each item shows how long it's been on your wishlist."
                action={
                  <Button variant="primary" onClick={() => setEditing(null)}>
                    Add your first item
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<ShoppingBag className="size-8" />}
                title="Nothing purchased yet"
                description="When you buy something from your wishlist, mark it as purchased to see how long you waited."
                action={<Button onClick={() => switchTab("active")}>Go to your wishlist</Button>}
              />
            )
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((item) => (
                <li key={item.id} className="flex">
                  <div className="flex-1">
                    <WishlistCard
                      item={item}
                      days={days(item)}
                      timeZone={profile.timezone}
                      onEdit={() => setEditing(item)}
                      onDelete={() => setConfirm({ kind: "delete", item })}
                      onTogglePurchased={() =>
                        setConfirm({ kind: item.status === "active" ? "purchase" : "restore", item })
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <WishlistFormDialog
        open={editing !== undefined}
        item={editing ?? null}
        onClose={() => setEditing(undefined)}
        onSave={save}
      />

      <Dialog
        open={confirm !== null}
        onClose={() => !busy && setConfirm(null)}
        title={confirmText?.title ?? ""}
        description={confirmText?.description}
        footer={
          <>
            <Button onClick={() => setConfirm(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant={confirm?.kind === "delete" ? "danger" : "primary"}
              loading={busy}
              onClick={() => void runConfirm()}
            >
              {confirmText?.action}
            </Button>
          </>
        }
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-border px-3 py-2.5">
      <dt className="text-label text-text-secondary">{label}</dt>
      <dd className="mt-0.5 text-heading tabular-nums">{value}</dd>
    </div>
  );
}
