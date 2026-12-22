import type { ReactNode } from "react";
import Logo from "@/components/common/Logo";
import { DAYS, PERIODS, runTime, slotStyle, weekdayOf } from "@/lib/timetable";
import { cn } from "@/lib/utils";

const periods = PERIODS.slice(1, 11); // 1 to 9, with the noon period
const days = DAYS.slice(0, 5);

// An example week: weekday, first row, number of rows, colour, name
const courses: [number, number, number, number, string][] = [
  [1, 6, 2, 0, "Linear Algebra"],
  [1, 8, 3, 3, "Data Structures"],
  [2, 6, 3, 1, "Economics"],
  [3, 1, 1, 6, "English"],
  [4, 10, 1, 7, "Tennis"],
  [5, 2, 3, 4, "Art History"],
  [5, 7, 2, 2, "Algorithms"],
];

const block = "rounded-lg animate-in fade-in-0 slide-in-from-top-3 duration-500 fill-mode-backwards";

/** The signed-out page: a week's timetable in which signing in is one of the blocks. */
export default function AuthWeek({ children }: { children: ReactNode }) {
  const today = weekdayOf(new Date());
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[4rem_repeat(5,minmax(0,1fr))] lg:grid-rows-[3rem_repeat(10,minmax(4.4rem,1fr))]">
      {/* The empty sheet */}
      <div aria-hidden="true" className="hidden lg:contents">
        <div className="border-b bg-card" style={{ gridArea: "1 / 1" }} />
        {days.map((d, i) => (
          <div
            key={d}
            className={cn(
              "flex items-center justify-center border-b border-l font-display text-lg font-semibold",
              today === i + 1 ? "bg-gold-soft text-gold-ink" : "bg-card"
            )}
            style={{ gridArea: `1 / ${i + 2}` }}
          >
            {d}
          </div>
        ))}
        {periods.map((p, r) => (
          <div
            key={p.id}
            className={cn("num flex flex-col items-center justify-center bg-card leading-none", r < 9 && "border-b")}
            style={{ gridArea: `${r + 2} / 1` }}
          >
            <span className="text-lg font-semibold">{p.id}</span>
            <span className="mt-1 text-xs text-muted-foreground">{p.start}</span>
          </div>
        ))}
        {periods.flatMap((p, r) =>
          days.map((d, i) => (
            <div
              key={p.id + d}
              className={cn("border-l", r < 9 && "border-b", p.id === "B" && "bg-secondary/60")}
              style={{ gridArea: `${r + 2} / ${i + 2}` }}
            />
          ))
        )}
        {courses.map(([day, row, span, color, name], i) => (
          <div
            key={name}
            className={cn(block, "m-1 overflow-hidden px-3 py-2 leading-tight")}
            style={{
              ...slotStyle(color),
              gridArea: `${row + 1} / ${day + 1} / span ${span}`,
              animationDelay: `${150 + i * 60}ms`,
            }}
          >
            <span className="block text-lg font-bold">{name}</span>
            <span className="num block font-medium">{runTime({ weekday: day, start: row, span, room: "" })}</span>
          </div>
        ))}
      </div>

      <header
        className={cn(
          block,
          "flex flex-col justify-between gap-8 bg-primary px-6 pb-14 pt-6 text-primary-foreground max-lg:rounded-none",
          "lg:col-[2/span_2] lg:row-[2/span_4] lg:m-1 lg:p-6"
        )}
      >
        <p className="flex items-center gap-2.5 font-display text-xl font-semibold">
          <Logo className="size-8 rounded-md ring-1 ring-white/30" /> Course Management
        </p>
        <p className="max-w-[15ch] font-display text-[2.6rem] font-semibold leading-none text-balance xl:text-6xl">
          Your whole term on one page.
        </p>
      </header>

      <main
        className={cn(
          block,
          "relative mx-3 -mt-8 mb-8 flex sm:mx-auto sm:max-w-md items-center justify-center border bg-card px-5 py-7 shadow-[0_18px_50px_-18px_rgb(23_35_29/0.35)]",
          "lg:col-[4/span_2] lg:row-[3/span_8] lg:m-1 lg:max-w-none lg:px-8"
        )}
        style={{ animationDelay: "80ms" }}
      >
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
