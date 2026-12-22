import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import CourseDialog from "@/components/course/CourseDialog";
import { useCourses, useDeleteCourse } from "@/hooks";
import { STATUS_LABEL, courseProgress, courseStatus } from "@/lib/course";
import { formatMeetings } from "@/lib/timetable";
import type { Course } from "@/types";

export default function CoursesPage() {
  const { data: courses = [], isLoading } = useCourses();
  const remove = useDeleteCourse();
  const [editing, setEditing] = useState<Course | "new" | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  const categories = useMemo(() => [...new Set(courses.map((c) => c.category).filter(Boolean))].sort(), [courses]);
  const shown = courses.filter(
    (c) =>
      (!category || c.category === category) &&
      (!status || courseStatus(c) === status) &&
      `${c.title} ${c.code} ${c.teacher} ${c.catalog?.nameEn ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())
  );

  if (isLoading) return <Loading label="Loading courses" />;
  return (
    <div className="space-y-5">
      <PageHeader title="Courses" subtitle="Everything you are taking, from Tunghai or on your own.">
        <Button variant="outline" onClick={() => setEditing("new")}>
          <Plus /> Own course
        </Button>
        <Button asChild>
          <Link to="/planner">
            <Search /> Find Tunghai courses
          </Link>
        </Button>
      </PageHeader>

      {courses.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Input type="search" aria-label="Search my courses" placeholder="Search my courses" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
      )}

      {shown.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {shown.map((c) => {
            const progress = courseProgress(c);
            return (
              <li key={c.id} className="flex items-center gap-4 px-4 py-3">
                <Link to={`/courses/${c.id}`} className="grid min-w-0 flex-1 items-center gap-x-6 gap-y-1 md:grid-cols-[1fr_12rem_9rem]">
                  <span className="min-w-0">
                    <span className="block font-bold hover:underline">
                      {c.code && <span className="num mr-2 text-muted-foreground">{c.code}</span>}
                      {c.title}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[c.teacher, c.category].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="text-sm">
                    {c.catalog?.cancelled ? (
                      <b className="text-destructive">Cancelled</b>
                    ) : (
                      formatMeetings(c.meetings) || <span className="text-muted-foreground">No fixed time</span>
                    )}
                  </span>
                  {progress === null ? (
                    <span className="text-sm font-semibold text-primary">Set dates</span>
                  ) : (
                    <span className="flex items-center gap-2 text-sm">
                      <progress value={progress} max={100} aria-label="Progress" className="sr-only" />
                      <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                        <span className="block h-full bg-primary" style={{ width: `${progress}%` }} />
                      </span>
                      <span className="num w-9 text-right">{progress}%</span>
                    </span>
                  )}
                </Link>
                <div className="flex shrink-0">
                  <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.title}`} onClick={() => setEditing(c)}>
                    <Pencil />
                  </Button>
                  <ConfirmButton label={`Delete ${c.title}`} onConfirm={() => remove.mutate(c.id)} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : courses.length ? (
        <Empty title="No matching courses">Try another search or filter.</Empty>
      ) : (
        <Empty title="No courses yet">
          Search the Tunghai catalog in the planner, or add a course of your own.
        </Empty>
      )}
      {editing && <CourseDialog course={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
