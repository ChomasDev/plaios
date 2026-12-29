---
id: memory
part: The components
title: Scoped memory
tagline: Keep working history, durable facts and project evidence separate for each user.
kinds: memory
---
Implement `Memory` for storage and retrieval. To consume it, declare `required: [memory]` or `optional: [memory]`. A plugin that only needs its own records should use a [scoped database](#database) instead. A plugin that adds supporting text to a turn can implement [context](#context).

```ts @plaios/core/domain
export type MemoryKind = "working" | "semantic" | "episodic" | "procedural";

export interface Memory {
  remember(entry: MemoryEntry): Promise<void>;
  associate?(edge: MemoryAssociation): Promise<void>;
  get(id: string): Promise<MemoryEntry | undefined>;
  recall(query?: MemoryQuery): Promise<readonly MemoryEntry[]>;
  forget(id: string): Promise<boolean>;
  clear(query?: MemoryQuery): Promise<number>;
  close?(): Promise<void>;
}

export interface MemoryQuery {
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
```

## Relationships and access scoring

When a provider implements `associate`, the injected view checks the current user against `edge.userId`. The provider must validate that the source and target both exist and belong to that user as part of the same write. Refuse an absent, unowned or foreign endpoint. Consumer code must tolerate a missing method. The host can use this contract to link a turn to the context it actually recalled.

```ts @plaios/core/domain
export interface MemoryAssociation {
  userId: string;
  sourceId: string;
  targetId: string;
  type: string;
  metadata?: Readonly<Record<string, unknown>>;
}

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

export interface MemoryIndex {
  listNodes(query: { userId: string; type?: string; excludeType?: string }): Promise<readonly MemoryEntity[]>;
  neighbors(id: string, depth?: number): Promise<readonly MemoryEntity[]>;
  reinforce(ids: readonly string[], userId: string): Promise<void>;
}
```

An optional `MemoryIndex` serves the host. A plugin consuming `memory` cannot manage the index. Use `reinforce: false` for candidate queries that should skip access scoring. Only reinforce records actually selected for the verified user. A read-only projection still requires ownership checks, including on every neighbour.

## Scope every operation

The injected memory view binds operations to the active turn’s user, or to the configured owner outside a turn. A guest, anonymous or finished turn cannot use it to read private records. Foreign ids stay hidden and cross-user writes are refused. The service scope still leaves the plugin responsible for session and resource checks. Derive `userId` and `sessionId` from trusted context. Reject anonymous and guest requests for personal data before touching the store. A missing filter can broaden a search. Never expose an unrestricted `recall()`, `clear()`, id lookup or cross-user graph traversal through a tool or bridge.

Reject missing, blank or malformed ids, the reserved identities `guest`, `anon`, `anonymous` and `unknown`, and the internal prefix `plaios-session:`. A guest policy, `metadata.guest` or `metadata.anonymous` prevents private access even when a caller supplies a real owner's id. An owner id outside a turn never substitutes for a missing user on a live turn.

```ts src/recent-facts.ts
import type { CapabilityExecutionContext, Memory } from "@plaios/core/domain";

export async function recentFacts(memory: Memory, context: CapabilityExecutionContext) {
  const { userId, metadata, signal } = context;
  if (!userId || metadata?.guest || metadata?.anonymous) return [];
  if (userId !== userId.trim() || /\p{Cc}|\p{Cf}/u.test(userId)) return [];
  if (/^(?:guest|anon|anonymous|unknown)$|^plaios-session:/i.test(userId)) return [];

  signal?.throwIfAborted();

  const entries = await memory.recall({
    userId,
    kinds: ["semantic"],
    metadata: { namespace: "user-memory" },
    order: "newest",
    limit: 5,
  });

  return entries.filter((entry) => entry.userId === userId
    && entry.kind === "semantic" && entry.metadata?.namespace === "user-memory").slice(0, 5);
}
```

An id is a locator. Verify owner, namespace and applicable session before returning an entry, changing it or following an edge. A provider should filter before ranking and pagination, including at each graph hop. Never reach through the `Memory` view to a concrete graph store. Do not close a borrowed service.

## What the host recalls

| Scope | Example |
|---|---|
| Session | Up to ten recent `working` turns in `chat-history`, with role and channel. Use separate, unguessable or authenticated guest sessions. |
| Identified user | Semantic facts, episodic events and procedural instructions. Recent proactive answers can help resolve a follow-up in another session for that same user. |
| Relevant context | The selector mixes named entities, relevant hits, recent entries, stable facts and matching past chats. It deduplicates, caps related sources and uses excerpts. |
| Durable proposals | The host can persist `remember` for an identified user after checking near-duplicates. A proposed `forget` alone never authorizes deletion. |

A `MemoryEntry` carries `id`, `kind`, `content`, `createdAt` and optional scope, metadata, importance, confidence and dates. Distinguish `addedMemoryDate` (when stored) from `factDate` (when it happened). The current selector budgets up to 22 items, 420 characters per excerpt and 9,000 characters of source text. These are selection limits, independent of the model token budget.

For durable-only recall, Graph Memory excludes working rows and `retrieved-context` edges before they can crowd out real matches. The retrieval tool `memory.retrieval` accepts a focused `{"query":"release date","limit":5,"kinds":["episodic"]}`. Check its current schema before calling it.

The host keeps short guest and anonymous history in a separate session scope derived from channel, session and caller identity. Without a usable session id it cannot associate that history. Keep session ids private and bound to the authenticated transport. A guessed session id must grant no access to another user's conversation. Durable recall, saved protocols, conversation browsing and `memory.retrieval` require an identified caller. A matching topic, graph edge or message id never overrides scope.

## Prove isolation

Seed two users with the same topic and similar session labels. Flood one with working turns. Verify the other still retrieves only their own durable facts. Test exact metadata matching, order, limits, missing identity, a foreign id, a linked record and scoped clearing. [Project Brain and Night Reflection](#learning) have their own retention and review rules.
