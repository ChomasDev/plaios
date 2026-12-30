import type { CapabilityExecutionContext } from "../capabilities/capability.js";
import type { CapabilityManifest } from "../capabilities/capability-manifest.js";

/** What a capability says about one of its own calls, for the owner who has to decide on it. */
export interface ApprovalSubject {
  /** The call only reads, whatever its arguments point at. A gate may let it through. */
  readOnly?: boolean;
  /** The exact action as the owner should read it, such as a full command line. */
  preview?: string;
  /**
   * What a permanent permission would cover. Calls with the same key count as the same action.
   * The label says it to the owner. When it covers only this exact action, it is the preview itself.
   */
  scope?: { key: string; label: string };
}

export interface ApprovalRequest {
  manifest: CapabilityManifest;
  context: CapabilityExecutionContext;
  input: unknown;
  /** Host-computed identity of the ordered image snapshots, never a path or a raw image. */
  attachmentDigest?: string;
  /** Set by the host only for a trusted direct-read predicate on the exact text. */
  verifiedRead?: boolean;
  /** Asked by the host to the capability itself. Never taken from its input or from the model. */
  subject?: ApprovalSubject;
}

export type ApprovalDecision =
  | { status: "allowed" }
  | { status: "pending"; approvalId: string }
  | { status: "denied"; reason: string };

/** A grant is for a specific owner, operation and input. Only the control plane can grant it. */
export interface ApprovalGate {
  authorize(request: ApprovalRequest): Promise<ApprovalDecision>;
  close?(): Promise<void>;
}
