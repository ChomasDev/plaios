import type { ComponentProps } from "react";

import { cn } from "../lib/utils.js";

/** The browser's own select, so its menu stays right on every device, with the look of an Input. */
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <span className={cn("relative inline-grid w-full min-w-0 items-center", className)}>
      <select
        data-slot="select"
        className="h-10 w-full min-w-0 cursor-pointer appearance-none truncate rounded-[10px] border border-input bg-background pr-9 pl-3 text-[15px] transition-colors outline-none hover:border-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50"
        {...props}
      >
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute right-3 size-4 text-muted-foreground"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}
