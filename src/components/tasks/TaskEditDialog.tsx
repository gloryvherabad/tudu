"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { useApp } from "@/lib/app-context";
import { isValidISODate } from "@/lib/dates";
import type { Task } from "@/lib/types";
import type { TaskPatch } from "@/lib/use-tasks";

const inputClass =
  "mt-1 h-10 w-full rounded-md border border-border-strong bg-bg px-3 text-body focus:border-primary focus:outline-none";
const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/** Edit or delete one task: title, day, time and category. */
export function TaskEditDialog({
  task,
  onClose,
  onSave,
  onDelete,
}: {
  task: Task | null;
  onClose: () => void;
  onSave: (patch: TaskPatch) => Promise<boolean>;
  onDelete: () => void;
}) {
  const { categories } = useApp();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ids = { title: useId(), date: useId(), start: useId(), category: useId() };

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setDate(task.scheduled_date ?? "");
    setStart(hhmm(task.start_time));
    setCategoryId(task.category_id ?? "");
    setError(null);
  }, [task]);

  const save = async () => {
    if (!task) return;
    if (!title.trim()) return setError("Give the task a title.");
    if (date && !isValidISODate(date)) return setError("Pick a valid date.");
    const ok = await onSave({
      title: title.trim(),
      scheduled_date: date || null,
      start_time: start || null,
      category_id: categoryId || null,
    });
    if (ok) onClose();
  };

  return (
    <Dialog
      open={task !== null}
      onClose={onClose}
      title="Edit task"
      footer={
        <>
          <Button
            variant="ghost"
            className="mr-auto !text-error"
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            Delete task
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()}>
            Save changes
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="flex flex-col gap-4"
      >
        <div>
          <label htmlFor={ids.title} className="block text-label text-text-secondary">
            Title
          </label>
          <input
            id={ids.title}
            value={title}
            maxLength={500}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            className={inputClass}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={ids.date} className="block text-label text-text-secondary">
              Date
            </label>
            <input id={ids.date} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor={ids.start} className="block text-label text-text-secondary">
              Time
            </label>
            <input id={ids.start} type="time" value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
          </div>
        </div>
        <div>
          <label htmlFor={ids.category} className="block text-label text-text-secondary">
            Category
          </label>
          <select id={ids.category} value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {error && (
          <p role="alert" className="text-secondary text-error">
            {error}
          </p>
        )}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Dialog>
  );
}
