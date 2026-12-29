import type { ComponentProps, ReactNode } from "react";

import { cn } from "../lib/utils.js";

const tones = {
  info: "text-muted-foreground",
  warning: "text-warning",
  error: "text-destructive",
  success: "text-success",
} as const;

export interface NoticeProps extends ComponentProps<"div"> {
  tone?: keyof typeof tones;
}

/** A message about this page: what went wrong, or what the reader should know first. Colour alone sets it apart. */
export function Notice({ tone = "info", className, ...props }: NoticeProps) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      data-slot="notice"
      className={cn("max-w-[65ch] text-[15px] leading-6 [overflow-wrap:anywhere]", tones[tone], className)}
      {...props}
    />
  );
}

export interface EmptyProps {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** What an empty list says: what will appear here and how to get the first one. */
export function Empty({ title, children, action, className }: EmptyProps) {
  return (
    <div data-slot="empty" className={cn("py-6", className)}>
      <p className="text-[15px] font-semibold">{title}</p>
      {children ? <div className="mt-1 max-w-[60ch] text-[15px] leading-6 text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export interface StatsProps {
  items: readonly { label: string; value: ReactNode; detail?: ReactNode }[];
  className?: string;
}

/** A row of figures that belong together. */
export function Stats({ items, className }: StatsProps) {
  return (
    <dl data-slot="stats" className={cn("flex flex-wrap gap-x-10 gap-y-4", className)}>
      {items.map(({ label, value, detail }) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-xl leading-7 font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">{value}</dd>
          {detail ? <dd className="text-sm text-muted-foreground">{detail}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Label and value lines, for facts that are read and not changed. */
export function Facts({ items, className }: { items: readonly { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl data-slot="facts" className={cn("divide-y text-sm", className)}>
      {items.map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-6 py-2.5 first:pt-0 last:pb-0">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
