import { coursesApi, curriculumsApi } from "@/api";
import type { Course, Meeting } from "@/types";

/**
 * Before plans were stored on the server, the weekly schedule lived in this browser only.
 * These helpers move such a schedule into a real plan.
 */
const KEY = "curriculum_timetable";
const DAY_NO: Record<string, number> = { MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5 };

export function readLegacySchedule(courses: Course[]): Map<number, Meeting[]> {
  const out = new Map<number, Meeting[]>();
  try {
    const slots = JSON.parse(localStorage.getItem(KEY) ?? "[]") as {
      day: string;
      period: string | number;
      courseId: number | null;
    }[];
    const own = new Set(courses.map((c) => c.id));
    for (const s of slots) {
      if (!s.courseId || !own.has(s.courseId) || !DAY_NO[s.day]) continue;
      const list = out.get(s.courseId) ?? [];
      list.push({ weekday: DAY_NO[s.day], period: String(s.period), room: "" });
      out.set(s.courseId, list);
    }
  } catch {
    // An unreadable schedule is treated as no schedule
  }
  return out;
}

export async function importLegacySchedule(schedule: Map<number, Meeting[]>) {
  const plan = await curriculumsApi.create({ title: "My weekly schedule" });
  let result = plan;
  for (const [courseId, meetings] of schedule) {
    await coursesApi.setMeetings(courseId, meetings);
    result = await curriculumsApi.addCourse(plan.id, courseId);
  }
  localStorage.removeItem(KEY);
  return result;
}
