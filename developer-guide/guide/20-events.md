---
id: events
part: The components
title: Domain events
tagline: Publish a fact, verify its source and keep the durable record in your own storage.
kinds: events
---
`@plaios/events-local` provides `events-local.events`. Select one event provider. Consumers declare `required: [events]` if delivery is essential, or `optional: [events]` when they can still work without it. The host supplies `options.events` bound to the publishing instance.

```ts @plaios/core/domain
export interface EventInput {
  type: string;
  userId?: string;
  correlationId?: string;
  data?: Readonly<Record<string, unknown>>;
}

export interface DomainEvent extends EventInput {
  id: string;
  at: string;
  source: string;
  data: Readonly<Record<string, unknown>>;
}

export type EventHandler = (event: DomainEvent) => void | Promise<void>;

export interface EventBus {
  publish(event: EventInput): Promise<void>;
  subscribe(type: string, handler: EventHandler): () => void;
}

export interface EventBusProvider extends EventBus {
  scope(source: string): EventBus;
  close?(): Promise<void>;
}
```

## Publish after saving

A research watch stores new sources first. Its event contains a count and opaque watch id. The provider assigns the event id, timestamp and source. A consumer has no `scope` or `close`.

```ts after a successful database write
await events?.publish({
  type: "research.changed",
  userId,
  correlationId: watchId,
  data: { watchId, newSources: 2 },
});
```

Keep payloads small, plain JSON. Never send secrets, prompts, raw tool arguments or results, arbitrary error text, personal notes or model reasoning. A matching subscriber can see the data. A failed notification must not cause a committed operation to run again.

## Subscribe for one job

```ts src/watch.ts
import type { EventBus } from "@plaios/core/domain";

export function watchResearch(
  events: EventBus,
  ownerId: string,
  watchId: string,
  refresh: () => Promise<void>,
) {
  return events.subscribe("research.changed", async (event) => {
    if (event.source !== "input:research" || event.userId !== ownerId) return;

    if (event.correlationId !== watchId || event.data.watchId !== watchId) return;

    const count = event.data.newSources;
    if (typeof count !== "number" || !Number.isSafeInteger(count) || count <= 0) return;

    await refresh();
  });
}
```

This example configures the producer as `input:research`. Use the actual instance id. Store the returned unsubscribe function and call it in `close()`. Reload invalidates the service view. Handlers run outside the originating turn. Validate source, user, type, correlation and data shape. Deduplicate by event id where necessary. Recheck durable state and permissions before acting.

## Know the delivery limits

- Local events use exact type names or `*` and copy data per subscriber. The local provider bounds payloads, nesting and chained publications. It isolates failed handlers. It has no durable replay or guaranteed delivery while stopped.
- `turn.*` and `capability.*` are reserved for the host. `approval.*` is reserved for the approval provider. Observers such as Agent Budget receive sanitized completion or failure metrics. Events never grant permission.
- [Mission Control](#missions) can persist a matched prerequisite. Test a duplicate, a spoofed or mismatched source, an unrelated owner, a missed event on restart, a failed handler and unsubscribe during shutdown.

## Accounting for multiple models

The host's `turn.completed` carries one turn total and optional `data.modelUsage` rows of type `TurnModelUsage`. A row has `model`, `calls`, optional `inputTokens`, `outputTokens` and `costUsd`, `estimated` and `incomplete`. `costUsd` is absent when any call of that model came without a price. The top-level counts already include the rows. A local reply costs no model call. Several model IDs produce the aggregate label `multiple`. The host retains at most 32 named models before grouping overflow under `unknown`.

Agent Budget prices each recognized model with its own configured rates. Zero tokens is valid. Missing counts remain unknown even if another call in the same row reported tokens. When a System 1 judgment omits counters or one model has no rate, the dashboard retains known counts but excludes the incomplete turn from total cost. Report this coverage with the estimate. Never invent zero prices, infer a price from a model tier or add the per-model rows to turn totals.
