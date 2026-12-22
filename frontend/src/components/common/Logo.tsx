import { cn } from "@/lib/utils";

/** A tiny timetable with one period lit up. */
export default function Logo({ className }: { className?: string }) {
  return <img src="/favicon.svg" alt="" className={cn("size-9 shrink-0", className)} />;
}
