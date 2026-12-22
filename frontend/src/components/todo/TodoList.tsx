import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { useDeleteTodo, useUpdateTodoStatus } from "@/hooks";
import { daysUntil, dueLabel } from "@/lib/course";
import type { Course, Todo } from "@/types";
import { cn } from "@/lib/utils";

/** Open tasks first by due date, undated ones after them, finished ones last. */
export const sortTodos = (todos: Todo[]) =>
  [...todos].sort(
    (a, b) =>
      Number(a.status === "completed") - Number(b.status === "completed") ||
      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
      b.id - a.id
  );

export default function TodoList({
  todos,
  courses,
  onEdit,
}: {
  todos: Todo[];
  courses?: Course[];
  onEdit?: (todo: Todo) => void;
}) {
  const setStatus = useUpdateTodoStatus();
  const remove = useDeleteTodo();
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {todos.map((t) => {
        const done = t.status === "completed";
        const course = courses?.find((c) => c.id === t.courseId);
        const late = !done && t.dueDate && daysUntil(t.dueDate) < 0;
        return (
          <li key={t.id} className="flex items-start gap-3 px-4 py-3">
            <input
              type="checkbox"
              checked={done}
              aria-label={`Mark “${t.title}” as ${done ? "open" : "done"}`}
              onChange={() => setStatus.mutate({ id: t.id, status: done ? "pending" : "completed" })}
              className="mt-0.5 size-5 shrink-0 accent-primary"
            />
            <div className="min-w-0 flex-1">
              <p className={cn("font-semibold", done && "text-muted-foreground line-through")}>
                {t.title}
                {t.priority === "high" && !done && (
                  <span className="ml-2 rounded bg-gold-soft px-1.5 py-0.5 text-xs font-bold text-gold-ink">
                    High priority
                  </span>
                )}
              </p>
              {t.description && <p className="whitespace-pre-line text-muted-foreground">{t.description}</p>}
              <p className="flex flex-wrap gap-x-3 text-sm">
                {t.dueDate && !done && (
                  <span className={cn("font-semibold", late ? "text-destructive" : "text-muted-foreground")}>
                    {dueLabel(t.dueDate)}
                  </span>
                )}
                {course && <span className="font-semibold text-primary">{course.title}</span>}
              </p>
            </div>
            {onEdit && (
              <div className="flex shrink-0">
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${t.title}`} onClick={() => onEdit(t)}>
                  <Pencil />
                </Button>
                <ConfirmButton label={`Delete ${t.title}`} onConfirm={() => remove.mutate(t.id)} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
