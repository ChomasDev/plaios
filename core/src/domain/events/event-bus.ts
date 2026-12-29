import type { ModelUsage } from "../ai/ai-provider.js";

/** Aggregated reports for one exact model ID. Token counts sum the known values only. */
export interface TurnModelUsage extends ModelUsage {
  /** At least one report lacked input or output tokens, even if both sums are present. */
  incomplete: boolean;
}

/** Content-free counters shared by turn.completed and host telemetry. */
export interface TurnUsage {
  /** A single model ID, "multiple" for mixed turns, or "none" for a local turn. */
  model?: string;
  /** The route for the turn as a whole, not necessarily the tier of every model. */
  modelTier?: string;
  modelCalls?: number;
  toolCalls?: number;
  inputTokens?: number;
  outputTokens?: number;
  estimatedTokens?: boolean;
  /** One row per model. The same calls and tokens are already included in the turn totals. */
  modelUsage?: readonly TurnModelUsage[];
}

/** Only application-level facts belong here. Keep secrets and model internals out. */
export interface EventInput {
  type: string;
  userId?: string;
  correlationId?: string;
  data?: Readonly<Record<string, unknown>>;
}

export interface DomainEvent extends EventInput {
  id: string;
  at: string;
  source: string;
  data: Readonly<Record<string, unknown>>;
}

export type EventHandler = (event: DomainEvent) => void | Promise<void>;

/** Subscribers receive a view bound to their component by the host. */
export interface EventBus {
  publish(event: EventInput): Promise<void>;
  subscribe(type: string, handler: EventHandler): () => void;
}

export interface EventBusProvider extends EventBus {
  scope(source: string): EventBus;
  close?(): Promise<void>;
}
