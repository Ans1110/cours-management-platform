import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import type { Department } from "@/types";
import { cn } from "@/lib/utils";

/** Matches letters in order, so that the usual short forms work: 資工 finds 資訊工程學系. */
function matches(name: string, text: string) {
  let at = 0;
  for (const ch of text) {
    at = name.indexOf(ch, at) + 1;
    if (!at) return false;
  }
  return true;
}

/** A text field that suggests departments. `onChange` gets the department, or undefined while none is chosen. */
export default function DepartmentInput({
  departments,
  text,
  onChange,
  ...props
}: {
  departments: Department[];
  text: string;
  onChange: (text: string, department?: Department) => void;
} & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const q = text.replace(/\s/g, "");
  const chosen = departments.some((d) => d.name === q);
  // Names containing the text as typed come first
  const found = departments
    .filter((d) => chosen || matches(d.name, q))
    .sort((a, b) => Number(b.name.includes(q)) - Number(a.name.includes(q)));
  const shown = open && found.length > 0;

  const pick = (d: Department) => {
    onChange(d.name, d);
    setOpen(false);
  };
  const highlight = (i: number) => {
    setActive(i);
    document.getElementById(`${listId}-${i}`)?.scrollIntoView({ block: "nearest" });
  };
  const show = () => {
    setActive(Math.max(0, found.findIndex((d) => d.name === q)));
    setOpen(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // Enter and arrows belong to the Chinese input method
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!shown) show();
      else highlight((active + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length);
    } else if (e.key === "Enter" && shown) {
      e.preventDefault();
      pick(found[active]);
    } else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div className="relative">
      <Input
        {...props}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${listId}-${active}` : undefined}
        autoComplete="off"
        value={text}
        onChange={(e) => {
          const value = e.target.value;
          onChange(value, departments.find((d) => d.name === value.trim()));
          setActive(0);
          setOpen(true);
        }}
        onClick={show}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {shown && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Departments"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-lg border bg-card py-1 shadow-xl"
        >
          {found.map((d, i) => (
            <li
              key={d.code}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keep the focus in the field, so that it does not close before the click
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(d)}
              onMouseMove={() => setActive(i)}
              className={cn("cursor-pointer px-3 py-2 text-sm", i === active && "bg-accent text-accent-foreground")}
            >
              {d.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
