import type { MemoryKind } from "./memory-entry.js";

/** A relationship is valid only when both records belong to the same user. */
export interface MemoryAssociation {
  userId: string;
  sourceId: string;
  targetId: string;
  type: string;
  metadata?: Readonly<Record<string, unknown>>;
}

/** A read-only projection of a named item, independent of the store's internal schema. */
export interface MemoryEntity {
  id: string;
  type: string;
  label: string;
  data?: unknown;
  metadata?: Readonly<Record<string, unknown>>;
  kind?: MemoryKind;
  weight?: number;
  userId?: string;
  createdAt?: Date;
  addedMemoryDate?: Date;
}

/** Optional host-side index. Consumers injected with Memory receive no index management access. */
export interface MemoryIndex {
  listNodes(query: { userId: string; type?: string; excludeType?: string }): Promise<readonly MemoryEntity[]>;
  neighbors(id: string, depth?: number): Promise<readonly MemoryEntity[]>;
  reinforce(ids: readonly string[], userId: string): Promise<void>;
}
