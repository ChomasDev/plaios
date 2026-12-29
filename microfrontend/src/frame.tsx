import type { ReactNode } from "react";

import type { ComponentInstance } from "./types.js";

export interface MicrofrontendFrameProps {
  component: ComponentInstance;
  title: string;
  description: string;
  /** Buttons for the whole page, beside the title. */
  actions?: ReactNode;
  children: ReactNode;
}

/** The page every plugin draws in. A host window that already shows the title hides this header. */
export function MicrofrontendFrame({
  component,
  title,
  description,
  actions,
  children,
}: MicrofrontendFrameProps) {
  return (
    <div data-slot="frame" data-instance-id={component.instanceId} className="min-w-0 space-y-7 p-5 md:p-8">
      <header data-slot="frame-header" className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.025em] text-balance [overflow-wrap:anywhere]">
            {title}
          </h1>
          <p className="mt-1.5 max-w-[65ch] text-[15px] leading-6 text-pretty text-muted-foreground">
            {description}
          </p>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}
