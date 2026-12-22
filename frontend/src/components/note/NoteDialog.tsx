import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useCourses, useSaveNote, useUploadAttachment } from "@/hooks";
import { formatFileSize } from "@/lib/course";
import { noteSchema, type NoteForm } from "@/schemas";
import { toast } from "@/stores/toastStore";
import type { Note } from "@/types";

/** Creates or edits a note. Mount it only while it is open. */
export default function NoteDialog({
  note,
  courseId,
  onClose,
}: {
  note?: Note;
  courseId?: number;
  onClose: () => void;
}) {
  const { data: courses } = useCourses();
  const save = useSaveNote();
  const upload = useUploadAttachment();
  const [files, setFiles] = useState<File[]>([]);
  const form = useForm<NoteForm>({
    resolver: zodResolver(noteSchema),
    defaultValues: {
      title: note?.title ?? "",
      content: note?.content ?? "",
      courseId: note?.courseId ?? courseId ?? null,
    },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (data) => {
    let saved: Note;
    try {
      saved = await save.mutateAsync({ id: note?.id, data });
    } catch {
      return; // reported by the global error toast; the form stays open
    }
    // The note exists now, so a failed upload must not keep the form open and create it twice
    const failed: string[] = [];
    for (const file of files) {
      try {
        await upload.mutateAsync({ file, noteId: saved.id });
      } catch {
        failed.push(file.name);
      }
    }
    if (failed.length) toast(`Note saved, but not uploaded: ${failed.join(", ")}`, "error");
    onClose();
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{note ? "Edit note" : "New note"}</DialogTitle>
          </DialogHeader>
          <Field label="Title" error={errors.title?.message}>
            <Input {...form.register("title")} autoFocus />
          </Field>
          <Field label="Note" error={errors.content?.message}>
            <Textarea {...form.register("content")} className="min-h-56" />
          </Field>
          {/* Rendered once the courses are there, so the saved one is selectable */}
          {courses && (
            <Field label="Course" error={errors.courseId?.message}>
              <Select {...form.register("courseId")}>
                <option value="">No course</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="space-y-2">
            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-input px-3 text-[13px] font-semibold hover:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-ring">
              <Paperclip size={15} /> Attach files
              <input
                type="file"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  setFiles((f) => [...f, ...picked]);
                  e.target.value = "";
                }}
              />
            </label>
            {files.map((f, i) => (
              <p key={i} className="flex items-center gap-2 text-sm">
                <span className="truncate">{f.name}</span>
                <span className="shrink-0 text-muted-foreground">{formatFileSize(f.size)}</span>
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
                  className="rounded p-1 text-muted-foreground hover:bg-muted"
                >
                  <X size={14} />
                </button>
              </p>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save note"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
