import { X } from "lucide-react";
import { useToastStore } from "@/stores/toastStore";
import { cn } from "@/lib/utils";

export function Toaster() {
  const { toasts, dismiss } = useToastStore();
  return (
    <div aria-live="polite" className="fixed inset-x-4 bottom-20 z-[70] flex flex-col items-center gap-2 lg:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "flex max-w-md items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg animate-in fade-in-0 slide-in-from-bottom-2",
            t.tone === "error" ? "bg-destructive text-white" : "bg-foreground text-background"
          )}
        >
          {t.message}
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
