import type { Course, Meeting } from "@/types";

export interface Period {
  id: string;
  start: string;
  end: string;
}

/** Tunghai's class periods. "A" has no published clock time; "B" is the noon period. */
export const PERIODS: Period[] = [
  { id: "A", start: "", end: "" },
  { id: "1", start: "08:10", end: "09:00" },
  { id: "2", start: "09:10", end: "10:00" },
  { id: "3", start: "10:20", end: "11:10" },
  { id: "4", start: "11:20", end: "12:10" },
  { id: "B", start: "12:10", end: "13:00" },
  { id: "5", start: "13:10", end: "14:00" },
  { id: "6", start: "14:10", end: "15:00" },
  { id: "7", start: "15:20", end: "16:10" },
  { id: "8", start: "16:20", end: "17:10" },
  { id: "9", start: "17:20", end: "18:10" },
  { id: "10", start: "18:20", end: "19:10" },
  { id: "11", start: "19:20", end: "20:10" },
  { id: "12", start: "20:20", end: "21:10" },
  { id: "13", start: "21:20", end: "22:10" },
];

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const LONG_DAYS = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];

const order = new Map(PERIODS.map((p, i) => [p.id, i]));
export const periodIndex = (id: string) => order.get(id) ?? -1;

/** 1 = Monday … 7 = Sunday */
export const weekdayOf = (d: Date) => d.getDay() || 7;

/** Consecutive periods of one course on one day in one room. */
export interface Run {
  weekday: number;
  start: number;
  span: number;
  room: string;
}

export function toRuns(meetings: Meeting[]): Run[] {
  const sorted = [...meetings]
    .filter((m) => periodIndex(m.period) >= 0)
    .sort((a, b) => a.weekday - b.weekday || periodIndex(a.period) - periodIndex(b.period));
  const runs: Run[] = [];
  for (const m of sorted) {
    const at = periodIndex(m.period);
    const last = runs[runs.length - 1];
    if (last && last.weekday === m.weekday && last.room === m.room && last.start + last.span === at) {
      last.span++;
    } else {
      runs.push({ weekday: m.weekday, start: at, span: 1, room: m.room });
    }
  }
  return runs;
}

export interface Placed<T> extends Run {
  item: T;
  lane: number;
  lanes: number;
}

/** Lays runs out side by side wherever they overlap. */
export function placeRuns<T extends { meetings: Meeting[] }>(items: T[]): Placed<T>[] {
  const all = items
    .flatMap((item) => toRuns(item.meetings).map((r) => ({ ...r, item, lane: 0, lanes: 1 })))
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);
  let group: Placed<T>[] = [];
  let end = -1;
  const close = () => {
    const lanes = Math.max(0, ...group.map((g) => g.lane)) + 1;
    group.forEach((g) => (g.lanes = lanes));
    group = [];
    end = -1;
  };
  for (const r of all) {
    if (group.length && (group[0].weekday !== r.weekday || r.start >= end)) close();
    const busy = new Set(group.filter((g) => g.start + g.span > r.start).map((g) => g.lane));
    while (busy.has(r.lane)) r.lane++;
    group.push(r);
    end = Math.max(end, r.start + r.span);
  }
  close();
  return all;
}

export const runTime = (r: Run) => {
  const a = PERIODS[r.start];
  const b = PERIODS[r.start + r.span - 1];
  return a.start && b.end ? `${a.start}–${b.end}` : `Period ${a.id}`;
};

/** "Tue 4 · Fri 3–4" */
export function formatMeetings(meetings: Meeting[]) {
  return toRuns(meetings)
    .map((r) => {
      const a = PERIODS[r.start].id;
      const b = PERIODS[r.start + r.span - 1].id;
      return `${DAYS[r.weekday - 1]} ${a === b ? a : `${a}–${b}`}`;
    })
    .join(" · ");
}

export const roomsOf = (meetings: Meeting[]) =>
  [...new Set(meetings.map((m) => m.room).filter(Boolean))].join(", ");

export const clashes = (a: Meeting[], b: Meeting[]) =>
  a.some((x) => b.some((y) => x.weekday === y.weekday && x.period === y.period));

/** Gives each course of a plan its own colour; order of adding keeps colours stable. */
export function courseColors(courses: Course[]) {
  const ids = courses.map((c) => c.id).sort((a, b) => a - b);
  return new Map(ids.map((id, i) => [id, i % 8]));
}

export const slotStyle = (n = 0) => ({
  background: `var(--slot-${n})`,
  color: `var(--slot-ink-${n})`,
});

/** "115-1" → "115-1 · Fall 2026" (ROC year 115 starts in 2026) */
export function termLabel(term: string) {
  const [y, n] = term.split("-").map(Number);
  if (!y || !n) return term;
  const season = n === 1 ? `Fall ${y + 1911}` : n === 2 ? `Spring ${y + 1912}` : `Summer ${y + 1912}`;
  return `${term} · ${season}`;
}
