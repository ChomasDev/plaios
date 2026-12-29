import type { ReactNode } from "react";

import { cn } from "../lib/utils.js";

export interface SegmentedProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly { value: Value; label: ReactNode }[];
  onChange(value: NoInfer<Value>): void;
  className?: string;
}

/** A few alternatives in one row: a period, a view, a filter. */
export function Segmented<Value extends string>({ label, value, options, onChange, className }: SegmentedProps<Value>) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="segmented"
      className={cn("inline-flex max-w-full gap-0.5 overflow-x-auto rounded-xl bg-muted p-[3px]", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="flex h-[30px] shrink-0 items-center gap-1.5 rounded-[9px] px-3 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
