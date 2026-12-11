"use client";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useApp } from "@/lib/app-context";
import { shortDateLabel } from "@/lib/dates";
import type { Task } from "@/lib/types";

/** Read-only details for a task: when it is scheduled, created and completed. */
export function TaskInfoDialog({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { profile, categories, today } = useApp();

  const stamp = (iso: string) =>
    new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: profile.timezone,
    }).format(new Date(iso));

  const group = task ? categories.find((c) => c.id === task.category_id) : undefined;
  const rows: Array<[string, string]> = task
    ? [
        ["Scheduled", task.scheduled_date ? shortDateLabel(task.scheduled_date, today) : "Undated"],
        ...(group ? ([["Group", group.name]] as Array<[string, string]>) : []),
        ["Created", stamp(task.created_at)],
        ...(task.is_completed && task.completed_at ? ([["Completed", stamp(task.completed_at)]] as Array<[string, string]>) : []),
      ]
    : [];

  return (
    <Dialog
      open={task !== null}
      onClose={onClose}
      title={task?.title ?? "Task info"}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-text-secondary">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
