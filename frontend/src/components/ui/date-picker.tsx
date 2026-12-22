import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { formatDay, parseDay, toDay } from "@/lib/course";
import { cn } from "@/lib/utils";

interface Props {
  /** YYYY-MM-DD, or "" for no date. */
  value: string;
  onChange: (value: string) => void;
  /** Days before this one cannot be picked. */
  min?: string;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

const navButton =
  "flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";

/** A date field with the app's own calendar instead of the browser's. */
export function DatePicker({ value, onChange, min, ...field }: Props) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseDay(value) : undefined;
  const today = toDay(new Date());

  const pick = (day: string) => {
    onChange(day);
    setOpen(false);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          {...field}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-base hover:bg-muted/60 aria-invalid:border-destructive data-[state=open]:border-primary sm:text-sm"
        >
          <span className={cn("truncate", !value && "text-muted-foreground")}>
            {value ? formatDay(value) : "Pick a date"}
          </span>
          <CalendarDays size={17} className="shrink-0 text-muted-foreground" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label="Choose a date"
          // Start on the selected day (or today), so arrow keys work right away
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).querySelector<HTMLElement>('td button[tabindex="0"]')?.focus();
          }}
          className="z-[60] rounded-xl border bg-card p-3 shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-98"
        >
          <DayPicker
            mode="single"
            required
            selected={selected}
            defaultMonth={selected ?? (min ? parseDay(min) : undefined)}
            onSelect={(d) => pick(toDay(d))}
            disabled={min ? { before: parseDay(min) } : undefined}
            weekStartsOn={1}
            showOutsideDays
            fixedWeeks
            components={{
              Chevron: ({ orientation }) =>
                orientation === "left" ? <ChevronLeft size={18} /> : <ChevronRight size={18} />,
            }}
            classNames={{
              months: "relative",
              month_caption: "flex h-8 items-center pl-2",
              caption_label: "font-display text-xl font-semibold leading-none",
              nav: "absolute right-0 top-0 flex",
              button_previous: navButton,
              button_next: navButton,
              month_grid: "mt-2 border-collapse",
              weekday: "size-9 pb-1 text-xs font-semibold text-muted-foreground",
              day: "p-0.5 text-center",
              day_button:
                "num flex size-9 items-center justify-center rounded-md text-base font-medium hover:bg-accent disabled:pointer-events-none",
              outside: "text-muted-foreground/60",
              disabled: "opacity-35",
              today: "[&>button]:bg-gold-soft [&>button]:font-bold [&>button]:text-gold-ink",
              selected:
                "[&>button]:bg-primary! [&>button]:font-bold [&>button]:text-primary-foreground!",
            }}
          />
          <div className="mt-2 flex justify-between border-t pt-2">
            <Button type="button" variant="ghost" size="sm" disabled={!value} onClick={() => pick("")}>
              Clear
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={!!min && today < min} onClick={() => pick(today)}>
              Today
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
