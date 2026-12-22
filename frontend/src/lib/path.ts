import { courseStatus } from "@/lib/course";
import type { Course, DepartmentPath, LearningPath, PathItem, PathStage } from "@/types";

export const newId = () => crypto.randomUUID();

const RANK = { completed: 3, in_progress: 2, not_started: 1, no_dates: 0 };

/** The user's course behind a path item; after a retake, the one that got furthest. */
export function courseOf(item: PathItem, courses: Course[]) {
  if (item.kind !== "course") return undefined;
  const title = item.title.trim();
  return courses
    .filter((c) => c.id === item.courseId || c.title.trim() === title)
    .sort((a, b) => RANK[courseStatus(b)] - RANK[courseStatus(a)])[0];
}

export type ItemState = "done" | "active" | "open";

export function itemState(item: PathItem, courses: Course[]): ItemState {
  if (item.done) return "done";
  const course = courseOf(item, courses);
  const status = course && courseStatus(course);
  return status === "completed" ? "done" : status === "in_progress" ? "active" : "open";
}

export const stageDone = (stage: PathStage, courses: Course[]) =>
  stage.items.length > 0 && stage.items.every((i) => itemState(i, courses) === "done");

export function pathSummary(path: LearningPath, courses: Course[]) {
  const items = path.stages.flatMap((s) => s.items);
  const states = items.map((i) => itemState(i, courses));
  const done = states.filter((s) => s === "done").length;
  const credits = (keep: (i: number) => boolean) =>
    items.reduce((sum, item, i) => (keep(i) ? sum + item.credits : sum), 0);
  return {
    total: items.length,
    done,
    percent: items.length ? Math.round((done / items.length) * 100) : 0,
    credits: credits(() => true),
    creditsDone: credits((i) => states[i] === "done"),
    active: items.filter((_, i) => states[i] === "active"),
    next: items.find((_, i) => states[i] === "open"),
    // Where a course is running now, or else the first unfinished stage
    currentStage: (
      path.stages.find((s) => s.items.some((i) => itemState(i, courses) === "active")) ??
      path.stages.find((s) => s.items.length > 0 && !stageDone(s, courses))
    )?.id,
  };
}

/** Moves an item one place; past the edge of a stage it goes on into the neighbouring one. */
export function moveItem(stages: PathStage[], itemId: string, by: 1 | -1): PathStage[] {
  const out = stages.map((s) => ({ ...s, items: [...s.items] }));
  const at = out.findIndex((s) => s.items.some((i) => i.id === itemId));
  if (at < 0) return stages;
  const from = out[at].items.findIndex((i) => i.id === itemId);
  const to = from + by;
  const [item] = out[at].items.splice(from, 1);
  if (to >= 0 && to <= out[at].items.length) {
    out[at].items.splice(to, 0, item);
    return out;
  }
  const neighbour = out[at + by];
  if (!neighbour) return stages;
  if (by === 1) neighbour.items.unshift(item);
  else neighbour.items.push(item);
  return out;
}

export function moveStage(stages: PathStage[], id: string, by: 1 | -1): PathStage[] {
  const from = stages.findIndex((s) => s.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= stages.length) return stages;
  const out = [...stages];
  [out[from], out[to]] = [out[to], out[from]];
  return out;
}

export const fromDepartment = (d: DepartmentPath): PathStage[] =>
  d.stages.map((s) => ({
    id: newId(),
    title: `Year ${s.year}, ${s.termNo === 1 ? "fall" : "spring"}`,
    items: s.courses.map((c) => ({
      id: newId(),
      kind: "course",
      title: c.name,
      credits: c.credits,
      url: "",
      note: "",
      done: false,
      courseId: null,
    })),
  }));
