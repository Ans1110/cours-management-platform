import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useCourses, useSaveTodo } from "@/hooks";
import { todoSchema, type TodoForm } from "@/schemas";
import type { Todo } from "@/types";

/** Creates or edits a task. Mount it only while it is open. */
export default function TodoDialog({
  todo,
  courseId,
  onClose,
}: {
  todo?: Todo;
  courseId?: number;
  onClose: () => void;
}) {
  const { data: courses } = useCourses();
  const save = useSaveTodo();
  const { register, handleSubmit, watch, setValue, formState } = useForm<TodoForm>({
    resolver: zodResolver(todoSchema),
    defaultValues: {
      title: todo?.title ?? "",
      description: todo?.description ?? "",
      priority: todo?.priority ?? "medium",
      dueDate: todo?.dueDate ?? "",
      courseId: todo?.courseId ?? courseId ?? null,
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <form
          onSubmit={handleSubmit((data) => save.mutate({ id: todo?.id, data }, { onSuccess: onClose }))}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>{todo ? "Edit task" : "New task"}</DialogTitle>
          </DialogHeader>
          <Field label="Task" error={formState.errors.title?.message}>
            <Input {...register("title")} autoFocus />
          </Field>
          <Field label="Details" error={formState.errors.description?.message}>
            <Textarea {...register("description")} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Due date">
              <DatePicker value={watch("dueDate")} onChange={(v) => setValue("dueDate", v)} />
            </Field>
            <Field label="Priority">
              <Select {...register("priority")}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </Select>
            </Field>
          </div>
          {courses && (
            <Field label="Course">
              <Select {...register("courseId")}>
                <option value="">No course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Save task
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
