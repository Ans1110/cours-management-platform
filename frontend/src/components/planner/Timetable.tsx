import { useMemo } from "react";
import {
  DAYS,
  LONG_DAYS,
  PERIODS,
  clashes,
  courseColors,
  periodIndex,
  placeRuns,
  runTime,
  slotStyle,
  toRuns,
  weekdayOf,
} from "@/lib/timetable";
import type { CatalogCourse, Course } from "@/types";
import { cn } from "@/lib/utils";

const ROW = 46; // px per period

interface Props {
  courses: Course[];
  /** A catalog course drawn as an outline to show where it would go. */
  preview?: CatalogCourse | null;
  /** The slot the catalog is currently filtered by. */
  selected?: { day: string; period: string };
  onPickSlot?: (day: number, period: string) => void;
  onOpenCourse?: (course: Course) => void;
}

export default function Timetable({ courses, preview, selected, onPickSlot, onOpenCourse }: Props) {
  const active = useMemo(() => courses.filter((c) => !c.catalog?.cancelled), [courses]);
  const colors = useMemo(() => courseColors(courses), [courses]);
  const placed = useMemo(() => placeRuns(active), [active]);
  const ghost = preview ? toRuns(preview.meetings) : [];
  const ghostClashes = !!preview && active.some((c) => clashes(c.meetings, preview.meetings));

  // Early, evening and weekend slots only take up space when something is there.
  const used = [...placed, ...ghost];
  const first = used.some((r) => r.start === 0) ? 0 : 1;
  const last = Math.max(periodIndex("9"), ...used.map((r) => r.start + r.span - 1));
  const days = Math.max(5, ...used.map((r) => r.weekday));
  const periods = PERIODS.slice(first, last + 1);
  const today = weekdayOf(new Date());

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div
        className="grid"
        style={{ gridTemplateColumns: `3rem repeat(${days}, minmax(3.6rem, 1fr))` }}
      >
        <div className="border-b" />
        {DAYS.slice(0, days).map((d, i) => (
          <div
            key={d}
            className={cn(
              "border-b border-l py-2 text-center font-display text-lg font-semibold leading-tight",
              i + 1 === today && "bg-gold-soft text-gold-ink"
            )}
          >
            <span aria-hidden="true">{d}</span>
            <span className="sr-only">
              {LONG_DAYS[i]}
              {i + 1 === today && " (today)"}
            </span>
          </div>
        ))}

        <div>
          {periods.map((p) => (
            <div
              key={p.id}
              style={{ height: ROW }}
              className="num flex flex-col items-center justify-center border-b leading-none last:border-b-0"
            >
              <span className="text-base font-semibold">{p.id}</span>
              <span className="mt-0.5 text-xs text-muted-foreground">{p.start}</span>
            </div>
          ))}
        </div>

        {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
          <div key={day} className="relative border-l">
            {periods.map((p) => {
              const on = selected?.day === String(day) && selected.period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!onPickSlot}
                  onClick={() => onPickSlot?.(day, p.id)}
                  aria-pressed={on}
                  aria-label={`Find courses on ${LONG_DAYS[day - 1]}, period ${p.id}`}
                  style={{ height: ROW }}
                  className={cn(
                    "block w-full border-b last:border-b-0",
                    onPickSlot && "hover:bg-accent",
                    p.id === "B" && "bg-muted/60",
                    on && "bg-gold-soft ring-2 ring-inset ring-gold"
                  )}
                />
              );
            })}
            {placed
              .filter((r) => r.weekday === day)
              .map((r) => (
                <button
                  key={`${r.item.id}-${r.start}`}
                  type="button"
                  onClick={() => onOpenCourse?.(r.item)}
                  title={`${r.item.title}\n${runTime(r)}${r.room ? ` · ${r.room}` : ""}`}
                  className={cn(
                    "absolute flex flex-col items-start overflow-hidden rounded-md px-1.5 py-1 text-left leading-tight transition-[filter] hover:brightness-95",
                    r.lanes > 1 && "ring-2 ring-inset ring-destructive"
                  )}
                  style={{
                    ...slotStyle(colors.get(r.item.id)),
                    top: (r.start - first) * ROW + 2,
                    height: r.span * ROW - 5,
                    left: `calc(${(r.lane / r.lanes) * 100}% + 2px)`,
                    width: `calc(${100 / r.lanes}% - 4px)`,
                  }}
                >
                  <span className={cn("block text-[13px] font-bold", r.span > 1 ? "line-clamp-3" : "line-clamp-1")}>
                    {r.item.title}
                  </span>
                  <span className="num block max-w-full truncate text-[13px] font-medium">{r.room}</span>
                </button>
              ))}
            {ghost
              .filter((r) => r.weekday === day)
              .map((r) => (
                <div
                  key={r.start}
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-md border-2 border-dashed px-1.5 py-0.5 text-[13px] font-bold leading-tight",
                    ghostClashes
                      ? "border-destructive bg-destructive-soft/90 text-destructive"
                      : "border-primary bg-accent/90 text-accent-foreground"
                  )}
                  style={{ top: (r.start - first) * ROW + 2, height: r.span * ROW - 5 }}
                >
                  <span className="line-clamp-2">{preview?.name}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
