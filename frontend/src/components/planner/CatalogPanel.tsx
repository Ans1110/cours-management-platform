import { useEffect, useMemo, useState } from "react";
import { Check, Download, Loader2, Plus, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Empty } from "@/components/common/States";
import { useCatalogSearch, useCatalogTerms, useDepartments, useSyncTerm } from "@/hooks";
import { DAYS, PERIODS, clashes, formatMeetings, roomsOf, termLabel } from "@/lib/timetable";
import { KIND_LABEL } from "@/lib/course";
import type { CatalogCourse, CatalogFilters, Plan } from "@/types";
import { cn } from "@/lib/utils";

interface Props {
  term: string;
  onTermChange?: (term: string) => void;
  plan?: Plan;
  filters: CatalogFilters;
  onFilters: (change: Partial<CatalogFilters>) => void;
  onPreview: (course: CatalogCourse | null) => void;
  onOpen: (course: CatalogCourse) => void;
  onAdd: (course: CatalogCourse) => void;
  addingId?: number;
}

export default function CatalogPanel(props: Props) {
  const { term, onTermChange, plan, filters, onFilters, onPreview, onOpen, onAdd, addingId } = props;
  const { data: terms = [], error: termsError } = useCatalogTerms();
  const sync = useSyncTerm();
  const info = terms.find((t) => t.term === term);
  const ready = !!info && info.courses > 0;

  // Search as you type, but wait for a pause
  const [text, setText] = useState(filters.q);
  useEffect(() => {
    const t = setTimeout(() => text !== filters.q && onFilters({ q: text }), 250);
    return () => clearTimeout(t);
  }, [text, filters.q, onFilters]);

  const { data: departments = [] } = useDepartments(ready ? term : "");
  const search = useCatalogSearch(term, filters, plan?.id, ready);
  const items = search.data?.pages.flatMap((p) => p.items) ?? [];
  const total = search.data?.pages[0].total ?? 0;

  const groups = useMemo(() => {
    const m = new Map<string, typeof departments>();
    for (const d of departments) {
      const key = d.collegeName || "University-wide";
      m.set(key, [...(m.get(key) ?? []), d]);
    }
    return [...m];
  }, [departments]);

  const added = new Set(plan?.courses.map((c) => c.catalogId));
  const busy = plan?.courses.filter((c) => !c.catalog?.cancelled) ?? [];
  const running = info?.status === "running";

  return (
    <section aria-label="Find courses" className="flex min-h-0 flex-col rounded-xl border bg-card">
      <div className="space-y-2.5 border-b p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl leading-none">Find courses</h2>
          {onTermChange ? (
            <Select
              aria-label="Term"
              value={term}
              onChange={(e) => onTermChange(e.target.value)}
              className="h-8 w-auto"
            >
              {terms.map((t) => (
                <option key={t.term} value={t.term}>
                  {termLabel(t.term)}
                </option>
              ))}
            </Select>
          ) : (
            <span className="num text-base text-muted-foreground">{termLabel(term)}</span>
          )}
        </div>
        <div className="relative">
          <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search Tunghai courses"
            placeholder="Course, teacher, code or class, e.g. 資料結構"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            aria-label="Department"
            value={filters.college ? `c:${filters.college}` : filters.dept}
            onChange={(e) => {
              const v = e.target.value;
              onFilters(v.startsWith("c:") ? { college: v.slice(2), dept: "" } : { college: "", dept: v });
            }}
          >
            <option value="">All departments</option>
            {groups.map(([name, list]) => (
              <optgroup key={name} label={name}>
                {list[0].college && <option value={`c:${list[0].college}`}>{name} (all)</option>}
                {list.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.name} ({d.courses})
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
          <Select aria-label="Type" value={filters.kind} onChange={(e) => onFilters({ kind: e.target.value })}>
            <option value="">Any type</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select aria-label="Day" value={filters.day} onChange={(e) => onFilters({ day: e.target.value })}>
              <option value="">Day</option>
              {DAYS.map((d, i) => (
                <option key={d} value={i + 1}>
                  {d}
                </option>
              ))}
            </Select>
            <Select aria-label="Period" value={filters.period} onChange={(e) => onFilters({ period: e.target.value })}>
              <option value="">Time</option>
              {PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} {p.start && `· ${p.start}`}
                </option>
              ))}
            </Select>
          </div>
          <Select aria-label="Sort by" value={filters.sort} onChange={(e) => onFilters({ sort: e.target.value })}>
            <option value="">Sort by code</option>
            <option value="name">Sort by name</option>
            <option value="seats">Most seats left</option>
            <option value="popular">Most popular</option>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2">
          <Toggle on={filters.fits} disabled={!busy.length} onClick={() => onFilters({ fits: !filters.fits })}>
            Fits my timetable
          </Toggle>
          <Toggle on={filters.open} onClick={() => onFilters({ open: !filters.open })}>
            Seats left
          </Toggle>
          {(filters.day || filters.period) && (
            <button
              onClick={() => onFilters({ day: "", period: "" })}
              className="flex items-center gap-1 rounded-full bg-gold-soft px-3 py-1 text-sm font-semibold text-gold-ink"
            >
              {[filters.day && DAYS[Number(filters.day) - 1], filters.period && `period ${filters.period}`]
                .filter(Boolean)
                .join(", ")}
              <X size={14} aria-label="Clear time filter" />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" onMouseLeave={() => onPreview(null)}>
        {termsError ? (
          <div className="p-4">
            <Empty title="Courses are unavailable">{termsError.message}</Empty>
          </div>
        ) : !info ? (
          <Spinner label="Loading terms" />
        ) : !ready ? (
          <div className="p-4">
            <Empty title={running ? "Downloading courses…" : `No courses for ${term} yet`}>
              <p>
                {running
                  ? "Getting the course list from Tunghai University. This takes about 15 seconds."
                  : info.status === "failed"
                    ? "The last download did not finish. Try again in a moment."
                    : "Download this term’s course list from Tunghai University to search it."}
              </p>
              {!running && (
                <Button onClick={() => sync.mutate(term)} disabled={sync.isPending}>
                  <Download /> Download courses
                </Button>
              )}
            </Empty>
          </div>
        ) : search.isPending ? (
          <Spinner label="Searching" />
        ) : search.isError ? (
          <div className="p-4">
            <Empty title="Search failed">{search.error.message}</Empty>
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <Empty title="No matching courses">Try fewer filters or a shorter search.</Empty>
          </div>
        ) : (
          <>
            <ul className={cn("divide-y transition-opacity", search.isPlaceholderData && "opacity-50")}>
              {items.map((c) => (
                <Row
                  key={c.id}
                  course={c}
                  added={added.has(c.id)}
                  clash={!added.has(c.id) && busy.some((b) => clashes(b.meetings, c.meetings))}
                  adding={addingId === c.id}
                  onPreview={onPreview}
                  onOpen={onOpen}
                  onAdd={onAdd}
                />
              ))}
            </ul>
            {search.hasNextPage && (
              <div className="p-3">
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={search.isFetchingNextPage}
                  onClick={() => search.fetchNextPage()}
                >
                  {search.isFetchingNextPage && <Loader2 className="animate-spin" />}
                  Show more
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {ready && (
        <footer className="flex items-center justify-between gap-2 border-t px-3 py-1.5 text-sm text-muted-foreground">
          <span>
            <b className="num text-base text-foreground">{total.toLocaleString()}</b> courses
          </span>
          <button
            onClick={() => sync.mutate(term)}
            disabled={running || sync.isPending}
            title="Get the latest seats, times and rooms"
            className="flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-muted hover:text-foreground disabled:pointer-events-none"
          >
            <RefreshCw size={14} className={cn(running && "animate-spin")} />
            {running ? "Updating…" : `Updated ${ago(info.syncedAt)}`}
          </button>
        </footer>
      )}
    </section>
  );
}

function Row({
  course: c,
  added,
  clash,
  adding,
  onPreview,
  onOpen,
  onAdd,
}: {
  course: CatalogCourse;
  added: boolean;
  clash: boolean;
  adding: boolean;
} & Pick<Props, "onPreview" | "onOpen" | "onAdd">) {
  const left = c.capacity - c.enrolled;
  const show = () => onPreview(added ? null : c);
  return (
    <li className="flex gap-2 px-3 py-2.5 hover:bg-muted/70" onMouseEnter={show} onFocus={show} onBlur={() => onPreview(null)}>
      <button onClick={() => onOpen(c)} className="min-w-0 flex-1 text-left">
        <span className="flex items-baseline gap-2">
          <span className="num text-base font-semibold text-muted-foreground">{c.code}</span>
          <span className="font-bold leading-snug">{c.name}</span>
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {[c.teachers, c.deptName, c.classGroup].filter(Boolean).join(" · ")}
        </span>
        <span className="mt-0.5 flex flex-wrap gap-x-3 text-sm">
          <span className={cn("font-semibold", clash && "text-destructive")}>
            {formatMeetings(c.meetings) || "No fixed time"}
            {clash && " (clash)"}
          </span>
          <span className="text-muted-foreground">{roomsOf(c.meetings)}</span>
        </span>
      </button>
      <div className="flex w-16 shrink-0 flex-col items-end justify-between gap-1">
        <Button
          size="icon-sm"
          variant={added ? "secondary" : clash ? "outline" : "default"}
          disabled={added || adding}
          onClick={() => onAdd(c)}
          aria-label={added ? `${c.name} is in your plan` : `Add ${c.name}`}
        >
          {added ? <Check /> : adding ? <Loader2 className="animate-spin" /> : <Plus />}
        </Button>
        <span className="num text-right text-sm leading-tight">
          {c.credits} cr
          <span className={cn("block", left > 0 ? "text-muted-foreground" : "font-semibold text-destructive")}>
            {left > 0 ? `${left} left` : "Full"}
          </span>
        </span>
      </div>
    </li>
  );
}

function Toggle({
  on,
  children,
  ...props
}: { on: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "rounded-full border px-3 py-1 text-sm font-semibold transition-colors disabled:opacity-50",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-muted"
      )}
      {...props}
    >
      {children}
    </button>
  );
}

const Spinner = ({ label }: { label: string }) => (
  <p role="status" className="flex items-center justify-center gap-2 p-10 text-muted-foreground">
    <Loader2 className="size-5 animate-spin" /> {label}…
  </p>
);

function ago(iso: string | null) {
  if (!iso) return "never";
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} days ago`;
}
