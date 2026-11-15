export type InputChannel = "cli" | (string & {});

export interface InputImageAttachment {
  type: "image";
  path: string;
  mediaType?: string;
}

export type InputAttachment = InputImageAttachment;

/**
 * Set by an input when the sender is not the owner (for example a stranger writing to the
 * WhatsApp number). The host then runs a closed turn: no recalled memories, no host tools,
 * no orchestrator, only `capabilityIds`, and `instructions` in place of the agent's own.
 */
export interface GuestPolicy {
  /** Who the agent speaks for and what it may talk about with this person. */
  instructions: string;
  /** The only capabilities the agent may use in this turn. Empty or missing: none. */
  capabilityIds?: readonly string[];
}

export interface InputMessage {
  id: string;
  channel: InputChannel;
  sessionId: string;
  userId?: string;
  text: string;
  attachments?: readonly InputAttachment[];
  createdAt: Date;
  metadata?: Readonly<Record<string, unknown>>;
  /** Present when the sender is a guest; see {@link GuestPolicy}. */
  guest?: GuestPolicy;
}

export type InputListener = (
  message: InputMessage,
) => void | Promise<void>;

export interface InputInterface {
  readonly channel: InputChannel;
  start(listener: InputListener): Promise<void>;
  stop(): Promise<void>;
}
