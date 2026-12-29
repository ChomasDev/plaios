import type { CapabilityExecutionContext } from "../capabilities/capability.js";
import type { CapabilityManifest } from "../capabilities/capability-manifest.js";

export interface ApprovalRequest {
  manifest: CapabilityManifest;
  context: CapabilityExecutionContext;
  input: unknown;
  /** Host-computed identity of the ordered image snapshots, never a path or a raw image. */
  attachmentDigest?: string;
  /** Set by the host only for a trusted direct-read predicate on the exact text. */
  verifiedRead?: boolean;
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
