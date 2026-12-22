import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useCatalogTerms, useCreateCurriculum, useUpdateCurriculum } from "@/hooks";
import { termLabel } from "@/lib/timetable";
import type { Plan } from "@/types";

/** Creates a plan, or edits the given one. Mount it only while it is open. */
export default function PlanDialog({ plan, onClose }: { plan?: Plan; onClose: () => void }) {
  const { data: terms = [] } = useCatalogTerms();
  const [title, setTitle] = useState(plan?.title ?? "");
  const [goal, setGoal] = useState(plan?.goal ?? "");
  const [pickedTerm, setTerm] = useState<string | null>(plan ? plan.term : null);
  const term = pickedTerm ?? terms.find((t) => t.current)?.term ?? "";
  const create = useCreateCurriculum();
  const update = useUpdateCurriculum();
  // Catalog courses belong to one term, so it is fixed once the plan has any.
  const locked = !!plan?.courses.some((c) => c.catalogId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const data = { title: title.trim(), goal, term };
    if (plan) update.mutate({ id: plan.id, data }, { onSuccess: onClose });
    else create.mutate(data, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{plan ? "Edit plan" : "New plan"}</DialogTitle>
            <DialogDescription>
              Make several plans for one term to compare different timetables.
            </DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Plan A" maxLength={255} required autoFocus />
          </Field>
          <Field label="Term">
            <Select value={term} onChange={(e) => setTerm(e.target.value)} disabled={locked}>
              <option value="">Not tied to a term</option>
              {plan?.term && !terms.some((t) => t.term === plan.term) && (
                <option value={plan.term}>{termLabel(plan.term)}</option>
              )}
              {terms.map((t) => (
                <option key={t.term} value={t.term}>
                  {termLabel(t.term)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Goal (optional)">
            <Textarea value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={5000} placeholder="Finish the core requirements" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim() || create.isPending || update.isPending}>
              {plan ? "Save" : "Create plan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
