import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ExternalLink, ListOrdered, Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import ItemDialog from "@/components/path/ItemDialog";
import PathDialog from "@/components/path/PathDialog";
import { ProgressBar } from "@/components/path/PathList";
import { useCourses, useDeletePath, useEditPath, usePaths } from "@/hooks";
import { courseProgress, courseStatus, formatDay } from "@/lib/course";
import { courseOf, itemState, moveItem, moveStage, newId, pathSummary, stageDone } from "@/lib/path";
import type { Course, PathItem, PathStage } from "@/types";
import { cn } from "@/lib/utils";

export default function PathDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: paths, isLoading } = usePaths();
  const { data: courses = [], isLoading: coursesLoading } = useCourses();
  const edit = useEditPath(id);
  const remove = useDeletePath();
  const [arranging, setArranging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<{ stageId: string; item?: PathItem } | null>(null);

  if (isLoading || coursesLoading) return <Loading label="Loading learning path" />;
  const path = paths?.find((p) => p.id === id);
  if (!path)
    return (
      <Empty title="Learning path not found">
        <Button asChild>
          <Link to="/paths">Back to learning paths</Link>
        </Button>
      </Empty>
    );

  const summary = pathSummary(path, courses);
  const editStages = (change: (stages: PathStage[]) => PathStage[]) =>
    edit((p) => ({ ...p, stages: change(p.stages) }));
  const editStage = (stageId: string, change: (stage: PathStage) => PathStage) =>
    editStages((all) => all.map((s) => (s.id === stageId ? change(s) : s)));
  const saveItem = (stageId: string, item: PathItem) =>
    editStage(stageId, (s) => ({
      ...s,
      items: s.items.some((i) => i.id === item.id) ? s.items.map((i) => (i.id === item.id ? item : i)) : [...s.items, item],
    }));

  return (
    <div className="space-y-6">
      <Link to="/paths" className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} /> Learning paths
      </Link>
      <PageHeader title={path.title} subtitle={path.goal && <span className="block max-w-[65ch] whitespace-pre-line">{path.goal}</span>}>
        <Button variant={arranging ? "default" : "outline"} aria-pressed={arranging} onClick={() => setArranging((a) => !a)}>
          {arranging ? <Check /> : <ListOrdered />} {arranging ? "Done" : "Arrange"}
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Edit title and goal" title="Edit title and goal" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
        <ConfirmButton label="Delete path" onConfirm={() => remove.mutate(id, { onSuccess: () => navigate("/paths") })} />
      </PageHeader>

      <section aria-label="Overview" className="grid items-end gap-x-10 gap-y-3 rounded-xl border bg-card p-5 md:grid-cols-[1fr_auto]">
        <div>
          <p className="mb-2 flex items-baseline justify-between">
            <span>
              {summary.done} of {summary.total} steps done
            </span>
            <span className="num text-3xl font-semibold leading-none">{summary.percent}%</span>
          </p>
          <ProgressBar percent={summary.percent} />
        </div>
        {summary.credits > 0 && (
          <p className="num text-xl">
            <b className="font-semibold">{summary.creditsDone}</b> of {summary.credits} credits
          </p>
        )}
      </section>

      <ol>
        {path.stages.map((stage, i) => {
          const done = stageDone(stage, courses);
          const current = stage.id === summary.currentStage;
          return (
            <li key={stage.id} className="relative pb-8 pl-12 sm:pl-14">
              {i < path.stages.length - 1 && (
                <span aria-hidden="true" className={cn("absolute bottom-0 left-[17px] top-9 w-0.5", done ? "bg-primary" : "bg-input")} />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "num absolute left-0 top-0 flex size-9 items-center justify-center rounded-full border-2 text-lg font-semibold",
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : current
                      ? "border-gold bg-gold-soft text-gold-ink"
                      : "border-input bg-card text-muted-foreground"
                )}
              >
                {done ? <Check size={18} strokeWidth={3} /> : i + 1}
              </span>

              <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
                {arranging ? (
                  <Input
                    aria-label={`Name of stage ${i + 1}`}
                    defaultValue={stage.title}
                    maxLength={255}
                    onBlur={(e) => {
                      const title = e.target.value.trim();
                      if (!title) e.target.value = stage.title;
                      else if (title !== stage.title) editStage(stage.id, (s) => ({ ...s, title }));
                    }}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    className="h-9 max-w-xs font-semibold"
                  />
                ) : (
                  <h2 className="text-2xl leading-none">
                    {stage.title}
                    {current && <span className="ml-3 align-middle font-sans text-sm text-gold-ink">You are here</span>}
                  </h2>
                )}
                {arranging && (
                  <Arrange
                    name={stage.title}
                    up={i > 0}
                    down={i < path.stages.length - 1}
                    onMove={(by) => editStages((all) => moveStage(all, stage.id, by))}
                    onDelete={() => editStages((all) => all.filter((s) => s.id !== stage.id))}
                  />
                )}
              </div>

              {stage.items.length > 0 && (
                <ul className="mb-2 divide-y overflow-hidden rounded-xl border bg-card">
                  {stage.items.map((item, n) => (
                    <Step
                      key={item.id}
                      item={item}
                      courses={courses}
                      onToggle={() => editStage(stage.id, (s) => ({ ...s, items: s.items.map((x) => (x.id === item.id ? { ...x, done: !x.done } : x)) }))}
                      tools={
                        arranging && (
                          <Arrange
                            name={item.title}
                            up={n > 0 || i > 0}
                            down={n < stage.items.length - 1 || i < path.stages.length - 1}
                            onMove={(by) => editStages((all) => moveItem(all, item.id, by))}
                            onEdit={() => setDialog({ stageId: stage.id, item })}
                            onDelete={() => editStage(stage.id, (s) => ({ ...s, items: s.items.filter((x) => x.id !== item.id) }))}
                          />
                        )
                      }
                    />
                  ))}
                </ul>
              )}
              <Button variant="ghost" size="sm" onClick={() => setDialog({ stageId: stage.id })}>
                <Plus /> Add step
              </Button>
            </li>
          );
        })}
      </ol>
      <Button
        variant="outline"
        disabled={path.stages.length >= 40}
        onClick={() => {
          editStages((all) => [...all, { id: newId(), title: `Stage ${all.length + 1}`, items: [] }]);
          setArranging(true);
        }}
      >
        <Plus /> Add stage
      </Button>

      {editing && <PathDialog path={path} onClose={() => setEditing(false)} />}
      {dialog && (
        <ItemDialog item={dialog.item} onSave={(item) => saveItem(dialog.stageId, item)} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function Step({
  item,
  courses,
  onToggle,
  tools,
}: {
  item: PathItem;
  courses: Course[];
  onToggle: () => void;
  tools: React.ReactNode;
}) {
  const state = itemState(item, courses);
  const course = courseOf(item, courses);
  const automatic = state === "done" && !item.done;
  return (
    <li className={cn("flex items-start gap-3 px-4 py-3", state === "active" && "bg-gold-soft/50")}>
      <input
        type="checkbox"
        checked={state === "done"}
        disabled={automatic}
        title={automatic ? "Done, because the course has ended" : undefined}
        aria-label={`${item.title} is done`}
        onChange={onToggle}
        className="mt-0.5 size-5 shrink-0 accent-primary"
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold leading-snug">
          {course ? (
            <Link to={`/courses/${course.id}`} className="hover:underline">
              {item.title}
            </Link>
          ) : (
            item.title
          )}
          {item.credits > 0 && <span className="num ml-2 whitespace-nowrap font-normal text-muted-foreground">{item.credits} cr</span>}
        </p>
        {course && state !== "done" && <p className={cn("text-sm font-semibold", state === "active" ? "text-gold-ink" : "text-muted-foreground")}>{describe(course)}</p>}
        {item.note && <p className="whitespace-pre-line text-muted-foreground">{item.note}</p>}
      </div>
      {tools || (
        <div className="flex shrink-0">
          {item.url && (
            <Button variant="ghost" size="sm" asChild>
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                Open <ExternalLink />
              </a>
            </Button>
          )}
          {item.kind === "course" && !course && state === "open" && (
            <Button variant="ghost" size="sm" asChild>
              <Link to={`/planner?q=${encodeURIComponent(item.title)}`}>
                <Search /> Find
              </Link>
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function describe(course: Course) {
  switch (courseStatus(course)) {
    case "in_progress":
      return `In progress, ${courseProgress(course)}%`;
    case "not_started":
      return `Starts ${formatDay(course.startDate!)}`;
    default:
      return "In your courses, no dates yet";
  }
}

function Arrange({
  name,
  up,
  down,
  onMove,
  onEdit,
  onDelete,
}: {
  name: string;
  up: boolean;
  down: boolean;
  onMove: (by: 1 | -1) => void;
  onEdit?: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex shrink-0">
      <Button variant="ghost" size="icon-sm" aria-label={`Move ${name} up`} disabled={!up} onClick={() => onMove(-1)}>
        <ArrowUp />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Move ${name} down`} disabled={!down} onClick={() => onMove(1)}>
        <ArrowDown />
      </Button>
      {onEdit && (
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${name}`} onClick={onEdit}>
          <Pencil />
        </Button>
      )}
      <ConfirmButton label={`Delete ${name}`} onConfirm={onDelete} />
    </div>
  );
}
