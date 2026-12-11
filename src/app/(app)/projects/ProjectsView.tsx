"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, FolderKanban, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { TaskListSkeleton } from "@/components/tasks/TaskListSkeleton";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useApp } from "@/lib/app-context";
import { cn } from "@/lib/cn";
import { daysLeftLabel, removeProjectImage, uploadProjectImage, type ProjectFormValues } from "@/lib/projects";
import { dateIn } from "@/lib/wishlist";
import type { Project } from "@/lib/types";
import { ProjectFormDialog } from "./ProjectFormDialog";

const formatShort = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

type Counts = Record<string, { open: number; done: number }>;

/** List of projects. Open one to add and tick off its tasks. */
export function ProjectsView() {
  const { supabase, profile, today } = useApp();
  const toast = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [counts, setCounts] = useState<Counts>({});
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: rows }] = await Promise.all([
      supabase.from("projects").select("*").order("created_at", { ascending: false }),
      supabase.from("tasks").select("project_id, is_completed").is("deleted_at", null).not("project_id", "is", null),
    ]);
    setLoading(false);
    if (error) {
      // 42P01 / PGRST205: the projects table doesn't exist yet.
      if (error.code === "42P01" || error.code === "PGRST205") setSetupNeeded(true);
      else toast({ message: "Couldn't load your projects. Try refreshing.", tone: "error" });
      return;
    }
    setProjects(data as Project[]);
    const c: Counts = {};
    for (const r of (rows ?? []) as Array<{ project_id: string; is_completed: boolean }>) {
      c[r.project_id] ??= { open: 0, done: 0 };
      c[r.project_id][r.is_completed ? "done" : "open"]++;
    }
    setCounts(c);
  }, [supabase, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (values: ProjectFormValues): Promise<string | null> => {
    const { imageFile, ...fields } = values;
    let image_url = fields.image_url;
    if (imageFile) {
      image_url = await uploadProjectImage(supabase, profile.id, imageFile);
      if (!image_url) return "Couldn't upload the image. Try again, or create the project without one.";
    }
    const { data, error } = await supabase.from("projects").insert({ ...fields, image_url }).select().single();
    if (error) {
      if (imageFile) void removeProjectImage(supabase, image_url);
      return error.code === "23505" ? "You already have a project with that name." : "Couldn't create the project. Try again.";
    }
    setProjects([data as Project, ...projects]);
    toast({ message: `Created "${(data as Project).name}"` });
    setCreating(false);
    return null;
  };

  return (
    <>
      <PageHeader
        title="My Projects"
        actions={
          !setupNeeded && (
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden />
              New project
            </Button>
          )
        }
      />

      {loading ? (
        <TaskListSkeleton />
      ) : setupNeeded ? (
        <p role="alert" className="text-body text-text-secondary">
          Projects need a one-time database update. In Supabase, run{" "}
          <code className="text-text">supabase/migrations/0007_projects.sql</code> in the SQL Editor, then refresh.
        </p>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="size-8" />}
          title="No projects yet"
          description="Create a project, then add its tasks. Each task records when you created it and when you completed it."
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              Create a project
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {projects.map((p) => {
            const c = counts[p.id] ?? { open: 0, done: 0 };
            const total = c.open + c.done;
            const pct = total === 0 ? 0 : Math.round((c.done / total) * 100);
            const left = p.target_date ? daysLeftLabel(p.target_date, today) : null;
            return (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}`}
                  className="flex gap-3 rounded-lg border border-border p-3 hover:bg-hover"
                >
                  <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md bg-hover text-text-secondary">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt="" className="size-full object-cover" />
                    ) : (
                      <FolderKanban className="size-6" aria-hidden />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 truncate text-body">{p.name}</span>
                      <span className="shrink-0 text-secondary text-text-secondary">
                        {total} {total === 1 ? "task" : "tasks"}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div
                        role="progressbar"
                        aria-label={`${p.name} progress`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        className="h-2 flex-1 overflow-hidden rounded-full bg-hover"
                      >
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-9 shrink-0 text-right text-secondary text-text-secondary">{pct}%</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-secondary text-text-secondary">
                      <span>
                        {c.open} open · {c.done} done
                      </span>
                      <span>Created {formatShort(dateIn(p.created_at, profile.timezone))}</span>
                      {p.target_date && left && (
                        <span className={cn("inline-flex items-center gap-1", left.overdue && "text-error")}>
                          <CalendarDays className="size-3.5" aria-hidden />
                          Target {formatShort(p.target_date)} · {left.text}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <ProjectFormDialog open={creating} project={null} onClose={() => setCreating(false)} onSave={create} />
    </>
  );
}
