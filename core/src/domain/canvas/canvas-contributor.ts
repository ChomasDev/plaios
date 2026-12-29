export interface CanvasContext {
  userId: string;
  signal?: AbortSignal;
}

/** One active suggestion. A prompt enters the chat only when the owner chooses it. */
export interface CanvasSuggestion {
  id: string;
  title: string;
  prompt: string;
  /** Local minutes after midnight, 0 to 1439. */
  minuteOfDay: number;
  /** Sunday is 0. Omit or leave empty for every day. */
  weekdays?: readonly number[];
  /** IANA time zone. Defaults to the owner's local clock. */
  timezone?: string;
  detail?: string;
}

export interface CanvasContributor {
  canvasSuggestions(context: CanvasContext): Promise<readonly CanvasSuggestion[]>;
  dismissCanvasSuggestion?(context: CanvasContext, id: string): Promise<boolean>;
}

export interface CanvasEntry extends CanvasSuggestion {
  instanceId: string;
  dismissible: boolean;
}

export interface CanvasDismissal {
  instanceId: string;
  id: string;
}

/** Host access to suggestions without loading components' management interfaces. */
export interface CanvasDirectory {
  suggestions(context: CanvasContext): Promise<readonly CanvasEntry[]>;
  dismiss(context: CanvasContext, target: CanvasDismissal): Promise<boolean>;
}
