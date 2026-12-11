"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { cn } from "@/lib/cn";
import { tonePaint } from "@/lib/categories";
import { addDays, formatDate, type ISODate } from "@/lib/dates";
import { formatTimeOfDay } from "@/lib/time";
import { useApp } from "@/lib/app-context";
import { TaskCheck } from "@/components/ui/TaskCheck";
import { CategoryBadge } from "@/components/ui/CategoryBadge";
import { GoogleIndicator } from "@/components/ui/GoogleMark";
import { SlashMenu, useSlashMenu, type SlashOption } from "@/components/ui/SlashMenu";
import type { Task } from "@/lib/types";
import type { TaskActions } from "@/lib/use-tasks";

/**
 * The whole week side by side: one column per day with its tasks.
 * Tick tasks off right here; click a day's heading to open that day and add or edit tasks.
 * When the screen is too narrow for seven readable columns (phones, tablets),
 * the week scrolls sideways and starts at today.
 */
export function WeekBoard({
  weekStart,
  today,
  tasks,
  actions,
  onOpenDay,
  onPrev,
  onNext,
}: {
  weekStart: ISODate;
  today: ISODate;
  tasks: Task[];
  actions: TaskActions;
  onOpenDay: (d: ISODate) => void;
  /** Previous / next week arrows at the ends of the day headings (wide screens only). */
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const { categories } = useApp();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const scroller = useRef<HTMLDivElement>(null);

  // On a narrow screen, bring today's column into view when the week opens.
  useEffect(() => {
    const el = scroller.current;
    const col = el?.querySelector<HTMLElement>("[aria-current=date]")?.closest("section");
    if (!el || !col || el.scrollWidth <= el.clientWidth) return;
    const pad = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
    el.scrollLeft += col.getBoundingClientRect().left - el.getBoundingClientRect().left - pad;
  }, [weekStart]);

  const arrow =
    "absolute top-0 hidden size-touch items-center justify-center rounded-md text-text-secondary hover:bg-hover hover:text-text lg:inline-flex";

  return (
    <div className="relative">
    {onPrev && (
      <button type="button" onClick={onPrev} aria-label="Previous week" className={cn(arrow, "left-0")}>
        <ChevronLeft className="size-5" aria-hidden />
      </button>
    )}
    {onNext && (
      <button type="button" onClick={onNext} aria-label="Next week" className={cn(arrow, "right-0")}>
        <ChevronRight className="size-5" aria-hidden />
      </button>
    )}
    <div
      ref={scroller}
      className="-mx-4 mb-6 snap-x scroll-px-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:overflow-visible lg:px-0 lg:pb-0"
    >
      <div className="grid grid-cols-[repeat(7,minmax(8.5rem,1fr))] gap-2 lg:grid-cols-7">
        {days.map((d, i) => {
          const isToday = d === today;
          const list = tasks.filter((t) => t.scheduled_date === d);
          const ordered = [...list.filter((t) => !t.is_completed), ...list.filter((t) => t.is_completed)];
          return (
            <section
              key={d}
              aria-label={formatDate(d, { weekday: "long", day: "numeric", month: "long" })}
              className="group/day min-h-48 min-w-0 snap-start"
            >
              <button
                type="button"
                onClick={() => onOpenDay(d)}
                aria-current={isToday ? "date" : undefined}
                className={cn(
                  "flex w-full min-h-touch flex-col items-center justify-center rounded-md hover:bg-hover",
                  d < today ? "text-text-disabled" : "text-text",
                )}
              >
                <span className={cn("text-label uppercase", isToday && "font-semibold")}>
                  {formatDate(d, { weekday: "short" })}
                </span>
                <span
                  className={cn(
                    "inline-flex min-w-6 items-center justify-center rounded-sm px-1 text-body",
                    isToday && "bg-primary font-semibold text-on-primary",
                  )}
                >
                  {formatDate(d, { day: "numeric" })}
                </span>
              </button>

              <ul className="mt-2 flex flex-col gap-1">
                {ordered.map((t) => {
                  const c = categories.find((cat) => cat.id === t.category_id);
                                    return (
                    <li
                      key={t.id}
                      className={cn("flex items-start gap-1.5 rounded-md p-1.5", c ? "tone-chip" : "bg-surface")}
                      style={c ? tonePaint(c.color) : undefined}
                    >
                      <TaskCheck
                        checked={t.is_completed}
                        onChange={(v) => void actions.update(t, { is_completed: v })}
                        label={t.title}
                        size="sm"
                        tinted={!!c}
                      />
                      <button
                        type="button"
                        onClick={() => onOpenDay(d)}
                        className={cn(
                          "min-w-0 flex-1 text-left text-secondary break-words",
                          t.is_completed
                            ? cn(c ? "opacity-60" : "text-text-disabled", d >= today && "line-through")
                            : !c && "text-text",
                        )}
                      >
                        {t.source === "google" && <GoogleIndicator className="mr-1 align-[-1px]" />}
                        {t.start_time && <span className="font-medium tabular-nums">{formatTimeOfDay(t.start_time)} </span>}
                        {t.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <AddTask
                alignRight={i >= 4}
                onAdd={(title, categoryId, habitId) => actions.create(title, d, categoryId, null, habitId ?? null)}
              />
            </section>
          );
        })}
      </div>
    </div>
    </div>
  );
}

/** "Add task" under a day's tasks: shows on hover (always on touch), turns into a field when clicked. */
/** Small add field for one day. Type "/" to pick a habit, category or saved task. */
function AddTask({
  onAdd,
  alignRight,
}: {
  onAdd: (title: string, categoryId: string | null, habitId?: string) => void | Promise<void>;
  /** Open the "/" menu towards the left (for the last columns). */
  alignRight: boolean;
}) {
  const { categories, habits, loadSuggestions } = useApp();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const slash = useSlashMenu({ value, categories, habits, loadSuggestions });
  const category = categories.find((c) => c.id === categoryId);
  const known = (id: string | null) => (id && categories.some((c) => c.id === id) ? id : null);

  const submit = () => {
    const title = value.replace(/^\//, "").trim();
    if (title) void onAdd(title, categoryId);
    setValue("");
    setCategoryId(null);
  };

  const pick = (o: SlashOption) => {
    if (o.kind === "habit") {
      void onAdd(o.habit.title, known(o.habit.category_id), o.habit.id);
      setValue("");
      setCategoryId(null);
    } else if (o.kind === "category") {
      setCategoryId(o.category.id);
      setValue("");
    } else {
      setValue(o.task.title);
      setCategoryId(known(o.task.category_id));
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "mt-1 flex w-full items-center gap-1.5 rounded-md p-1.5 text-secondary text-text-secondary hover:bg-hover hover:text-text",
          "pointer-fine:opacity-0 pointer-fine:group-hover/day:opacity-100 pointer-fine:focus-visible:opacity-100",
        )}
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
        submit();
      }}
      className="relative mt-1"
    >
      {category && <CategoryBadge name={category.name} color={category.color} className="mb-1" />}
      <input
        autoFocus
        {...slash.inputProps}
        aria-label="New task"
        value={value}
        maxLength={500}
        placeholder="Task name, or /"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (slash.onArrowKey(e)) return;
          if (e.key === "Enter" && slash.activeOption) {
            e.preventDefault();
            pick(slash.activeOption);
          } else if (e.key === "Escape") {
            e.preventDefault();
            if (slash.open) return setValue(value.slice(1));
            setValue("");
            setCategoryId(null);
            setOpen(false);
          }
        }}
        onBlur={() => {
          submit();
          setOpen(false);
        }}
        className="w-full rounded-md border border-border-strong bg-bg p-1.5 text-secondary focus:border-primary focus:outline-none"
      />
      <SlashMenu
        {...slash.menuProps}
        onPick={pick}
        emptyHint={(text) => `Nothing matches. Press Enter to add “${text}”.`}
        position={alignRight ? "right-0 w-72" : "left-0 w-72"}
      />
    </form>
  );
}
