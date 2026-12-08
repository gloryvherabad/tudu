"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { HabitOverview } from "@/components/habits/HabitOverview";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { useApp } from "@/lib/app-context";

/** Every habit's history, one heatmap each, in the same order as the Habits page. */
export function HabitOverviewView() {
  const { categories, habits } = useApp();
  const ordered = [
    ...categories.flatMap((c) => habits.filter((h) => h.category_id === c.id)),
    ...habits.filter((h) => !h.category_id || !categories.some((c) => c.id === h.category_id)),
  ];

  return (
    <>
      <Link href="/habits" className="mb-4 inline-flex items-center gap-1 text-secondary text-text-secondary hover:text-text">
        <ChevronLeft className="size-4" aria-hidden />
        Habits
      </Link>
      <PageHeader title="Habit Overview" />
      {ordered.length === 0 ? (
        <EmptyState title="No habits yet" description="Add a habit on the Habits page to see its history here." />
      ) : (
        ordered.map((h) => (
          <section
            key={h.id}
            id={`habit-${h.id}`}
            aria-label={h.title}
            className="scroll-mt-6 border-b border-border py-6 first:pt-0 last:border-b-0"
          >
            <HabitOverview habit={h} heading={<h2 className="min-w-0 truncate text-subheading">{h.title}</h2>} />
          </section>
        ))
      )}
    </>
  );
}
