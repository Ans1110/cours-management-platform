import { useState } from "react";
import { Link } from "react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import NoteList from "@/components/note/NoteList";
import PathList from "@/components/path/PathList";
import TodoDialog from "@/components/todo/TodoDialog";
import TodoList, { sortTodos } from "@/components/todo/TodoList";
import { useCourses, useCurrentPlan, useNotes, usePaths, useTodos } from "@/hooks";
import { LONG_DAYS, PERIODS, courseColors, slotStyle, termLabel, toRuns, weekdayOf } from "@/lib/timetable";
import type { Plan } from "@/types";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const { plan, isLoading } = useCurrentPlan();
  const { data: courses = [] } = useCourses();
  const { data: todos = [] } = useTodos();
  const { data: notes = [] } = useNotes();
  const { data: paths = [] } = usePaths();
  const [adding, setAdding] = useState(false);

  if (isLoading) return <Loading />;
  const open = sortTodos(todos.filter((t) => t.status !== "completed"));

  return (
    <div className="space-y-8">
      <PageHeader
        title={new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
        subtitle={
          plan
            ? `${plan.title}${plan.term ? ` · ${termLabel(plan.term)}` : ""} · ${plan.totalCredits} credits`
            : "Build a timetable to see your classes here."
        }
      />
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem]">
        <DayBoard plan={plan} />
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl">Next deadlines</h2>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              <Plus /> Task
            </Button>
          </div>
          {open.length ? (
            <>
              <TodoList todos={open.slice(0, 6)} courses={courses} />
              {open.length > 6 && (
                <Link to="/todos" className="font-semibold text-primary hover:underline">
                  All {open.length} open tasks
                </Link>
              )}
            </>
          ) : (
            <p className="text-muted-foreground">Nothing due. Enjoy it.</p>
          )}
        </section>
      </div>
      {paths.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-2xl">Learning paths</h2>
          <PathList paths={paths.slice(0, 3)} courses={courses} />
        </section>
      )}
      {notes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-2xl">Recent notes</h2>
          <NoteList notes={notes.slice(0, 4)} courses={courses} />
        </section>
      )}
      {adding && <TodoDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** The next day with classes, today included until its last class is over. */
function DayBoard({ plan }: { plan?: Plan }) {
  const courses = plan?.courses.filter((c) => !c.catalog?.cancelled) ?? [];
  const colors = courseColors(plan?.courses ?? []);
  const now = new Date();
  const clock = now.getHours() * 60 + now.getMinutes();
  const today = weekdayOf(now);
  const classes = courses
    .flatMap((course) => toRuns(course.meetings).map((run) => ({ course, run })))
    .map((x) => {
      const from = PERIODS[x.run.start].start || "07:10"; // period A is before 08:10
      const to = PERIODS[x.run.start + x.run.span - 1].end || "08:00";
      return { ...x, from, to };
    })
    .sort((a, b) => a.from.localeCompare(b.from));

  let offset = 0;
  const on = (o: number) =>
    classes.filter((c) => c.run.weekday === ((today - 1 + o) % 7) + 1 && (o > 0 || minutes(c.to) > clock));
  while (offset < 7 && !on(offset).length) offset++;
  if (offset === 7) {
    return (
      <Empty title={courses.length ? "No classes with fixed times" : "Your week is empty"}>
        <p>Search Tunghai’s courses and add them to your timetable.</p>
        <Button asChild>
          <Link to="/planner">Open planner</Link>
        </Button>
      </Empty>
    );
  }
  const day = LONG_DAYS[(today - 1 + offset) % 7];
  return (
    <section className="space-y-3">
      <h2 className="text-2xl">
        {offset === 0 ? "Classes today" : offset === 1 ? `Tomorrow, ${day}` : `Next classes: ${day}`}
      </h2>
      <ol className="space-y-2">
        {on(offset).map(({ course, run, from, to }) => {
          const live = offset === 0 && minutes(from) <= clock;
          return (
            <li key={`${course.id}-${run.start}`}>
              <Link
                to={`/courses/${course.id}`}
                className="flex items-stretch gap-4 rounded-xl p-4 transition-[filter] hover:brightness-97"
                style={slotStyle(colors.get(course.id))}
              >
                <span className="num w-16 shrink-0 leading-none">
                  <span className="block text-3xl font-semibold">{PERIODS[run.start].start || "A"}</span>
                  <span className="mt-1 block text-lg">{PERIODS[run.start].start && to}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold leading-snug">{course.title}</span>
                  <span className="block">{course.teacher}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end justify-between">
                  <span className="num text-2xl font-semibold leading-none">{run.room}</span>
                  <span className={cn("rounded bg-gold px-1.5 text-sm font-bold text-[#3b2900]", !live && "invisible")}>
                    Now
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
