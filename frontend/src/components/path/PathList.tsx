import { Link } from "react-router";
import { pathSummary } from "@/lib/path";
import type { Course, LearningPath } from "@/types";

export function ProgressBar({ percent }: { percent: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Progress"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 overflow-hidden rounded-full bg-secondary"
    >
      <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
    </div>
  );
}

export default function PathList({ paths, courses }: { paths: LearningPath[]; courses: Course[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {paths.map((p) => {
        const s = pathSummary(p, courses);
        const now = s.active[0] ?? s.next;
        return (
          <li key={p.id}>
            <Link to={`/paths/${p.id}`} className="grid items-center gap-x-8 gap-y-2 px-4 py-4 hover:bg-muted/70 md:grid-cols-[1fr_14rem]">
              <span className="min-w-0">
                <span className="block text-lg font-bold leading-snug">{p.title}</span>
                <span className="block truncate text-muted-foreground">
                  {now ? `${s.active.length ? "Now" : "Next"}: ${now.title}` : s.total ? "Finished" : "Nothing planned yet"}
                </span>
              </span>
              <span>
                <span className="num mb-1 flex justify-between text-base">
                  <span className="text-muted-foreground">
                    {s.done} of {s.total} done
                  </span>
                  <b className="font-semibold">{s.percent}%</b>
                </span>
                <ProgressBar percent={s.percent} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
