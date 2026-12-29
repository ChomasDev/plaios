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
}

/** Items name private things: the host shows them to the owner and gives them to nobody else. */
export interface HomeContributor {
  homeItems(context: HomeContext): Promise<readonly HomeItem[]>;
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

export interface HomeAnswer {
  instanceId: string;
  id: string;
  choice?: string;
}
