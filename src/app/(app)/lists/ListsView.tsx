"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, Ellipsis, History, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/PageHeader";
import { RescheduleDialog } from "@/components/tasks/RescheduleDialog";
import { TaskListSkeleton } from "@/components/tasks/TaskListSkeleton";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Menu } from "@/components/ui/Menu";
import { PillTabs, panelId, tabId } from "@/components/ui/PillTabs";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "@/lib/app-context";
import { dotPaint } from "@/lib/categories";
import { cn } from "@/lib/cn";
import { formatDate, shortDateLabel, type ISODate } from "@/lib/dates";
import type { CategoryColor, ListTask } from "@/lib/types";
import { ListTaskFormDialog } from "./ListTaskFormDialog";

const sortByTitle = (xs: ListTask[]) => [...xs].sort((a, b) => a.title.localeCompare(b.title));

/** "today", "3 days ago", "2 weeks ago", "5 months ago". */
function agoLabel(date: ISODate, today: ISODate) {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

/**
 * Tasks you repeat now and then, not every day. Add one to today or to any
 * date, and see when you last did it.
 */
export function ListsView() {
  const { supabase, categories, today } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<ListTask[]>([]);
  const [lastDone, setLastDone] = useState<Record<string, ISODate>>({});
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [editing, setEditing] = useState<ListTask | null | undefined>(undefined); // undefined = closed, null = new
  const [deleting, setDeleting] = useState<ListTask | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [scheduling, setScheduling] = useState<ListTask | null>(null);
  const [history, setHistory] = useState<ListTask | null>(null);
  const [activeTab, setActiveTab] = useState<string>("all"); // "all", or a category id

  const load = useCallback(async () => {
    const [{ data, error }, done] = await Promise.all([
      supabase.from("list_tasks").select("*").order("title"),
      supabase
        .from("tasks")
        .select("list_task_id, scheduled_date")
        .eq("is_completed", true)
        .is("deleted_at", null)
        .not("list_task_id", "is", null)
        .not("scheduled_date", "is", null)
        .order("scheduled_date", { ascending: false }),
    ]);
    setLoading(false);
    if (error) {
      // 42P01 / PGRST205: the list_tasks table doesn't exist yet.
      if (error.code === "42P01" || error.code === "PGRST205") setSetupNeeded(true);
      else toast({ message: "Couldn't load your lists. Try refreshing.", tone: "error" });
      return;
    }
    setItems(data as ListTask[]);
    // Newest first, so the first row seen for a task is when it was last done.
    const latest: Record<string, ISODate> = {};
    for (const r of (done.data ?? []) as Array<{ list_task_id: string; scheduled_date: ISODate }>) {
      latest[r.list_task_id] ??= r.scheduled_date;
    }
    setLastDone(latest);
  }, [supabase, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (title: string, category_id: string | null): Promise<string | null> => {
    const { data, error } = editing
      ? await supabase.from("list_tasks").update({ title, category_id }).eq("id", editing.id).select().single()
      : await supabase.from("list_tasks").insert({ title, category_id }).select().single();
    if (error) {
      return error.code === "23505" ? "You already have a task with that name." : "Couldn't save the task. Try again.";
    }
    const saved = data as ListTask;
    setItems((xs) => sortByTitle([...xs.filter((x) => x.id !== saved.id), saved]));
    if (editing && (editing.title !== saved.title || editing.category_id !== saved.category_id)) {
      // Keep tasks added from it in step: today, upcoming and undated ones. Past days stay as they were.
      await supabase
        .from("tasks")
        .update({ title: saved.title, category_id: saved.category_id })
        .eq("list_task_id", saved.id)
        .is("deleted_at", null)
        .or(`scheduled_date.is.null,scheduled_date.gte.${today}`);
    }
    toast({ message: editing ? "Task updated" : `Added "${saved.title}"` });
    setEditing(undefined);
    return null;
  };

  /** Quick add from a section's "Add task" row. Returns false when it couldn't be saved. */
  const quickAdd = async (title: string, category_id: string | null) => {
    const { data, error } = await supabase.from("list_tasks").insert({ title, category_id }).select().single();
    if (error) {
      toast({
        message: error.code === "23505" ? `You already have a task called "${title}".` : "Couldn't save the task. Try again.",
        tone: "error",
      });
      return false;
    }
    setItems((xs) => sortByTitle([...xs, data as ListTask]));
    return true;
  };

  const addOnDate = async (t: ListTask, date: ISODate) => {
    const categoryId = t.category_id && categories.some((c) => c.id === t.category_id) ? t.category_id : null;
    const row = { title: t.title, scheduled_date: date, category_id: categoryId };
    let { error } = await supabase.from("tasks").insert({ ...row, list_task_id: t.id });
    // Before migration 0016 there's no list_task_id column: add the task without the link.
    if (error?.code === "PGRST204") ({ error } = await supabase.from("tasks").insert(row));
    if (error) {
      toast({ message: `Couldn't add it to ${date === today ? "today" : "that date"}. Try again.`, tone: "error" });
      return false;
    }
    toast({
      message: `Added "${t.title}" to ${date === today ? "today" : shortDateLabel(date, today)}`,
      action: { label: "View", onClick: () => router.push(date === today ? "/today" : `/today?date=${date}`) },
    });
    return true;
  };

  const remove = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    const { error } = await supabase.from("list_tasks").delete().eq("id", deleting.id);
    setDeleteBusy(false);
    if (error) {
      toast({ message: "Couldn't delete the task. Try again.", tone: "error" });
      return;
    }
    setItems((xs) => xs.filter((x) => x.id !== deleting.id));
    toast({ message: `Deleted "${deleting.title}". Tasks you already added from it stay.` });
    setDeleting(null);
  };

  // Tabs: All, then one per category that has tasks. If the open one empties out, fall back to All.
  const countIn = (id: string) => items.filter((i) => i.category_id === id).length;
  const activeGroup = categories.find((c) => c.id === activeTab && countIn(c.id) > 0) ?? null;
  const tab = activeGroup ? activeGroup.id : "all";
  const shown = activeGroup ? items.filter((i) => i.category_id === activeGroup.id) : items;

  // The All tab: one block per category in name order, then tasks without one.
  const allSections = useMemo(() => {
    const known = new Set(categories.map((c) => c.id));
    return [
      ...categories.map((c) => ({ id: c.id, name: c.name, color: c.color as CategoryColor | undefined, items: items.filter((i) => i.category_id === c.id) })),
      { id: "none", name: "No category", color: undefined as CategoryColor | undefined, items: items.filter((i) => !i.category_id || !known.has(i.category_id)) },
    ].filter((g) => g.items.length > 0);
  }, [categories, items]);

  /** One task row. */
  const renderTask = (t: ListTask) => {
    const category = categories.find((c) => c.id === t.category_id);
    const paint = category ? dotPaint(category.color) : null;
    return (
      <li key={t.id} className="group/task flex min-h-touch items-center gap-3">
        <span
          aria-hidden
          className={cn("size-3 shrink-0 rounded-full", paint ? paint.className : "border border-text-disabled")}
          style={paint?.style}
        />
        <button
          type="button"
          onClick={() => setHistory(t)}
          title="View its history"
          className="min-w-0 flex-1 truncate text-left text-body underline-offset-2 hover:underline"
        >
          {t.title}
        </button>
        {lastDone[t.id] && (
          <span className="hidden shrink-0 text-secondary text-text-secondary sm:inline">
            Last done {agoLabel(lastDone[t.id], today)}
          </span>
        )}
        <IconButton
          label="Add on a date"
          icon={<CalendarPlus className="size-4" />}
          onClick={() => setScheduling(t)}
          className="pointer-fine:opacity-0 pointer-fine:group-hover/task:opacity-100 pointer-fine:focus-visible:opacity-100"
        />
        <Menu
          items={[
            { label: "Add to today", icon: <CalendarPlus className="size-4" />, onSelect: () => void addOnDate(t, today) },
            { label: "Add on a date…", icon: <CalendarDays className="size-4" />, onSelect: () => setScheduling(t) },
            { label: "View history", icon: <History className="size-4" />, onSelect: () => setHistory(t) },
            { label: "Edit task", icon: <Pencil className="size-4" />, onSelect: () => setEditing(t) },
            { label: "Delete task", icon: <Trash2 className="size-4" />, destructive: true, onSelect: () => setDeleting(t) },
          ]}
          trigger={(p) => (
            <button
              {...p}
              type="button"
              aria-label={`Actions for "${t.title}"`}
              className="inline-flex size-9 items-center justify-center rounded-md text-text-secondary hover:bg-hover hover:text-text"
            >
              <Ellipsis className="size-4" aria-hidden />
            </button>
          )}
        />
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="Lists"
        subtitle="Tasks you do now and then, not every day. Add one to today or a date, and see when you last did it."
        actions={
          !setupNeeded && (
            <Button variant="primary" size="sm" onClick={() => setEditing(null)}>
              <Plus className="size-4" aria-hidden />
              New task
            </Button>
          )
        }
      />

      {loading ? (
        <TaskListSkeleton />
      ) : setupNeeded ? (
        <p role="alert" className="text-body text-text-secondary">
          Lists need a one-time database update. In Supabase, run{" "}
          <code className="text-text">supabase/migrations/0016_lists.sql</code> in the SQL Editor, then refresh.
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-8" />}
          title="No tasks yet"
          description="Save tasks you do now and then, like “Deep clean the fridge”. Add one to today in a tap and see when you last did it."
          action={
            <Button variant="primary" onClick={() => setEditing(null)}>
              Create a task
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <PillTabs
            label="Task categories"
            prefix="list"
            active={tab}
            onSelect={setActiveTab}
            tabs={[
              { id: "all", name: "All", count: items.length },
              ...categories
                .filter((c) => countIn(c.id) > 0)
                .map((c) => ({ id: c.id, name: c.name, count: countIn(c.id), color: c.color })),
            ]}
          />
          <section role="tabpanel" id={panelId("list", tab)} aria-labelledby={tabId("list", tab)} className="min-w-0">
            <h2 className="min-w-0 truncate text-subheading">{activeGroup ? activeGroup.name : "All tasks"}</h2>
            {activeGroup ? (
              <ul>{shown.map(renderTask)}</ul>
            ) : (
              allSections.map((g) => {
                const paint = g.color ? dotPaint(g.color) : null;
                return (
                  <div key={g.id} role="group" aria-label={g.name} className="mt-6 first:mt-2">
                    <h3
                      className={cn(
                        "flex items-center gap-2 text-subheading",
                        allSections.length === 1 && g.id === "none" && "sr-only",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn("size-2.5 shrink-0 rounded-full", paint ? paint.className : "border border-text-disabled")}
                        style={paint?.style}
                      />
                      <span className="truncate">{g.name}</span>
                      <span className="shrink-0 text-secondary font-normal text-text-secondary">{g.items.length}</span>
                    </h3>
                    <ul>{g.items.map(renderTask)}</ul>
                  </div>
                );
              })
            )}
            <AddTask onAdd={(title) => quickAdd(title, activeGroup?.id ?? null)} />
          </section>
        </div>
      )}

      <ListTaskFormDialog
        open={editing !== undefined}
        task={editing ?? null}
        categories={categories}
        defaultCategoryId={activeGroup?.id ?? null}
        onClose={() => setEditing(undefined)}
        onSave={save}
      />

      <RescheduleDialog
        open={scheduling !== null}
        current={today}
        today={today}
        title={scheduling ? `Add "${scheduling.title}" on a date` : "Add on a date"}
        verb="Add to"
        allowInbox={false}
        onClose={() => setScheduling(null)}
        onSave={async (date) => {
          if (scheduling && date && (await addOnDate(scheduling, date))) setScheduling(null);
        }}
      />

      <HistoryDialog task={history} today={today} onClose={() => setHistory(null)} />

      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete "${deleting?.title ?? ""}"?`}
        description="Tasks you already added from it are not deleted."
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" loading={deleteBusy} onClick={remove}>
              Delete task
            </Button>
          </>
        }
      />
    </>
  );
}

/** The dates a task was done, newest first. */
function HistoryDialog({ task, today, onClose }: { task: ListTask | null; today: ISODate; onClose: () => void }) {
  const { supabase } = useApp();
  const toast = useToast();
  const [dates, setDates] = useState<ISODate[] | null>(null);
  // Keep the last task shown so the title doesn't blank out while the dialog closes.
  const [shown, setShown] = useState<ListTask | null>(null);

  useEffect(() => {
    if (!task) return;
    setShown(task);
    setDates(null);
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("tasks")
        .select("scheduled_date")
        .eq("list_task_id", task.id)
        .eq("is_completed", true)
        .is("deleted_at", null)
        .not("scheduled_date", "is", null)
        .order("scheduled_date", { ascending: false })
        .limit(200);
      if (cancelled) return;
      if (error) {
        toast({ message: "Couldn't load the history. Try again.", tone: "error" });
        onClose();
        return;
      }
      setDates([...new Set((data as Array<{ scheduled_date: ISODate }>).map((r) => r.scheduled_date))]);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task, supabase]);

  return (
    <Dialog
      open={task !== null}
      onClose={onClose}
      title={shown ? `History: ${shown.title}` : "History"}
      description="When you did this task, most recent first."
      footer={<Button onClick={onClose}>Close</Button>}
    >
      {dates === null ? (
        <p className="text-secondary text-text-secondary">Loading…</p>
      ) : dates.length === 0 ? (
        <p className="text-secondary text-text-secondary">Not done yet. Tick it off on a day to start its history.</p>
      ) : (
        <ul className="max-h-72 overflow-y-auto">
          {dates.map((d) => (
            <li key={d} className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
              <span className="text-body">{formatDate(d, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</span>
              <span className="shrink-0 text-secondary text-text-secondary">{agoLabel(d, today)}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/** "Add task" under a section; turns into a field when clicked. Enter adds it and keeps the field open. */
function AddTask({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");

  const submit = async () => {
    const title = value.trim();
    if (!title) return;
    setValue("");
    if (!(await onAdd(title))) setValue(title);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-touch w-full items-center gap-2 rounded-md text-left text-body text-text-secondary hover:text-text"
      >
        <Plus className="size-4 shrink-0" aria-hidden />
        Add task
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex min-h-touch items-center"
    >
      <input
        autoFocus
        aria-label="New task"
        value={value}
        maxLength={500}
        placeholder="Task name, then Enter"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setValue("");
            setOpen(false);
          }
        }}
        onBlur={() => {
          void submit();
          setOpen(false);
        }}
        className="h-9 min-w-0 flex-1 rounded-md border border-border-strong bg-bg px-2 text-body focus:border-primary focus:outline-none"
      />
    </form>
  );
}
