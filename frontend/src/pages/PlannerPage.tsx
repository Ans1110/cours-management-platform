import { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, TriangleAlert } from "lucide-react";
import { ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import PageHeader from "@/components/common/PageHeader";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import { Loading } from "@/components/common/States";
import CatalogDetail from "@/components/planner/CatalogDetail";
import CatalogPanel from "@/components/planner/CatalogPanel";
import PlanDialog from "@/components/planner/PlanDialog";
import Timetable from "@/components/planner/Timetable";
import { importLegacySchedule, readLegacySchedule } from "@/components/planner/legacy";
import {
  useAddCatalogCourse,
  useAddCourseToPlan,
  useCatalogTerms,
  useCourses,
  useCurrentPlan,
  useDeleteCurriculum,
  useDuplicateCurriculum,
  useRemoveCourseFromPlan,
} from "@/hooks";
import { DAYS, courseColors, formatMeetings, roomsOf, slotStyle, termLabel } from "@/lib/timetable";
import { usePlanStore } from "@/stores/planStore";
import { toast } from "@/stores/toastStore";
import type { CatalogCourse, CatalogFilters, Course } from "@/types";
import { cn } from "@/lib/utils";

const NO_FILTERS: CatalogFilters = {
  q: "", dept: "", college: "", kind: "", day: "", period: "", open: false, fits: false, sort: "",
};

export default function PlannerPage() {
  const queryClient = useQueryClient();
  const { plans, plan, isLoading } = useCurrentPlan();
  const setPlanId = usePlanStore((s) => s.setPlanId);
  const { data: terms } = useCatalogTerms();
  const { data: allCourses } = useCourses();

  // Learning paths link here with a course name to look for
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";
  const [filters, setFilters] = useState({ ...NO_FILTERS, q: query });
  const [pickedTerm, setPickedTerm] = useState("");
  const [preview, setPreview] = useState<CatalogCourse | null>(null);
  const [detail, setDetail] = useState<CatalogCourse | null>(null);
  const [clash, setClash] = useState<{ course: CatalogCourse; titles: string[] } | null>(null);
  const [dialog, setDialog] = useState<"new" | "edit" | null>(null);
  const [tab, setTab] = useState<"week" | "find">(query ? "find" : "week");

  const add = useAddCatalogCourse();
  const addOwn = useAddCourseToPlan();
  const removeCourse = useRemoveCourseFromPlan();
  const duplicate = useDuplicateCurriculum();
  const deletePlan = useDeleteCurriculum();

  const legacy = useMemo(() => readLegacySchedule(allCourses ?? []), [allCourses]);
  const importLegacy = useMutation({
    mutationFn: () => importLegacySchedule(legacy),
    onSuccess: (p) => {
      setPlanId(p.id);
      queryClient.invalidateQueries({ queryKey: ["curriculums"] });
      queryClient.invalidateQueries({ queryKey: ["courses"] });
    },
  });

  const term = plan?.term || pickedTerm || terms?.find((t) => t.current)?.term || "";
  const changeFilters = useCallback(
    (change: Partial<CatalogFilters>) => setFilters((f) => ({ ...f, ...change })),
    []
  );

  const addCourse = (course: CatalogCourse, force = false) =>
    add.mutate(
      { planId: plan?.id, term: course.term, catalogId: course.id, force },
      {
        onSuccess: () => {
          setPreview(null);
          setDetail(null);
          setClash(null);
          toast(`Added ${course.name}`);
        },
        onError: (e) => {
          const found = e instanceof ApiError ? (e.data.conflicts as { title: string }[] | undefined) : undefined;
          if (found) setClash({ course, titles: found.map((c) => c.title) });
        },
      }
    );

  const remove = (course: Course) =>
    plan &&
    removeCourse.mutate(
      { planId: plan.id, courseId: course.id },
      { onSuccess: () => { setDetail(null); toast(`Removed ${course.title}`); } }
    );

  if (isLoading) return <Loading label="Loading your plan" />;

  const courses = plan?.courses ?? [];
  const colors = courseColors(courses);
  const others = (allCourses ?? []).filter(
    (c) => !c.catalogId && !courses.some((p) => p.id === c.id)
  );
  const clashDays = [...new Set(plan?.conflicts.map((c) => DAYS[c.weekday - 1]))];

  return (
    <div className="space-y-4">
      <PageHeader
        title={plan?.title ?? "Planner"}
        subtitle={
          plan ? (
            <>
              {plan.term ? termLabel(plan.term) : "Any term"} · {courses.length}{" "}
              {courses.length === 1 ? "course" : "courses"} ·{" "}
              <b className="text-foreground">{plan.totalCredits} credits</b>
            </>
          ) : (
            "Search Tunghai courses and add them to your week."
          )
        }
      >
        {plans.length > 1 && (
          <Select
            aria-label="Open plan"
            value={plan?.id}
            onChange={(e) => setPlanId(Number(e.target.value))}
            className="w-auto max-w-56"
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} {p.term && `(${p.term})`}
              </option>
            ))}
          </Select>
        )}
        {plan && (
          <>
            <Button variant="ghost" size="icon-sm" aria-label="Edit plan" title="Edit plan" onClick={() => setDialog("edit")}>
              <Pencil />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Duplicate plan"
              title="Duplicate plan"
              disabled={duplicate.isPending}
              onClick={() => duplicate.mutate(plan.id)}
            >
              <Copy />
            </Button>
            <ConfirmButton label="Delete plan" onConfirm={() => deletePlan.mutate(plan.id)} />
          </>
        )}
        <Button variant="outline" onClick={() => setDialog("new")}>
          <Plus /> New plan
        </Button>
      </PageHeader>

      {legacy.size > 0 && !importLegacy.isSuccess && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gold-soft px-4 py-3 text-gold-ink">
          <p className="font-semibold">
            Your old weekly schedule is still saved in this browser. Move it into a plan to keep it.
          </p>
          <Button size="sm" onClick={() => importLegacy.mutate()} disabled={importLegacy.isPending}>
            Move schedule
          </Button>
        </div>
      )}
      {clashDays.length > 0 && (
        <p className="flex items-center gap-2 rounded-lg bg-destructive-soft px-4 py-2.5 font-semibold text-destructive">
          <TriangleAlert size={18} className="shrink-0" />
          Some courses meet at the same time on {clashDays.join(", ")}. They are outlined in red.
        </p>
      )}

      <div role="group" aria-label="View" className="grid grid-cols-2 rounded-lg bg-secondary p-1 xl:hidden">
        {(["week", "find"] as const).map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={cn("rounded-md py-1.5 font-semibold", tab === t ? "bg-card shadow-sm" : "text-muted-foreground")}
          >
            {t === "week" ? "Timetable" : "Find courses"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className={cn("min-w-0 space-y-4", tab !== "week" && "max-xl:hidden")}>
          <Timetable
            courses={courses}
            preview={preview}
            selected={filters}
            onPickSlot={(day, period) => {
              const same = filters.day === String(day) && filters.period === period;
              changeFilters(same ? { day: "", period: "" } : { day: String(day), period });
              if (!same) setTab("find");
            }}
            onOpenCourse={(c) => c.catalog && setDetail(c.catalog)}
          />

          {courses.length > 0 && (
            <ul className="divide-y rounded-xl border bg-card">
              {courses.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                  <span
                    className="num flex h-8 w-14 shrink-0 items-center justify-center rounded-md font-semibold"
                    style={slotStyle(colors.get(c.id))}
                  >
                    {c.code || "Own"}
                  </span>
                  <Link to={`/courses/${c.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className={cn("font-semibold", c.catalog?.cancelled && "line-through")}>{c.title}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {c.catalog?.cancelled
                        ? "Cancelled by the university"
                        : [formatMeetings(c.meetings) || "No fixed time", roomsOf(c.meetings), c.teacher]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                  </Link>
                  <span className="num shrink-0">{c.credits} cr</span>
                  <ConfirmButton label={`Remove ${c.title}`} confirmLabel="Remove?" onConfirm={() => remove(c)} />
                </li>
              ))}
            </ul>
          )}
          {plan && others.length > 0 && (
            <Select
              aria-label="Add one of my own courses"
              value=""
              onChange={(e) => addOwn.mutate({ planId: plan.id, courseId: Number(e.target.value) })}
              className="w-auto max-w-full"
            >
              <option value="">Add one of my own courses…</option>
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div
          className={cn(
            "min-w-0 xl:sticky xl:top-6 xl:h-[calc(100dvh-9.5rem)] xl:min-h-[32rem] [&>section]:h-full max-xl:[&>section]:min-h-[28rem]",
            tab !== "find" && "max-xl:hidden"
          )}
        >
          {term || !terms ? (
            <CatalogPanel
              term={term}
              onTermChange={plan?.term ? undefined : setPickedTerm}
              plan={plan}
              filters={filters}
              onFilters={changeFilters}
              onPreview={setPreview}
              onOpen={setDetail}
              onAdd={(c) => addCourse(c)}
              addingId={add.isPending ? add.variables.catalogId : undefined}
            />
          ) : null}
        </div>
      </div>

      <CatalogDetail
        course={detail}
        inPlan={courses.find((c) => c.catalogId === detail?.id)}
        onClose={() => setDetail(null)}
        onAdd={(c) => addCourse(c)}
        onRemove={remove}
      />
      {dialog && <PlanDialog plan={dialog === "edit" ? plan : undefined} onClose={() => setDialog(null)} />}
      <Dialog open={!!clash} onOpenChange={(open) => !open && setClash(null)}>
        {clash && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>This clashes with your timetable</DialogTitle>
              <DialogDescription className="text-base">
                {clash.course.name} ({formatMeetings(clash.course.meetings)}) meets at the same time as{" "}
                {clash.titles.join(" and ")}.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setClash(null)}>
                Cancel
              </Button>
              <Button onClick={() => addCourse(clash.course, true)} disabled={add.isPending}>
                Add anyway
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
