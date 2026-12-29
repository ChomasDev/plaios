export interface MainContext {
  userId: string;
  /** Optional language hint for labels and descriptions. */
  locale?: string;
  signal?: AbortSignal;
}

export interface MainSummary {
  title: string;
  /** A symbolic name from the host palette. Unknown names fall back to the interface icon. */
  icon?: string;
  description?: string;
  status?: "ok" | "attention" | "idle" | "busy";
  metrics?: readonly {
    label: string;
    value: string | number;
  }[];
  items?: readonly {
    id: string;
    title: string;
    detail?: string;
    /** A localizable alternative to detail. Include the UTC offset so each screen shows the same instant. */
    time?: { at: string; label?: string };
    status?: string;
  }[];
}

/** A cheap read-only summary for Main, independent of the full plugin UI. */
export interface MainContributor {
  mainSummary(context: MainContext): Promise<MainSummary>;
}

export interface MainEntry {
  instanceId: string;
  summary: MainSummary;
}

/** Does not expose component objects or management callbacks to consumers. */
export interface MainDirectory {
  summaries(context: MainContext): Promise<readonly MainEntry[]>;
}
