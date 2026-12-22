import { useDeferredValue, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useCatalogSearch, useCatalogTerms, useCourses } from "@/hooks";
import { newId } from "@/lib/path";
import type { CatalogFilters, PathItem } from "@/types";
import { cn } from "@/lib/utils";

const EMPTY: PathItem = { id: "", kind: "course", title: "", credits: 0, url: "", note: "", done: false, courseId: null };

/** Adds an item to a stage, or edits the given one. Mount it only while it is open. */
export default function ItemDialog({
  item,
  onSave,
  onClose,
}: {
  item?: PathItem;
  onSave: (item: PathItem) => void;
  onClose: () => void;
}) {
  const [v, setV] = useState<PathItem>(item ?? EMPTY);
  const set = (change: Partial<PathItem>) => setV((old) => ({ ...old, ...change }));
  const badUrl = !!v.url && !/^https?:\/\/\S+\.\S+/i.test(v.url.trim());

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (badUrl || !v.title.trim()) return;
    onSave({ ...v, id: v.id || newId(), title: v.title.trim(), url: v.url.trim() });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{item ? "Edit step" : "Add step"}</DialogTitle>
          </DialogHeader>
          <div role="group" aria-label="Type" className="grid grid-cols-2 rounded-lg bg-secondary p-1">
            {(["course", "resource"] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={v.kind === k}
                onClick={() => set({ kind: k, courseId: null })}
                className={cn("rounded-md py-1.5 font-semibold", v.kind === k ? "bg-card shadow-sm" : "text-muted-foreground")}
              >
                {k === "course" ? "Course" : "Book, video or link"}
              </button>
            ))}
          </div>
          <Field label="Title">
            <Input
              value={v.title}
              onChange={(e) => set({ title: e.target.value, courseId: null })}
              maxLength={255}
              required
              autoFocus
              autoComplete="off"
            />
          </Field>
          {v.kind === "course" && <Suggestions text={v.title} onPick={set} />}
          {v.kind === "course" && (
            <Field label="Credits" className="w-28">
              <Input type="number" min="0" max="99" step="0.5" value={v.credits} onChange={(e) => set({ credits: Number(e.target.value) })} />
            </Field>
          )}
          <Field label="Link (optional)" error={badUrl ? "Enter a full address, such as https://example.com" : undefined}>
            <Input type="text" inputMode="url" value={v.url} onChange={(e) => set({ url: e.target.value })} maxLength={2000} placeholder="https://" />
          </Field>
          <Field label="Note (optional)">
            <Textarea value={v.note} onChange={(e) => set({ note: e.target.value })} maxLength={2000} className="min-h-16" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!v.title.trim() || badUrl}>
              {item ? "Save" : "Add step"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Matching courses of the user and of this term's Tunghai catalog. */
function Suggestions({ text, onPick }: { text: string; onPick: (change: Partial<PathItem>) => void }) {
  const q = useDeferredValue(text.trim());
  const { data: own = [] } = useCourses();
  const { data: terms = [] } = useCatalogTerms();
  const term = terms.find((t) => t.current && t.courses)?.term ?? "";
  const filters: CatalogFilters = { q, dept: "", college: "", kind: "", day: "", period: "", open: false, fits: false, sort: "name" };
  const { data } = useCatalogSearch(term, filters, undefined, q.length > 0);
  if (!q) return null;

  const seen = new Set([q]);
  const add = (title: string) => !seen.has(title) && !!seen.add(title);
  const mine = own.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()) && add(c.title));
  const catalog = (data?.pages[0].items ?? []).filter((c) => add(c.name));
  const all = [
    ...mine.map((c) => ({ key: `o${c.id}`, title: c.title, info: "My course", credits: c.credits, courseId: c.id })),
    ...catalog.map((c) => ({ key: `c${c.id}`, title: c.name, info: c.deptName, credits: c.credits, courseId: null })),
  ].slice(0, 6);
  if (!all.length) return null;
  return (
    <ul aria-label="Suggestions" className="-mt-2 divide-y overflow-hidden rounded-lg border">
      {all.map((s) => (
        <li key={s.key}>
          <button
            type="button"
            onClick={() => onPick({ title: s.title, credits: s.credits, courseId: s.courseId })}
            className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left hover:bg-accent"
          >
            <span className="font-semibold">{s.title}</span>
            <span className="shrink-0 text-sm text-muted-foreground">
              {s.info}, {s.credits} cr
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
