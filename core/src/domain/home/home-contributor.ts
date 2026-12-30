export interface HomeContext {
  userId: string;
  /** Optional language hint for titles and details. */
  locale?: string;
  signal?: AbortSignal;
}

/**
 * Something the owner should see without opening the component.
 * `todo` waits for the owner, `news` is worth knowing, `scheduled` will happen by itself.
 */
export interface HomeItem {
  id: string;
  kind: "todo" | "news" | "scheduled";
  title: string;
  detail?: string;
  /** The exact text the owner answers about, such as a command line. Shown whole, as it is written. */
  code?: string;
  /** When it is due, happened or will happen. Include the UTC offset. */
  at?: string;
  /**
   * Answers the owner can give in place. A todo without choices is simply ticked as done.
   * A choice's prompt is offered in the chat after it is picked.
   */
  choices?: readonly { id: string; label: string; prompt?: string }[];
  /** Enters the chat only when the owner chooses it, to hand the item to the agent. */
  prompt?: string;
  /** Where the item comes from, for example a pull request. HTTPS only. */
  url?: string;
  /**
   * The query that makes the contributor's own page show this item, for example `job=abc`.
   * The host adds it to the address when the owner opens the item.
   */
  page?: string;
}

/** Numbers the owner keeps an eye on, such as spending or builds: a figure, its recent days, or a short list. */
export interface HomeOverview {
  title: string;
  value?: string;
  detail?: string;
  /** One value per day or period, oldest first. `text` says it in words. */
  trend?: readonly { label: string; value: number; text: string }[];
  items?: readonly {
    id: string;
    title: string;
    detail?: string;
    status?: "ok" | "attention" | "idle";
    /** When it happened. Include the UTC offset. */
    at?: string;
    /** HTTPS only. */
    url?: string;
  }[];
}

/** Items name private things: the host shows them to the owner and gives them to nobody else. */
export interface HomeContributor {
  homeItems(context: HomeContext): Promise<readonly HomeItem[]>;
  /** Stays on the home, unlike an item. Nothing to show yet: return undefined. */
  homeOverview?(context: HomeContext): Promise<HomeOverview | undefined>;
  /**
   * The owner ticked a todo, or picked `choice`. Resolves to false when it no longer applies.
   * News needs nothing here: the host remembers what the owner has already seen, by item id.
   */
  settleHomeItem?(context: HomeContext, id: string, choice?: string): Promise<boolean>;
}

export interface HomeEntry extends HomeItem {
  instanceId: string;
  /** Whether the owner can tick or answer it here. */
  settleable: boolean;
}

export interface HomeOverviewEntry extends HomeOverview {
  instanceId: string;
}

export interface HomeAnswer {
  instanceId: string;
  id: string;
  choice?: string;
}
