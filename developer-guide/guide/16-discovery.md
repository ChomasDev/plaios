---
id: discovery
part: The components
title: Discovery and the capability catalog
tagline: The host registers descriptors. A consumer searches the catalog and requests one scoped capability by id.
kinds: discovery
---
Declare `required: [discovery]` for a consumer that depends on the catalog. For an optional integration use `optional: [discovery]` and handle its absence. The constructor key is `capabilityDiscovery` and its type is `CapabilityCatalog`. Declare any model separately.

```ts @plaios/core/domain
export interface CapabilityDiscoveryQuery {
  text?: string;
  tags?: readonly string[];
  limit?: number;
}

export interface CapabilityCatalog {
  get(id: string, version?: string): Promise<Capability | undefined>;
  discover(query?: CapabilityDiscoveryQuery): Promise<readonly CapabilityManifest[]>;
}

export interface CapabilityDiscovery extends CapabilityCatalog {
  register(capability: Capability): Promise<void>;
}
```

## Consuming a catalog

`discover()` returns manifests. `get(id, version?)` resolves a scoped view with the tool's frozen manifest, docs, component specs and mediated execution. The catalog has no `register`, raw instance, bridge or management calls. An orchestrator may inspect candidates and read predicates but cannot execute them. An agent can invoke tools only in an active turn.

For a research plugin that needs to show search availability, use a small lookup.

```ts src/search.ts
import type { CapabilityCatalog } from "@plaios/core/domain";

export async function searchAvailable(catalog?: CapabilityCatalog) {
  const search = await catalog?.get("web.search");

  return search?.manifest.id === "web.search";
}
```

When executing an allowed nested operation, fix the target and validate its schema. Use the trusted caller context, a new call id, cancellation and bounded data. Handle missing tools and failures explicitly. Never forward a model-selected arbitrary tool id, user override or approval flag. Every call passes the same host checks, including guest restrictions and [approval](#approvals). Events and timers cannot retain authority from an earlier turn.

## Providing discovery

Only the discovery provider implements `CapabilityDiscovery`. The host calls `register` with a descriptor whose execution is disabled. A provider stores and ranks descriptions. The host retains implementations, rejects duplicate active id/version pairs or conflicting function names, and resolves returned ids against its live registry. A stale descriptor cannot reactivate a stopped plugin.

`@plaios/discovery-memory` indexes manifests once. Empty queries list the current catalog. Text search uses accent-insensitive whole words, selected Italian and English equivalents, and stable ranking. Ids, names and tags carry more weight than example requests, descriptions or input fields. Explicit tag filters require every requested tag. Limit results for [routing](#orchestrator). Test version selection, duplicate registration, unknown ids and a catalog retained past reload.
