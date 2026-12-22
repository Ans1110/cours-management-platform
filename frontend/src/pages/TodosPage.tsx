import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/common/PageHeader";
import { Empty, Loading } from "@/components/common/States";
import TodoDialog from "@/components/todo/TodoDialog";
import TodoList, { sortTodos } from "@/components/todo/TodoList";
import { useCourses, useTodos } from "@/hooks";
import type { Todo } from "@/types";
import { cn } from "@/lib/utils";

const FILTERS = { open: "Open", completed: "Done", all: "All" } as const;

export default function TodosPage() {
  const { data: todos = [], isLoading } = useTodos();
  const { data: courses = [] } = useCourses();
  const [filter, setFilter] = useState<keyof typeof FILTERS>("open");
  const [editing, setEditing] = useState<Todo | "new" | null>(null);

  if (isLoading) return <Loading label="Loading tasks" />;
  const match = (t: Todo, f: keyof typeof FILTERS) => f === "all" || (t.status === "completed") === (f === "completed");
  const shown = sortTodos(todos.filter((t) => match(t, filter)));

  return (
    <div className="space-y-5">
      <PageHeader title="Tasks" subtitle="Homework, exams and everything with a deadline.">
        <Button onClick={() => setEditing("new")}>
          <Plus /> New task
        </Button>
      </PageHeader>
      <div role="group" aria-label="Show" className="flex gap-2">
        {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => (
          <button
            key={f}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-full border px-4 py-1.5 font-semibold",
              filter === f ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted"
            )}
          >
            {FILTERS[f]} <span className="num">{todos.filter((t) => match(t, f)).length}</span>
          </button>
        ))}
      </div>
      {shown.length ? (
        <TodoList todos={shown} courses={courses} onEdit={setEditing} />
      ) : (
        <Empty title={filter === "completed" ? "Nothing finished yet" : "No open tasks"}>
          {filter === "completed" ? "Tasks you tick off appear here." : "Add your next deadline to keep track of it."}
        </Empty>
      )}
      {editing && <TodoDialog todo={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
