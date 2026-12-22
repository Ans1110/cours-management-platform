import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import DepartmentInput from "@/components/path/DepartmentInput";
import { useCatalogTerms, useCreatePath, useDepartmentPath, useDepartments, useEditPath, useSyncTerm } from "@/hooks";
import { fromDepartment, newId } from "@/lib/path";
import type { LearningPath } from "@/types";

/** Creates a path, or edits title and goal of the given one. Mount it only while it is open. */
export default function PathDialog({ path, onClose }: { path?: LearningPath; onClose: () => void }) {
  const navigate = useNavigate();
  const create = useCreatePath();
  const edit = useEditPath(path?.id ?? 0);
  const [title, setTitle] = useState(path?.title ?? "");
  const [goal, setGoal] = useState(path?.goal ?? "");
  const [dept, setDept] = useState("");
  const [deptText, setDeptText] = useState("");
  const [unknown, setUnknown] = useState(false);

  const { data: terms = [] } = useCatalogTerms();
  const { data: departments = [] } = useDepartments(path ? "" : (terms.find((t) => t.current && t.courses)?.term ?? ""));
  const { data: draft, isFetching } = useDepartmentPath(dept);
  const deptName = departments.find((d) => d.code === dept)?.name ?? "";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = { title: title.trim() || deptName, goal: goal.trim() };
    if (path) {
      edit((p) => ({ ...p, ...data }));
      onClose();
      return;
    }
    if (deptText.trim() && !dept) {
      setUnknown(true);
      return;
    }
    const stages = dept && draft ? fromDepartment(draft) : [{ id: newId(), title: "First steps", items: [] }];
    create.mutate({ ...data, stages }, { onSuccess: (p) => navigate(`/paths/${p.id}`) });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // Escape closes an open list of suggestions first
        onEscapeKeyDown={(e) => (e.target as HTMLElement).ariaExpanded === "true" && e.preventDefault()}
      >
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{path ? "Edit learning path" : "New learning path"}</DialogTitle>
            <DialogDescription>A goal, and the courses and resources that lead there step by step.</DialogDescription>
          </DialogHeader>
          {!path && (
            <div className="space-y-2">
              <Field label="Start from a department (optional)" error={unknown ? "Choose a department from the list, or clear this field." : undefined}>
                <DepartmentInput
                  departments={departments.filter((d) => /系$/.test(d.name))}
                  text={deptText}
                  placeholder="Type a name, such as 資工"
                  onChange={(text, d) => {
                    setDeptText(text);
                    setDept(d?.code ?? "");
                    setUnknown(false);
                  }}
                />
              </Field>
              {dept && (draft && !isFetching ? <Draft draft={draft} /> : <Loader2 className="size-4 animate-spin text-muted-foreground" />)}
            </div>
          )}
          <Field label="Title">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={deptName || "Become a backend developer"}
              maxLength={255}
              required={!deptName}
              autoFocus={!!path}
            />
          </Field>
          <Field label="Goal (optional)">
            <Textarea value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={5000} placeholder="What will you be able to do at the end?" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || (!!dept && (!draft || isFetching))}>
              {path ? "Save" : "Create path"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Draft({ draft }: { draft: NonNullable<ReturnType<typeof useDepartmentPath>["data"]> }) {
  const { data: terms = [] } = useCatalogTerms();
  const sync = useSyncTerm();
  const running = terms.find((t) => t.term === draft.missing)?.status === "running";
  const count = draft.stages.reduce((n, s) => n + s.courses.length, 0);
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">
        {count
          ? `${count} courses in ${draft.stages.length} stages, as offered in ${draft.terms.join(" and ")}. You can change everything later.`
          : "This department lists no required courses by year. The path will start empty."}
      </p>
      {draft.missing && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gold-soft px-3 py-2 text-gold-ink">
          <span className="font-semibold">{draft.missing} is not downloaded, so half of each year is missing.</span>
          <Button type="button" size="sm" disabled={running || sync.isPending} onClick={() => sync.mutate(draft.missing)}>
            {running ? <Loader2 className="animate-spin" /> : <Download />} {running ? "Downloading…" : "Download"}
          </Button>
        </div>
      )}
    </div>
  );
}
