"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Ellipsis, FolderKanban, ImageOff, Pencil, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { TaskListSkeleton } from "@/components/tasks/TaskListSkeleton";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Menu } from "@/components/ui/Menu";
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
  const [editing, setEditing] = useState<Project | null>(null);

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

  const update = async (project: Project, values: ProjectFormValues): Promise<string | null> => {
    const { imageFile, ...fields } = values;
    let image_url = fields.image_url;
    if (imageFile) {
      image_url = await uploadProjectImage(supabase, profile.id, imageFile);
      if (!image_url) return "Couldn't upload the image. Try again.";
    }
    const { data, error } = await supabase
      .from("projects")
      .update({ ...fields, image_url })
      .eq("id", project.id)
      .select()
      .single();
    if (error) {
      if (imageFile) void removeProjectImage(supabase, image_url);
      return error.code === "23505" ? "You already have a project with that name." : "Couldn't save the project. Try again.";
    }
    if (project.image_url && project.image_url !== image_url) void removeProjectImage(supabase, project.image_url);
    setProjects((list) => list.map((x) => (x.id === project.id ? (data as Project) : x)));
    return null;
  };

  const removeImage = async (project: Project) => {
    const { error } = await supabase.from("projects").update({ image_url: null }).eq("id", project.id);
    if (error) {
      toast({ message: "Couldn't remove the image. Try again.", tone: "error" });
      return;
    }
    void removeProjectImage(supabase, project.image_url);
    setProjects((list) => list.map((x) => (x.id === project.id ? { ...x, image_url: null } : x)));
    toast({ message: "Image removed" });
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
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const c = counts[p.id] ?? { open: 0, done: 0 };
            const total = c.open + c.done;
            const pct = total === 0 ? 0 : Math.round((c.done / total) * 100);
            const left = p.target_date ? daysLeftLabel(p.target_date, today) : null;
            return (
              <li key={p.id} className="relative">
                <Link
                  href={`/projects/${p.id}`}
                  className="flex h-full flex-col rounded-2xl border border-border bg-bg p-3 hover:bg-hover"
                >
                  <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl bg-hover text-text-secondary">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt="" className="size-full object-cover" />
                    ) : (
                      <FolderKanban className="size-8" aria-hidden />
                    )}
                  </div>
                  <h2 className="mt-4 truncate text-subheading">{p.name}</h2>
                  <p className={cn("mt-0.5 flex items-center gap-1 text-secondary text-text-secondary", left?.overdue && "text-error")}>
                    {p.target_date && left ? (
                      <>
                        <CalendarDays className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">
                          Target {formatShort(p.target_date)} · {left.text}
                        </span>
                      </>
                    ) : (
                      <span className="truncate">Created {formatShort(dateIn(p.created_at, profile.timezone))}</span>
                    )}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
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
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Stat label="Open" value={c.open} />
                    <Stat label="Done" value={c.done} />
                  </div>
                  <span className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary text-secondary font-medium text-on-primary">
                    Open
                  </span>
                </Link>
                <div className="absolute right-5 top-5">
                  <Menu
                    items={[
                      { label: "Edit project", icon: <Pencil className="size-4" />, onSelect: () => setEditing(p) },
                      ...(p.image_url
                        ? [{ label: "Remove image", icon: <ImageOff className="size-4" />, onSelect: () => void removeImage(p) }]
                        : []),
                    ]}
                    trigger={(t) => (
                      <button
                        {...t}
                        type="button"
                        aria-label={`Actions for ${p.name}`}
                        className="inline-flex size-9 items-center justify-center rounded-full bg-bg/90 text-text-secondary shadow-sm hover:bg-bg hover:text-text"
                      >
                        <Ellipsis className="size-4" aria-hidden />
                      </button>
                    )}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ProjectFormDialog
        open={!!editing}
        project={editing}
        onClose={() => setEditing(null)}
        onSave={async (values) => {
          if (!editing) return null;
          const err = await update(editing, values);
          if (!err) setEditing(null);
          return err;
        }}
      />
      <ProjectFormDialog open={creating} project={null} onClose={() => setCreating(false)} onSave={create} />
    </>
  );
}

/** A small number tile on a project card. */
function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg bg-surface px-2 py-2 text-center">
      <p className="text-label text-text-secondary">{label}</p>
      <p className="text-body font-semibold">{value}</p>
    </div>
  );
}
