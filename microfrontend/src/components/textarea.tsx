import type { ComponentProps } from "react";

import { cn } from "../lib/utils.js";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-24 w-full min-w-0 rounded-[10px] border border-input bg-transparent px-3 py-2 text-[15px] leading-6 transition-colors outline-none placeholder:text-muted-foreground/80 hover:border-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}
