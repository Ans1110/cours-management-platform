import type { Course, CourseKind } from "@/types";

export const KIND_LABEL: Record<Exclude<CourseKind, "">, string> = {
  required: "Required 必修",
  required_elective: "Core elective 必選",
  elective: "Elective 選修",
};

export const STATUS_LABEL = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  no_dates: "No dates",
};

type Dates = Pick<Course, "startDate" | "endDate">;

/** Days since the start divided by the days from start to end, in percent. Null without both dates. */
export function courseProgress({ startDate, endDate }: Dates) {
  if (!startDate || !endDate) return null;
  const passed = 0 - daysUntil(startDate);
  const total = daysUntil(endDate) + passed;
  if (passed < 0) return 0;
  return passed >= total ? 100 : Math.round((passed / total) * 100);
}

export function courseStatus(c: Dates): keyof typeof STATUS_LABEL {
  if (!c.startDate || !c.endDate) return "no_dates";
  if (daysUntil(c.startDate) > 0) return "not_started";
  return daysUntil(c.endDate) < 0 ? "completed" : "in_progress";
}

/** Parses YYYY-MM-DD as local midnight; `new Date(s)` would use UTC and can shift the day. */
export function parseDay(s: string) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The opposite of parseDay: a local date as YYYY-MM-DD. */
export const toDay = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

export function daysUntil(day: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDay(day).getTime() - today.getTime()) / 86_400_000);
}

export function dueLabel(day: string) {
  const n = daysUntil(day);
  if (n < -1) return `${-n} days overdue`;
  if (n === -1) return "Due yesterday";
  if (n === 0) return "Due today";
  if (n === 1) return "Due tomorrow";
  if (n < 7) return `Due in ${n} days`;
  return `Due ${formatDay(day)}`;
}

export const formatDay = (day: string) =>
  parseDay(day).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export const formatFileSize = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 ** 2
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1024 ** 2).toFixed(1)} MB`;
