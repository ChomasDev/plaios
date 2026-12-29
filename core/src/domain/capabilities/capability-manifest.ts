export type JsonSchema = Readonly<Record<string, unknown>>;

export interface CapabilityManifest {
  /** Stable registry identifier. */
  id: string;
  /** Provider-safe function name exposed to the model. */
  name: string;
  description: string;
  inputSchema: JsonSchema;
  version?: string;
  outputSchema?: JsonSchema;
  permissions?: readonly string[];
  tags?: readonly string[];
  execution?: {
    timeoutMs?: number;
    idempotent?: boolean;
    /** Mixed capabilities can opt in only the named values of input.action. */
    idempotentActions?: readonly string[];
    /** The host must refuse execution without a configured gate when required. */
    requiresApproval?: boolean;
    /** Require approval by default, except for exact, public read operations. */
    approvalUnless?: { field: "action" | "operation"; values: readonly string[] };
    /** Require the configured owner's authenticated identity even for reads. */
    ownerOnly?: boolean;
  };
  examples?: ReadonlyArray<{
    request: string;
    arguments?: unknown;
  }>;
}
