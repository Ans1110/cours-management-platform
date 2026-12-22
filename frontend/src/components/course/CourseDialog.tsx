import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useCategories, useCreateCategory, useCreateCourse, useDeleteCategory, useUpdateCourse } from "@/hooks";
import { courseSchema, type CourseForm } from "@/schemas";
import type { Course } from "@/types";
import { cn } from "@/lib/utils";

/** Creates or edits a course. Mount it only while it is open. */
export default function CourseDialog({ course, onClose }: { course?: Course; onClose: () => void }) {
  const create = useCreateCourse();
  const update = useUpdateCourse();
  const { register, handleSubmit, watch, setValue, trigger, formState } = useForm<CourseForm>({
    resolver: zodResolver(courseSchema),
    defaultValues: {
      title: course?.title ?? "",
      description: course?.description ?? "",
      category: course?.category ?? "",
      teacher: course?.teacher ?? "",
      credits: course?.credits ?? 0,
      startDate: course?.startDate ?? "",
      endDate: course?.endDate ?? "",
    },
  });
  const { errors } = formState;
  const setDate = (name: "startDate" | "endDate", value: string) => {
    setValue(name, value);
    if (formState.isSubmitted) trigger("endDate");
  };
  const submit = handleSubmit((data) =>
    course
      ? update.mutate({ id: course.id, data }, { onSuccess: onClose })
      : create.mutate(data, { onSuccess: onClose })
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{course ? "Edit course" : "New course"}</DialogTitle>
          </DialogHeader>
          <Field label="Title" error={errors.title?.message}>
            <Input {...register("title")} autoFocus />
          </Field>
          <div className="grid grid-cols-[1fr_6rem] gap-4">
            <Field label="Teacher" error={errors.teacher?.message}>
              <Input {...register("teacher")} />
            </Field>
            <Field label="Credits" error={errors.credits?.message}>
              <Input type="number" step="0.5" min="0" {...register("credits")} />
            </Field>
          </div>
          <CategoryPicker value={watch("category")} onChange={(v) => setValue("category", v)} />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Starts">
              <DatePicker value={watch("startDate")} onChange={(v) => setDate("startDate", v)} />
            </Field>
            <Field label="Ends" error={errors.endDate?.message}>
              <DatePicker value={watch("endDate")} onChange={(v) => setDate("endDate", v)} min={watch("startDate")} />
            </Field>
          </div>
          <Field label="Description" error={errors.description?.message}>
            <Textarea {...register("description")} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || update.isPending}>
              Save course
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: categories = [] } = useCategories();
  const create = useCreateCategory();
  const remove = useDeleteCategory();
  const [name, setName] = useState("");
  const add = () => {
    const n = name.trim();
    if (n) create.mutate(n, { onSuccess: () => { onChange(n); setName(""); } });
  };
  // A course can carry a category that is not in the list, such as a Tunghai department
  const extra = value && !categories.some((c) => c.name === value) ? [value] : [];
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Category</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        {[...extra.map((n) => ({ id: 0, name: n })), ...categories].map((c) => {
          const on = c.name === value;
          return (
            <span
              key={c.name}
              className={cn(
                "flex items-center rounded-full border text-sm font-semibold",
                on ? "border-primary bg-primary text-primary-foreground" : "border-input"
              )}
            >
              <button type="button" aria-pressed={on} onClick={() => onChange(on ? "" : c.name)} className="py-1 pl-3 pr-1.5">
                {c.name}
              </button>
              {c.id > 0 && (
                <button
                  type="button"
                  aria-label={`Delete category ${c.name}`}
                  onClick={() => remove.mutate(c.id)}
                  className="py-1 pr-2 opacity-60 hover:opacity-100"
                >
                  <X size={13} />
                </button>
              )}
              {!c.id && <span className="w-1.5" />}
            </span>
          );
        })}
        <Input
          aria-label="New category"
          placeholder="Add category"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          className="h-8 w-36 rounded-full"
        />
      </div>
    </fieldset>
  );
}
