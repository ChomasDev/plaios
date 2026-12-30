import type { ApprovalSubject } from "../approvals/approval-gate.js";
import type { AttachmentReader } from "../input/attachment-reader.js";
import type { CapabilityManifest } from "./capability-manifest.js";
import type { CapabilityResult } from "./capability-result.js";
import type { UIComponentSpec } from "./ui-component.js";

export interface CapabilityExecutionContext {
  runId: string;
  callId: string;
  sessionId?: string;
  userId?: string;
  startedAt: Date;
  signal?: AbortSignal;
  /** A direct owner call with the attachments.read permission can read this message only. */
  attachments?: AttachmentReader;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface Capability<TInput = unknown, TOutput = unknown> {
  readonly manifest: CapabilityManifest;
  /**
   * Optional startup hook for capabilities that need to prepare native
   * resources or request host permissions before the agent starts listening.
   */
  initialize?(): Promise<void>;
  /** Pure and conservative. Only an unambiguous single read may bypass routing. */
  canHandleReadOnly?(text: string): boolean;
  /** Describes one call for the approval gate, before it runs. It must have no effect of its own. */
  approvalSubject?(input: TInput): ApprovalSubject | Promise<ApprovalSubject>;
  execute(
    input: TInput,
    context: CapabilityExecutionContext,
  ): Promise<CapabilityResult<TOutput>>;
  /**
   * The chat components the model may write into an answer. Return `[]` when there are none.
   * This is the only place the host reads them from; the web module pairs each with a renderer.
   */
  uiComponents(): readonly UIComponentSpec[];
  /**
   * Markdown the agent reads on demand (through `read_capability_docs`) before using this capability:
   * when to use it and when not, how the inputs work, limits, and a few examples.
   * The host appends config fields, input schema and chat components itself, so do not repeat them.
   */
  docs(): string;
}

export type CapabilityType =
  | "action"
  | "agent"
  | "orchestrator"
  | "discovery"
  | "database"
  | "memory"
  | "system1"
  | "system2"
  | "events"
  | "approvals"
  | "context"
  | "env"
  | "input"
  | "output";
