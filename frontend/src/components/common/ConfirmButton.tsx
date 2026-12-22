import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Deletes on the second click; the first one only arms the button for a few seconds. */
export function ConfirmButton({
  label,
  confirmLabel = "Delete?",
  onConfirm,
  showLabel = false,
}: {
  label: string;
  confirmLabel?: string;
  onConfirm: () => void;
  showLabel?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Button
      type="button"
      size={armed || showLabel ? "sm" : "icon-sm"}
      variant={armed ? "destructive" : "ghost"}
      aria-label={armed ? `Confirm: ${label}` : label}
      title={label}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirmLabel : <><Trash2 /> {showLabel && label}</>}
    </Button>
  );
}
