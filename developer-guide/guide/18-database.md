---
id: database
part: The components
title: The scoped database
tagline: Give each instance its own tables, then scope the rows inside those tables by user.
kinds: database
---
Declare `required: [database]` for durable state. The host asks the provider for a scope and injects `options.database`, a `Database` with only the documented operations. Use `optional: [database]` only when an absent store has a safe, explicit behavior. Approval records and mission checkpoints need durable storage.

## Instance scope and collisions

Give every configured instance a stable, distinct `instanceId`. The host checks ids after trimming, folding case and replacing runs of punctuation with underscores. `action:notes`, `Action-notes` and `action_notes` collide. Avoid `host`, `plaios_chat`, double underscores and normalized names starting with a digit. Changing an id can disconnect existing data. Never invent a second scope or run two workers against the same namespace.

The SQLite provider uses a normalized namespace internally. Use local table names such as `notes` and treat `database.namespace` as opaque. You have no provider `scope()`, arbitrary SQL, admin bridge, raw connection or lifecycle methods. Scope is per instance. It cannot distinguish two users of that instance for you.

## Read and write

```ts @plaios/core/domain
export interface DatabaseQuery {
  where?: Readonly<Record<string, unknown>>;
  exclude?: Readonly<Record<string, unknown>>;
  orderBy?: readonly { field: string; direction?: "asc" | "desc" }[];
  limit?: number;
  offset?: number;
}

export interface DatabaseProvider {
  scope(namespace: string): Database;
  close?(): Promise<void>;
}
```

A provider implements `DatabaseProvider`. Consumers use `Database` or extend `DatabaseClientOptions`. Initialize tables before access. `add` inserts, `set` upserts by primary key, `get` accepts a key or query, `update` patches a key and `delete` returns the number removed. Columns support `string`, `number`, `boolean`, `datetime` and `json`.

```ts src/notes.ts
import type { Database } from "@plaios/core/domain";

export async function recentNotes(database: Database, userId: string) {
  if (!userId) return [];

  await database.init({
    tables: {
      notes: {
        primaryKey: "id",
        columns: {
          id: { type: "string", required: true },
          userId: { type: "string", required: true },
          text: { type: "string", required: true },
          archived: { type: "boolean", required: true },
          added: { type: "datetime", required: true },
        },
        indexes: [{ columns: ["userId", "added"] }],
      },
    },
  });

  return database.get("notes", {
    where: { userId },
    exclude: { archived: true },
    orderBy: [{ field: "added", direction: "desc" }],
    limit: 10,
  });
}
```

Supply the authenticated user from trusted context. Filter before pagination. Every `exclude` column must be distinct from the given value, including null. For an id-based change, check ownership, guard against concurrent edits and reject a foreign key. Use owner-qualified conditions for deletion and verify the affected count. Avoid unbounded deletion and silent fallback to a volatile map.

Test the same table in two namespaces, two users in one namespace, normalized collisions, ordering and null exclusion before `limit` and `offset`. Restart the provider and check committed data survives.
