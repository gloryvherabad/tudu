"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "./app-context";
import type { ISODate } from "./dates";
import type { Habit } from "./types";

type Row = { id: string; scheduled_date: ISODate; is_completed: boolean };
type Supabase = ReturnType<typeof useApp>["supabase"];

/** Escape characters that have a special meaning in ILIKE patterns. */
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * A habit's tasks between two dates: those added from the habit, and those
 * typed by hand with its name. null when they couldn't be loaded.
 */
async function fetchHabitRows(supabase: Supabase, habit: Habit, from: ISODate, to: ISODate): Promise<Row[] | null> {
  const base = () =>
    supabase
      .from("tasks")
      .select("id, scheduled_date, is_completed")
      .is("deleted_at", null)
      .gte("scheduled_date", from)
      .lte("scheduled_date", to);
  const [linked, sameName] = await Promise.all([
    base().eq("habit_id", habit.id),
    base().is("habit_id", null).ilike("title", escapeLike(habit.title.trim())),
  ]);
  // 42703: no habit_id column yet (before migration 0009): match by name only.
  const noLink = linked.error?.code === "42703";
  const byName = noLink ? await base().ilike("title", escapeLike(habit.title.trim())) : sameName;
  if ((linked.error && !noLink) || byName.error) return null;
  const all = [...((noLink ? [] : linked.data) ?? []), ...(byName.data ?? [])] as Row[];
  return [...new Map(all.map((r) => [r.id, r])).values()];
}

/**
 * How many of a group's habits were done on each day between two dates
 * (read-only; used for a category's heatmap).
 */
export function useHabitsHistory(habits: Habit[], from: ISODate, to: ISODate) {
  const { supabase } = useApp();
  const toast = useToast();
  const [counts, setCounts] = useState(new Map<ISODate, number>());
  const [loading, setLoading] = useState(true);
  const key = habits.map((h) => `${h.id}:${h.title}`).join("|");

  const load = useCallback(async () => {
    const results = await Promise.all(habits.map((h) => fetchHabitRows(supabase, h, from, to)));
    setLoading(false);
    if (results.some((r) => r === null)) {
      toast({ message: "Couldn't load the habit history. Try refreshing.", tone: "error" });
      return;
    }
    const next = new Map<ISODate, number>();
    for (const rows of results as Row[][]) {
      // Each habit counts once per day, however many of its tasks were done.
      for (const d of new Set(rows.filter((r) => r.is_completed).map((r) => r.scheduled_date))) {
        next.set(d, (next.get(d) ?? 0) + 1);
      }
    }
    setCounts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, toast, key, from, to]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  return { counts, loading };
}

/**
 * A habit's completions between two dates, read from its tasks: a day is done
 * when a task added from the habit (or with the same name) was completed that day.
 * `toggle` marks or unmarks a day by completing or un-completing that task,
 * adding one when the day has none.
 */
export function useHabitHistory(habit: Habit | undefined, from: ISODate, to: ISODate) {
  const { supabase, categories } = useApp();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const busy = useRef(new Set<ISODate>());

  const load = useCallback(async () => {
    if (!habit) return;
    const rows = await fetchHabitRows(supabase, habit, from, to);
    setLoading(false);
    if (!rows) {
      toast({ message: "Couldn't load this habit's history. Try refreshing.", tone: "error" });
      return;
    }
    setRows(rows);
  }, [supabase, toast, habit, from, to]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const done = new Set(rows.filter((r) => r.is_completed).map((r) => r.scheduled_date));

  const toggle = async (date: ISODate) => {
    if (!habit || busy.current.has(date)) return;
    busy.current.add(date);
    const onDay = rows.filter((r) => r.scheduled_date === date);
    const before = rows;
    let error: { code?: string } | null = null;

    if (onDay.some((r) => r.is_completed)) {
      // Unmark: every completed task for the habit that day becomes not done.
      const ids = onDay.filter((r) => r.is_completed).map((r) => r.id);
      setRows((rs) => rs.map((r) => (ids.includes(r.id) ? { ...r, is_completed: false } : r)));
      ({ error } = await supabase.from("tasks").update({ is_completed: false }).in("id", ids));
    } else if (onDay.length > 0) {
      const id = onDay[0].id;
      setRows((rs) => rs.map((r) => (r.id === id ? { ...r, is_completed: true } : r)));
      ({ error } = await supabase.from("tasks").update({ is_completed: true }).eq("id", id));
    } else {
      const tempId = `temp-${date}`;
      setRows((rs) => [...rs, { id: tempId, scheduled_date: date, is_completed: true }]);
      const row = {
        title: habit.title,
        scheduled_date: date,
        is_completed: true,
        category_id: categories.some((c) => c.id === habit.category_id) ? habit.category_id : null,
      };
      let res = await supabase.from("tasks").insert({ ...row, habit_id: habit.id }).select("id, scheduled_date, is_completed").single();
      // Before migration 0009 there's no habit_id column.
      if (res.error?.code === "PGRST204") res = await supabase.from("tasks").insert(row).select("id, scheduled_date, is_completed").single();
      error = res.error;
      if (!error) setRows((rs) => rs.map((r) => (r.id === tempId ? (res.data as Row) : r)));
    }

    busy.current.delete(date);
    if (error) {
      setRows(before);
      toast({ message: "Couldn't save that. Try again.", tone: "error" });
    }
  };

  return { done, loading, toggle };
}
