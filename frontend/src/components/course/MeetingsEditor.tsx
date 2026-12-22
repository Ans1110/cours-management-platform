import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useSetMeetings } from "@/hooks";
import { DAYS, LONG_DAYS, PERIODS } from "@/lib/timetable";
import type { Course } from "@/types";
import { cn } from "@/lib/utils";

/** Weekly times of a self-made course: click the periods in which it meets. */
export default function MeetingsEditor({ course, onDone }: { course: Course; onDone: () => void }) {
  const save = useSetMeetings();
  const [slots, setSlots] = useState(() => new Set(course.meetings.map((m) => `${m.weekday}/${m.period}`)));
  const [room, setRoom] = useState(course.meetings[0]?.room ?? "");
  const toggle = (k: string) =>
    setSlots((s) => {
      const n = new Set(s);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  const submit = () => {
    const meetings = [...slots].map((k) => {
      const [weekday, period] = k.split("/");
      return { weekday: Number(weekday), period, room: room.trim() };
    });
    save.mutate({ id: course.id, meetings }, { onSuccess: onDone });
  };
  return (
    <div className="space-y-4">
      <div className="grid max-w-xl grid-cols-[3rem_repeat(7,1fr)] gap-1 text-center">
        <span />
        {DAYS.map((d) => (
          <span key={d} className="num font-semibold">
            {d}
          </span>
        ))}
        {PERIODS.map((p) => (
          <div key={p.id} className="contents">
            <span className="num self-center" title={p.start && `${p.start}–${p.end}`}>
              {p.id}
            </span>
            {DAYS.map((d, i) => {
              const k = `${i + 1}/${p.id}`;
              const on = slots.has(k);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${LONG_DAYS[i]}, period ${p.id}`}
                  onClick={() => toggle(k)}
                  className={cn("h-7 rounded", on ? "bg-primary" : "bg-muted hover:bg-secondary")}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Room">
          <Input value={room} onChange={(e) => setRoom(e.target.value)} maxLength={100} className="w-40" />
        </Field>
        <Button onClick={submit} disabled={save.isPending}>
          Save times
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
