import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import CourseProgress from "@/components/course/CourseProgress";
import CourseDialog from "@/components/course/CourseDialog";
import MeetingsEditor from "@/components/course/MeetingsEditor";
import NoteDialog from "@/components/note/NoteDialog";
import NoteList from "@/components/note/NoteList";
import { CatalogInfo } from "@/components/planner/CatalogDetail";
import TodoDialog from "@/components/todo/TodoDialog";
import TodoList, { sortTodos } from "@/components/todo/TodoList";
import { useCourse, useDeleteCourse, useNotes, useTodos } from "@/hooks";
import { formatMeetings, roomsOf } from "@/lib/timetable";
import type { Todo } from "@/types";

export default function CourseDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const { data: course, isLoading } = useCourse(id);
  const { data: notes = [] } = useNotes(id);
  const { data: todos = [] } = useTodos();
  const remove = useDeleteCourse();
  const [dialog, setDialog] = useState<"course" | "note" | "todo" | null>(null);
  const [todo, setTodo] = useState<Todo | null>(null);
  const [editTimes, setEditTimes] = useState(false);

  if (isLoading) return <Loading label="Loading course" />;
  if (!course)
    return (
      <Empty title="Course not found">
        <Button asChild>
          <Link to="/courses">Back to courses</Link>
        </Button>
      </Empty>
    );
  const tasks = sortTodos(todos.filter((t) => t.courseId === id));

  return (
    <div className="space-y-6">
      <Link to="/courses" className="inline-flex items-center gap-1.5 font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft size={16} /> Courses
      </Link>
      <PageHeader
        title={course.title}
        subtitle={[course.code, course.teacher, course.category, `${course.credits} credits`].filter(Boolean).join(" · ")}
      >
        <Button variant="outline" onClick={() => setDialog("course")}>
          <Pencil /> Edit
        </Button>
        <ConfirmButton
          label="Delete course"
          onConfirm={() => remove.mutate(id, { onSuccess: () => navigate("/courses") })}
        />
      </PageHeader>
      {course.description && <p className="max-w-[70ch] whitespace-pre-line leading-relaxed">{course.description}</p>}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <Section title="Tasks" action="Add task" onAction={() => setDialog("todo")}>
            {tasks.length ? (
              <TodoList todos={tasks} onEdit={setTodo} />
            ) : (
              <p className="text-muted-foreground">No tasks for this course.</p>
            )}
          </Section>
          <Section title="Notes" action="Add note" onAction={() => setDialog("note")}>
            {notes.length ? <NoteList notes={notes} /> : <p className="text-muted-foreground">No notes for this course.</p>}
          </Section>
        </div>
        <aside className="space-y-6 rounded-xl border bg-card p-5">
          <CourseProgress key={`${course.id}/${course.startDate}/${course.endDate}`} course={course} />
          {course.catalog ? (
            <CatalogInfo course={course.catalog} />
          ) : (
            <div className="space-y-2">
              <h2 className="text-xl">Class times</h2>
              <p>
                {formatMeetings(course.meetings) || "No fixed time"}{" "}
                <span className="text-muted-foreground">{roomsOf(course.meetings)}</span>
              </p>
              {!editTimes && (
                <Button size="sm" variant="outline" onClick={() => setEditTimes(true)}>
                  Set times
                </Button>
              )}
            </div>
          )}
          {editTimes && <MeetingsEditor course={course} onDone={() => setEditTimes(false)} />}
        </aside>
      </div>

      {dialog === "course" && <CourseDialog course={course} onClose={() => setDialog(null)} />}
      {dialog === "note" && <NoteDialog courseId={id} onClose={() => setDialog(null)} />}
      {dialog === "todo" && <TodoDialog courseId={id} onClose={() => setDialog(null)} />}
      {todo && <TodoDialog todo={todo} onClose={() => setTodo(null)} />}
    </div>
  );
}

function Section({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action: string;
  onAction: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl">{title}</h2>
        <Button size="sm" variant="outline" onClick={onAction}>
          <Plus /> {action}
        </Button>
      </div>
      {children}
    </section>
  );
}
