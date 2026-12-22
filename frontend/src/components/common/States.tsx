import { Loader2 } from "lucide-react";
import type { ReactNode } from "react";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex h-48 items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="size-5 animate-spin" /> {label}…
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-input px-6 py-12 text-center">
      <p className="font-display text-xl font-semibold">{title}</p>
      {children && <div className="max-w-sm space-y-4 text-muted-foreground">{children}</div>}
    </div>
  );
}
