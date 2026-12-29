import type { MemoryEntry } from "./memory-entry.js";
import type { MemoryAssociation } from "./memory-index.js";
import type { MemoryQuery } from "./memory-query.js";

/** Persistent memory store used by PLAIOS and conversation history. */
export interface Memory {
  remember(entry: MemoryEntry): Promise<void>;
  /** Providers must check both endpoints and the supplied user id in the same write. */
  associate?(edge: MemoryAssociation): Promise<void>;
  get(id: string): Promise<MemoryEntry | undefined>;
  recall(query?: MemoryQuery): Promise<readonly MemoryEntry[]>;
  forget(id: string): Promise<boolean>;
  clear(query?: MemoryQuery): Promise<number>;
  close?(): Promise<void>;
}
