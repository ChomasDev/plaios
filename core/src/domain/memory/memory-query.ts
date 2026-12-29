import type { MemoryKind } from "./memory-entry.js";

export interface MemoryQuery {
  /** Skip access scoring when only a subset of the candidates will be used. */
  reinforce?: boolean;
  text?: string;
  kinds?: readonly MemoryKind[];
  userId?: string;
  sessionId?: string;
  limit?: number;
  minImportance?: number;
  metadata?: Readonly<Record<string, unknown>>;
  order?: "oldest" | "newest";
}
