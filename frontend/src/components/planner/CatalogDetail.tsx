import { ExternalLink, Loader2, Plus } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSyllabus } from "@/hooks";
import { KIND_LABEL } from "@/lib/course";
import { DAYS, runTime, slotStyle, toRuns } from "@/lib/timetable";
import type { CatalogCourse, Course, Syllabus } from "@/types";

interface Props {
  course: CatalogCourse | null;
  /** Set when the course is already in the open plan. */
  inPlan?: Course;
  onClose: () => void;
  onAdd: (course: CatalogCourse) => void;
  onRemove: (course: Course) => void;
}

export default function CatalogDetail({ course, inPlan, onClose, onAdd, onRemove }: Props) {
  return (
    <Dialog open={!!course} onOpenChange={(open) => !open && onClose()}>
      {course && (
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{course.name}</DialogTitle>
            <DialogDescription className="text-base">{course.nameEn}</DialogDescription>
          </DialogHeader>
          <CatalogInfo course={course} />
          <DialogFooter className="flex-row flex-wrap justify-between gap-2 sm:justify-between">
            <Button variant="link" className="px-0" asChild>
              <a
                href={`https://course.thu.edu.tw/view/${course.term.replace("-", "/")}/${course.code}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Tunghai course page <ExternalLink />
              </a>
            </Button>
            {inPlan ? (
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => onRemove(inPlan)}>
                  Remove from plan
                </Button>
                <Button asChild>
                  <Link to={`/courses/${inPlan.id}`}>Notes and progress</Link>
                </Button>
              </div>
            ) : (
              <Button onClick={() => onAdd(course)} disabled={course.cancelled}>
                <Plus /> {course.cancelled ? "Cancelled" : "Add to plan"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Everything the university publishes about a course, including its syllabus. */
export function CatalogInfo({ course: c }: { course: CatalogCourse }) {
  const { data: syllabus, isPending, error } = useSyllabus(c.id);
  const facts: [string, string][] = [
    ["Code", c.code],
    ["Credits", String(c.credits)],
    ["Type", c.kind ? KIND_LABEL[c.kind] : ""],
    ["Teacher", c.teachers],
    ["Department", c.deptName],
    ["For classes", c.classGroup],
    ["Seats", `${c.enrolled} of ${c.capacity} taken${c.waitlisted ? `, ${c.waitlisted} waiting` : ""}`],
  ];
  const runs = toRuns(c.meetings);
  return (
    <div className="min-w-0 space-y-5">
      {c.cancelled && (
        <p className="rounded-lg bg-destructive-soft px-3 py-2 font-semibold text-destructive">
          The university has cancelled this course.
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">
        {facts.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-semibold">{v}</dd>
          </div>
        ))}
        <dt className="text-muted-foreground">Time</dt>
        <dd className="font-semibold">
          {runs.length
            ? runs.map((r) => (
                <span key={`${r.weekday}-${r.start}`} className="block">
                  {DAYS[r.weekday - 1]} {runTime(r)} {r.room && <span className="font-normal">{r.room}</span>}
                </span>
              ))
            : "No fixed time"}
        </dd>
      </dl>
      {c.memo && <p className="whitespace-pre-line rounded-lg bg-muted px-3 py-2">{c.memo}</p>}

      {isPending ? (
        <p role="status" className="flex items-center gap-2 text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading syllabus…
        </p>
      ) : error ? (
        <p className="text-muted-foreground">{error.message}</p>
      ) : (
        <>
          <Grading items={syllabus.grading} />
          <SeatHistory points={syllabus.history} capacity={c.capacity} />
          {syllabus.sections.map((s) => (
            <section key={s.title}>
              <h3 className="text-xl">{s.title}</h3>
              <p className="mt-1 max-w-[65ch] whitespace-pre-line leading-relaxed">{s.body}</p>
            </section>
          ))}
          {!syllabus.grading.length && !syllabus.sections.length && (
            <p className="text-muted-foreground">The teacher has not published a syllabus yet.</p>
          )}
        </>
      )}
    </div>
  );
}

function Grading({ items }: { items: Syllabus["grading"] }) {
  const rows = items.filter((g) => g.percent > 0);
  if (!rows.length) return null;
  return (
    <section>
      <h3 className="text-xl">Grading</h3>
      <div className="mt-2 flex h-7 gap-0.5 overflow-hidden rounded-md" aria-hidden="true">
        {rows.map((g, i) => (
          <div
            key={i}
            style={{ ...slotStyle(i % 8), flexGrow: g.percent, flexBasis: 0 }}
            className="num flex items-center justify-center text-sm font-semibold"
          >
            {g.percent >= 8 && g.percent}
          </div>
        ))}
      </div>
      <ul className="mt-2 space-y-1">
        {rows.map((g, i) => (
          <li key={i} className="flex items-baseline gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={slotStyle(i % 8)} />
            <span className="font-semibold">{g.name}</span>
            <span className="num">{g.percent}%</span>
            <span className="text-sm text-muted-foreground">{g.note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SeatHistory({ points, capacity }: { points: Syllabus["history"]; capacity: number }) {
  // Weeks before registration opens are all zero and say nothing
  const from = points.findIndex((p) => p.enrolled > 0);
  const data = from < 0 ? [] : points.slice(Math.max(0, from - 1));
  if (data.length < 3) return null;
  const max = Math.max(capacity, ...data.map((p) => p.enrolled), 1);
  const x = (i: number) => (i / (data.length - 1)) * 600;
  const y = (n: number) => 84 - (n / max) * 78;
  const line = data.map((p, i) => `${x(i).toFixed(1)},${y(p.enrolled).toFixed(1)}`).join(" ");
  const last = data[data.length - 1];
  return (
    <figure>
      <figcaption className="font-display text-xl font-semibold">How it filled up</figcaption>
      <svg
        viewBox="0 0 600 88"
        preserveAspectRatio="none"
        className="mt-2 h-24 w-full"
        role="img"
        aria-label={`Enrolment from ${data[0].enrolled} on ${data[0].date} to ${last.enrolled} on ${last.date}, capacity ${capacity}`}
      >
        <polygon points={`0,84 ${line} 600,84`} fill="var(--accent)" />
        <polyline points={line} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <line
          x1="0" x2="600" y1={y(capacity)} y2={y(capacity)}
          stroke="var(--gold)" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="num flex justify-between text-sm text-muted-foreground">
        <span>{data[0].date}</span>
        <span>Dashed line: {capacity} seats</span>
        <span>{last.date}</span>
      </div>
    </figure>
  );
}
