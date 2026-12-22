import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/input";
import { useSetCourseDates } from "@/hooks";
import { STATUS_LABEL, courseProgress, courseStatus, daysUntil, formatDay } from "@/lib/course";
import { termLabel } from "@/lib/timetable";
import type { Course } from "@/types";

/** How far a course has come, computed from its dates. Only the dates can be edited. */
export default function CourseProgress({ course }: { course: Course }) {
  const progress = courseProgress(course);
  const [editing, setEditing] = useState(progress === null);
  const left = course.endDate ? daysUntil(course.endDate) : 0;
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl">Progress</h2>
        {progress !== null && <span className="num text-3xl font-semibold">{progress}%</span>}
      </div>
      {progress !== null && (
        <>
          <div aria-hidden="true" className="mt-1 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-sm font-semibold">
            {STATUS_LABEL[courseStatus(course)]}
            {left > 0 && `, ${left} ${left === 1 ? "day" : "days"} left`}
          </p>
        </>
      )}
      {editing ? (
        <DatesForm course={course} onCancel={progress === null ? undefined : () => setEditing(false)} />
      ) : (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          {formatDay(course.startDate!)} to {formatDay(course.endDate!)}
          <Button variant="ghost" size="icon-sm" aria-label="Edit dates" title="Edit dates" onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
        </div>
      )}
    </section>
  );
}

function DatesForm({ course, onCancel }: { course: Course; onCancel?: () => void }) {
  const save = useSetCourseDates();
  const [startDate, setStart] = useState(course.startDate ?? "");
  const [endDate, setEnd] = useState(course.endDate ?? "");
  const [wholeTerm, setWholeTerm] = useState(true);
  const wrong = !!startDate && !!endDate && endDate < startDate;
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(
          { id: course.id, startDate, endDate, wholeTerm: wholeTerm && !!course.catalog },
          { onSuccess: onCancel }
        );
      }}
    >
      {!onCancel && (
        <p className="text-sm text-muted-foreground">Enter when the course starts and ends to see its progress.</p>
      )}
      <Field label="Starts">
        <DatePicker value={startDate} onChange={setStart} />
      </Field>
      <Field label="Ends" error={wrong ? "End date must not be before the start date" : undefined}>
        <DatePicker value={endDate} onChange={setEnd} min={startDate} />
      </Field>
      {course.catalog && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={wholeTerm}
            onChange={(e) => setWholeTerm(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          Use for all my {termLabel(course.catalog.term)} courses
        </label>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!startDate || !endDate || wrong || save.isPending}>
          Save dates
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
