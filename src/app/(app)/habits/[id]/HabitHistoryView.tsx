"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { MonthHeatmap, MonthHeatmapLarge } from "@/components/habits/HabitHeatmap";
import { IconButton } from "@/components/ui/IconButton";
import { useApp } from "@/lib/app-context";
import { cn } from "@/lib/cn";
import { addMonths, endOfMonth, formatDate, startOfMonth, type ISODate } from "@/lib/dates";
import { useHabitHistory } from "@/lib/use-habit-history";

type View = "year" | "month";

/** A habit's daily history as a heatmap. Tap a day to mark or unmark it. */
export function HabitHistoryView({ id }: { id: string }) {
  const { habits, categories, today, profile } = useApp();
  const habit = habits.find((h) => h.id === id);
  const category = categories.find((c) => c.id === habit?.category_id);
  const [view, setView] = useState<View>("year");
  const [month, setMonth] = useState<ISODate>(startOfMonth(today));
  const year = month.slice(0, 4);

  const from = view === "year" ? `${year}-01-01` : month;
  const to = view === "year" ? `${year}-12-31` : endOfMonth(month);
  const { done, loading, toggle } = useHabitHistory(habit, from, to);

  const back = (
    <Link href="/habits" className="mb-4 inline-flex items-center gap-1 text-secondary text-text-secondary hover:text-text">
      <ChevronLeft className="size-4" aria-hidden />
      Habits
    </Link>
  );

  if (!habit) {
    return (
      <>
        {back}
        <p className="text-body text-text-secondary">This habit doesn&apos;t exist or was deleted.</p>
      </>
    );
  }

  const step = (dir: 1 | -1) => setMonth(addMonths(month, view === "year" ? dir * 12 : dir));
  const label = view === "year" ? year : formatDate(month, { month: "long", year: "numeric" });
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`);

  return (
    <>
      {back}
      <div
        className="habit-heat"
        data-neutral={category ? undefined : ""}
        style={{ "--accent": category?.color.startsWith("#") ? category.color : `var(--color-cat-${category?.color})` } as React.CSSProperties}
      >
        <div className="mb-5 flex items-center gap-2.5">
          <span className="habit-done inline-flex size-7 shrink-0 items-center justify-center rounded-full" aria-hidden>
            <Check className="size-4" strokeWidth={3} />
          </span>
          <h1 className="min-w-0 truncate text-heading">{habit.title}</h1>
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="History view" className="flex rounded-md border border-border p-0.5">
            {(["year", "month"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "h-8 rounded-sm px-3 text-secondary font-medium",
                  view === v ? "bg-primary text-on-primary" : "text-text-secondary hover:bg-hover hover:text-text",
                )}
              >
                {v === "year" ? "Year" : "Month"}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <IconButton label={view === "year" ? "Previous year" : "Previous month"} icon={<ChevronLeft className="size-4" />} onClick={() => step(-1)} />
            <span className="min-w-28 text-center text-subheading tabular-nums" aria-live="polite">
              {label}
            </span>
            <IconButton label={view === "year" ? "Next year" : "Next month"} icon={<ChevronRight className="size-4" />} onClick={() => step(1)} />
          </div>
        </div>

        <div aria-busy={loading} className={cn("transition-opacity duration-150", loading && "opacity-50")}>
          {view === "year" ? (
            <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
              {months.map((m) => (
                <MonthHeatmap
                  key={m}
                  month={m}
                  today={today}
                  weekStartsOn={profile.week_starts_on}
                  done={done}
                  onToggle={(d) => void toggle(d)}
                  onOpen={() => {
                    setMonth(m);
                    setView("month");
                  }}
                />
              ))}
            </div>
          ) : (
            <MonthHeatmapLarge
              month={month}
              today={today}
              weekStartsOn={profile.week_starts_on}
              done={done}
              onToggle={(d) => void toggle(d)}
            />
          )}
        </div>
      </div>
    </>
  );
}
