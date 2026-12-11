"use client";

import { useRef, useState } from "react";
import { CalendarDays, CalendarPlus, ChartNoAxesColumn, Ellipsis, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CategoryFormDialog } from "@/components/categories/CategoryFormDialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { IconButton } from "@/components/ui/IconButton";
import { Menu } from "@/components/ui/Menu";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "@/lib/app-context";
import { dotPaint } from "@/lib/categories";
import { cn } from "@/lib/cn";
import type { Category, CategoryColor, Habit } from "@/lib/types";
import { RescheduleDialog } from "@/components/tasks/RescheduleDialog";
import { shortDateLabel, type ISODate } from "@/lib/dates";
import { HabitFormDialog } from "./HabitFormDialog";


const sortByTitle = (hs: Habit[]) => [...hs].sort((a, b) => a.title.localeCompare(b.title));

/**
 * Manage habits (reusable tasks you can add from the "/" menu) and the
 * groups they are organized into. Groups are the same categories your tasks
 * use; they show up here as vertical tabs.
 */
export function HabitsView() {
  const { supabase, categories, setCategories, habits, setHabits, today } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<Habit | null | undefined>(undefined); // undefined = closed, null = new
  const [deleting, setDeleting] = useState<Habit | null>(null);
  const [scheduling, setScheduling] = useState<Habit | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null | undefined>(undefined); // undefined = closed, null = new
  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [categoryDeleteBusy, setCategoryDeleteBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<string>(ALL); // ALL, or a category id

  const saveCategory = async (name: string, color: CategoryColor): Promise<string | null> => {
    const req = editingCategory
      ? supabase.from("categories").update({ name, color }).eq("id", editingCategory.id).select().single()
      : supabase.from("categories").insert({ name, color }).select().single();
    const { data, error } = await req;
    if (error) {
      return error.code === "23505" ? "You already have a group with that name." : error.code === "23514" ? "Custom colors need a one-time database update (migration 0008). Pick a preset for now." : "Couldn't save the group. Try again.";
    }
    const saved = data as Category;
    setCategories([...categories.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
    toast({ message: editingCategory ? "Group updated" : `Created "${saved.name}"` });
    if (!editingCategory) setActiveTab(saved.id); // a new group opens on its own tab
    setEditingCategory(undefined);
    return null;
  };

  const deleteCategory = async () => {
    if (!deletingCategory) return;
    const gone = deletingCategory;
    setCategoryDeleteBusy(true);
    const { error } = await supabase.from("categories").delete().eq("id", gone.id);
    setCategoryDeleteBusy(false);
    if (error) {
      toast({ message: "Couldn't delete the group. Try again.", tone: "error" });
      return;
    }
    setCategories(categories.filter((c) => c.id !== gone.id));
    setHabits(habits.map((h) => (h.category_id === gone.id ? { ...h, category_id: null } : h)));
    if (activeTab === gone.id) setActiveTab(ALL);
    toast({ message: `Deleted "${gone.name}". Its habits and tasks are now ungrouped.` });
    setDeletingCategory(null);
  };

  const saveHabit = async (title: string, color: CategoryColor | null, category_id: string | null): Promise<string | null> => {
    const write = (row: Record<string, unknown>) =>
      editing
        ? supabase.from("habits").update(row).eq("id", editing.id).select().single()
        : supabase.from("habits").insert(row).select().single();
    let { data, error } = await write({ title, category_id, color });
    // Before migration 0015 there's no color column: save the habit without it.
    let colorSkipped = false;
    if (error?.code === "PGRST204") {
      colorSkipped = true;
      ({ data, error } = await write({ title, category_id }));
    }
    if (error) {
      return error.code === "23505"
        ? "You already have a habit with that name."
        : "Couldn't save the habit. Try again.";
    }
    const saved = data as Habit;
    setHabits(sortByTitle([...habits.filter((h) => h.id !== saved.id), saved]));
    let synced = 0;
    if (editing && (editing.title !== saved.title || editing.category_id !== saved.category_id)) {
      // Keep tasks added from this habit in step: today, upcoming and undated ones.
      // Past days stay as they were.
      const { data: rows } = await supabase
        .from("tasks")
        .update({ title: saved.title, category_id: saved.category_id })
        .eq("habit_id", saved.id)
        .is("deleted_at", null)
        .or(`scheduled_date.is.null,scheduled_date.gte.${today}`)
        .select("id");
      synced = rows?.length ?? 0;
    }
    if (colorSkipped) {
      toast({ message: "Saved without the color. Run migration 0015 in Supabase to turn on habit colors.", tone: "error" });
    } else toast({
      message: editing
        ? synced > 0
          ? `Habit updated, along with ${synced} ${synced === 1 ? "task" : "tasks"} from it`
          : "Habit updated"
        : `Created "${saved.title}"`,
    });
    setEditing(undefined);
    return null;
  };

  // Tabs: All, then one per group. Habits without a group only show under All.
  // A group with no habits has no tab. If the open one empties out, fall back to All.
  const countIn = (id: string) => habits.filter((h) => h.category_id === id).length;
  const activeGroup = categories.find((c) => c.id === activeTab && countIn(c.id) > 0) ?? null;
  const tab = activeGroup ? activeGroup.id : ALL;
  const shown = activeGroup ? habits.filter((h) => h.category_id === activeGroup.id) : habits;

  // The All tab: one block per group in name order, then habits without a group.
  const allSections = [
    ...categories.map((c) => ({ id: c.id, name: c.name, color: c.color as CategoryColor | undefined, habits: habits.filter((h) => h.category_id === c.id) })),
    {
      id: "none",
      name: "No group",
      color: undefined as CategoryColor | undefined,
      habits: habits.filter((h) => !h.category_id || !categories.some((c) => c.id === h.category_id)),
    },
  ].filter((g) => g.habits.length > 0);

  /** A habit's place on the overview page. */
  const overviewHref = (h: Habit) => `/habits/overview#habit-${h.id}`;

  /** Quick add from a category's "Add habit" row. Returns false when it couldn't be saved. */
  const createHabit = async (title: string, category_id: string | null) => {
    const { data, error } = await supabase.from("habits").insert({ title, category_id }).select().single();
    if (error) {
      toast({
        message: error.code === "23505" ? `You already have a habit called "${title}".` : "Couldn't save the habit. Try again.",
        tone: "error",
      });
      return false;
    }
    setHabits(sortByTitle([...habits, data as Habit]));
    return true;
  };

  /** Adds the habit as a task on today's list. */
  /** Adds a task from the habit on a date. Returns false when it couldn't be saved. */
  const addOnDate = async (h: Habit, date: ISODate) => {
    const categoryId = h.category_id && categories.some((c) => c.id === h.category_id) ? h.category_id : null;
    const row = { title: h.title, scheduled_date: date, category_id: categoryId };
    let { error } = await supabase.from("tasks").insert({ ...row, habit_id: h.id });
    // Before migration 0009 there's no habit_id column: add the task without the link.
    if (error?.code === "PGRST204") ({ error } = await supabase.from("tasks").insert(row));
    if (error) {
      toast({ message: `Couldn't add it to ${date === today ? "today" : "that date"}. Try again.`, tone: "error" });
      return false;
    }
    const href = date === today ? "/today" : `/today?date=${date}`;
    toast({
      message: `Added "${h.title}" to ${date === today ? "today" : shortDateLabel(date, today)}`,
      action: { label: "View", onClick: () => router.push(href) },
    });
    return true;
  };

  const deleteHabit = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    const { error } = await supabase.from("habits").delete().eq("id", deleting.id);
    setDeleteBusy(false);
    if (error) {
      toast({ message: "Couldn't delete the habit. Try again.", tone: "error" });
      return;
    }
    setHabits(habits.filter((h) => h.id !== deleting.id));
    toast({ message: `Deleted "${deleting.title}". Tasks you added from it stay.` });
    setDeleting(null);
  };

  /** One habit row. */
  const renderHabit = (h: Habit) => {
        const group = categories.find((c) => c.id === h.category_id);
        const dot = h.color ?? group?.color;
        const paint = dot ? dotPaint(dot) : null;
        return (
          <li key={h.id} className="group/habit flex min-h-touch items-center gap-3">
            <span
              aria-hidden
              className={cn("size-3 shrink-0 rounded-full", paint ? paint.className : "border border-text-disabled")}
              style={paint?.style}
            />
            <Link
              href={overviewHref(h)}
              title="View its history"
              className="min-w-0 flex-1 truncate text-body underline-offset-2 hover:underline"
            >
              {h.title}
            </Link>
            <IconButton
              label="Add on a date"
              icon={<CalendarPlus className="size-4" />}
              onClick={() => setScheduling(h)}
              className="pointer-fine:opacity-0 pointer-fine:group-hover/habit:opacity-100 pointer-fine:focus-visible:opacity-100"
            />
            <Menu
              items={[
                { label: "Add to today", icon: <CalendarPlus className="size-4" />, onSelect: () => void addOnDate(h, today) },
                { label: "Add on a date…", icon: <CalendarDays className="size-4" />, onSelect: () => setScheduling(h) },
                { label: "View history", icon: <ChartNoAxesColumn className="size-4" />, onSelect: () => router.push(overviewHref(h)) },
                { label: "Edit habit", icon: <Pencil className="size-4" />, onSelect: () => setEditing(h) },
                { label: "Delete habit", icon: <Trash2 className="size-4" />, destructive: true, onSelect: () => setDeleting(h) },
              ]}
              trigger={(p) => (
                <button
                  {...p}
                  type="button"
                  aria-label={`Actions for habit "${h.title}"`}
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
        title="Habits"
        actions={
          <>
            <Link
              href="/habits/overview"
              className="inline-flex h-8 items-center gap-2 rounded-md border border-border-strong bg-bg px-3 text-secondary font-medium whitespace-nowrap hover:bg-hover"
            >
              <ChartNoAxesColumn className="size-4" aria-hidden />
              <span className="max-sm:sr-only">View overview</span>
            </Link>
            <Button variant="primary" size="sm" onClick={() => setEditing(null)}>
              <Plus className="size-4" aria-hidden />
              New habit
            </Button>
          </>
        }
      />

      {habits.length === 0 && categories.length === 0 ? (
        <EmptyState
          icon={<Repeat className="size-8" />}
          title="No habits yet"
          description="Save tasks you repeat, like “Walk the dog”. When adding a task, type / and pick one to add it in a tap."
          action={
            <Button variant="primary" onClick={() => setEditing(null)}>
              Create a habit
            </Button>
          }
        />
      ) : (
        <>
          <p className="mb-4 text-secondary text-text-secondary">
            When adding a task, type / and the first letters of a habit to add it in one step.
          </p>
          <div className="space-y-4">
            <HabitTabs
              active={tab}
              onSelect={setActiveTab}
              tabs={[
                { id: ALL, name: "All", count: habits.length },
                ...categories
                  .filter((c) => countIn(c.id) > 0)
                  .map((c) => ({ id: c.id, name: c.name, count: countIn(c.id), color: c.color })),
              ]}
            />
            <section
              role="tabpanel"
              id={panelId(tab)}
              aria-labelledby={tabId(tab)}
              className="min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="min-w-0 truncate text-subheading">{activeGroup ? activeGroup.name : "All habits"}</h2>
                {activeGroup && (
                  <Menu
                    items={[
                      { label: "Edit name and color", icon: <Pencil className="size-4" />, onSelect: () => setEditingCategory(activeGroup) },
                      { label: "Delete group", icon: <Trash2 className="size-4" />, destructive: true, onSelect: () => setDeletingCategory(activeGroup) },
                    ]}
                    trigger={(p) => (
                      <button
                        {...p}
                        type="button"
                        aria-label={`Actions for group "${activeGroup.name}"`}
                        className="inline-flex size-9 items-center justify-center rounded-md text-text-secondary hover:bg-hover hover:text-text"
                      >
                        <Ellipsis className="size-4" aria-hidden />
                      </button>
                    )}
                  />
                )}
              </div>
              {shown.length === 0 && (
                <p className="py-1.5 text-secondary text-text-secondary">
                  {activeGroup ? "No habits in this group yet" : "No habits yet"}
                </p>
              )}
              {activeGroup ? (
                <ul>{shown.map(renderHabit)}</ul>
              ) : (
                // All: arranged by group, then habits without one.
                allSections.map((g) => {
                  const paint = g.color ? dotPaint(g.color) : null;
                  return (
                    <div key={g.id} role="group" aria-label={g.name} className="mt-3 first:mt-1">
                      <h3 className={cn("flex items-center gap-2 text-label text-text-secondary", allSections.length === 1 && g.id === "none" && "sr-only")}>
                        <span
                          aria-hidden
                          className={cn("size-2 shrink-0 rounded-full", paint ? paint.className : "border border-text-disabled")}
                          style={paint?.style}
                        />
                        <span className="truncate">{g.name}</span>
                        <span className="font-normal">{g.habits.length}</span>
                      </h3>
                      <ul>{g.habits.map(renderHabit)}</ul>
                    </div>
                  );
                })
              )}
              <AddHabit onAdd={(title) => createHabit(title, activeGroup?.id ?? null)} />
            </section>
          </div>
        </>
      )}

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

      <CategoryFormDialog
        open={editingCategory !== undefined}
        category={editingCategory ?? null}
        onClose={() => setEditingCategory(undefined)}
        onSave={saveCategory}
        noun="group"
      />

      <Dialog
        open={deletingCategory !== null}
        onClose={() => setDeletingCategory(null)}
        title={`Delete "${deletingCategory?.name ?? ""}"?`}
        description="Its habits and tasks become ungrouped. Nothing is deleted."
        footer={
          <>
            <Button onClick={() => setDeletingCategory(null)}>Cancel</Button>
            <Button variant="danger" loading={categoryDeleteBusy} onClick={deleteCategory}>
              Delete group
            </Button>
          </>
        }
      />

      <HabitFormDialog
        open={editing !== undefined}
        habit={editing ?? null}
        categories={categories}
        defaultCategoryId={activeGroup?.id ?? null}
        onClose={() => setEditing(undefined)}
        onSave={saveHabit}
      />

      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete "${deleting?.title ?? ""}"?`}
        description="It will no longer show in the / menu. Tasks you already added from it are not deleted."
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="danger" loading={deleteBusy} onClick={deleteHabit}>
              Delete habit
            </Button>
          </>
        }
      />
    </>
  );
}

/** "Add habit" at the end of an open category; turns into a field when clicked. */
function AddHabit({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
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
        className={cn(
          "flex min-h-touch w-full items-center gap-3 rounded-md text-left text-body text-text-secondary hover:text-text",
        )}
      >
        <Plus className="size-4 shrink-0" aria-hidden />
        Add habit
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex min-h-touch items-center gap-3"
    >
      <Repeat className="size-4 shrink-0 text-text-secondary" aria-hidden />
      <input
        autoFocus
        aria-label="New habit"
        value={value}
        maxLength={500}
        placeholder="Habit name, then Enter"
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

const ALL = "all";
const tabId = (id: string) => `habit-tab-${id}`;
const panelId = (id: string) => `habit-panel-${id}`;

type TabItem = { id: string; name: string; count: number; color?: CategoryColor };

/**
 * Pill tabs in a row: All, then one per group. The row scrolls sideways when
 * there are more groups than fit.
 */
function HabitTabs({ tabs, active, onSelect }: { tabs: TabItem[]; active: string; onSelect: (id: string) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Arrow keys move between tabs; only the selected one is in the tab order.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    const i = tabs.findIndex((t) => t.id === active);
    let next = keys[e.key] !== undefined ? (i + keys[e.key] + tabs.length) % tabs.length : -1;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onSelect(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Habit groups"
      onKeyDown={onKeyDown}
      className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => {
        const selected = t.id === active;
        const paint = t.color ? dotPaint(t.color) : null;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={tabId(t.id)}
            aria-selected={selected}
            aria-controls={panelId(t.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(t.id)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-secondary font-medium",
              selected
                ? "border-primary bg-primary text-on-primary"
                : "border-border bg-bg text-text-secondary hover:bg-hover hover:text-text",
            )}
          >
            {paint && <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", paint.className)} style={paint.style} />}
            {t.name}
            <span className={cn("font-normal", selected ? "opacity-70" : "text-text-disabled")}>{t.count}</span>
          </button>
        );
      })}
    </div>
  );
}
