export type OutputChannel = "cli" | (string & {});

export type OutputContent = string | AsyncIterable<string>;

/** A host-issued link to the current owner's live work. Never accepts a destination from a model. */
export interface ActivityLink {
  readonly url: string;
  readonly inputMessageId: string;
  readonly userId: string;
  readonly sessionId?: string;
  readonly agentCount: number;
}

/** Only this description crosses the routing boundary. */
export interface OutputTarget {
  readonly channel: OutputChannel;
  readonly description?: string;
}

/**
 * A transport-neutral output destination. Supporting both content shapes keeps
 * streaming a runtime choice rather than an adapter-specific behavior.
 */
export interface OutputInterface extends OutputTarget {
  /** A companion is invoked explicitly through its capability, alongside a primary reply. */
  readonly companion?: boolean;
  /** Allocate the transport after construction, before accepting input. */
  open?(): Promise<void>;
  close?(): Promise<void>;
  /** How replies must be formatted for this destination (plain text, markdown, a UI language); given to the model. */
  readonly instructions?: string;
  /** Optional, silent shortcut for the same conversation that started the work. */
  notifyActivity?(link: ActivityLink): Promise<void>;
  write(content: OutputContent): Promise<void>;
}
