---
id: main-directory
part: Superpowers
title: Main summaries and the directory
tagline: Let Main and Daily Briefing read one small, owner-scoped summary without opening the full plugin.
---
Add `MainContributor` to an existing class when it has a useful status to share. Keep its actual kind, for example `action` or `input`. There is no `kind: main`. A contributor needs no directory dependency to supply a summary.

```ts @plaios/core/domain
export interface MainContext {
  userId: string;
  locale?: string;
  signal?: AbortSignal;
}

export interface MainSummary {
  title: string;
  icon?: string;
  description?: string;
  status?: "ok" | "attention" | "idle" | "busy";
  metrics?: readonly { label: string; value: string | number }[];
  items?: readonly {
    id: string;
    title: string;
    detail?: string;
    time?: { at: string; label?: string };
    status?: string;
  }[];
}

export interface MainContributor {
  mainSummary(context: MainContext): Promise<MainSummary>;
}

export interface MainDirectory {
  summaries(context: MainContext): Promise<readonly MainEntry[]>;
}

export interface MainEntry {
  instanceId: string;
  summary: MainSummary;
}
```

## Contribute a snapshot

Use a cheap read from owner-scoped state. Return a title and optional description, status (`ok`, `attention`, `idle` or `busy`), metrics and short items. Honor cancellation. Avoid secrets, raw payloads, private drafts, management callbacks, network refreshes or writes. Never call the directory inside `mainSummary`. That can create a recursion between contributors.

```ts method on a class implementing MainContributor
async mainSummary({ userId, signal }: MainContext): Promise<MainSummary> {
  const title = "Release checks";
  if (!this.ownerId || userId !== this.ownerId) return { title, status: "idle" };

  signal?.throwIfAborted();
  const count = await this.pendingCount(userId);

  return {
    title,
    status: count ? "attention" : "ok",
    metrics: [{ label: "Pending", value: count }],
  };
}
```

Use `locale === "it"` to translate labels and keep the default language for other callers. Main requests `GET /api/main?locale=it` by default. `icon` accepts a short name from the host palette. Unknown names fall back to the interface icon. Use plain text for titles and details. A summary must finish from its own state without calling the directory recursively.

When a preview shows a deadline or event time, provide `time: { at: instant.toISOString(), label: "Scade il" }` alongside `detail`. Use an ISO timestamp with `Z` or an explicit numeric offset. The screen formats it in the viewer’s local time zone. Leave the field out for a date without a time zone. If the timestamp is invalid, Main keeps the plain text fallback. Avoid formatting a server-local clock for a remote user.

The host validates summaries, coalesces simultaneous reads and gives each contributor 1,500 ms. It shows at most six metrics and eight items. A failed, malformed or slow summary can produce an `attention` fallback without failing the rest. From Main, `#main/<id>` opens the selected instance. The [standalone view](#pages) uses `#plugin/<id>`. URL-encode the instance id in both cases.

[Canvas](#canvas) can link to useful Main summaries when the plugin has no automatic widget or nearby suggestion. Use `CanvasContributor` for an owner-selected action at a particular time. Keep a summary read-only.

## Read the directory

A consumer such as `daily-briefing.input` declares `required: [database, main]`. It receives a scoped, read-only `options.main: MainDirectory`. Call `await options.main.summaries({ userId, signal })` with a verified owner. The directory returns copies and omits the caller's own instance. A missing or wrong owner, a guest, a finished turn or a user who differs from the active turn gets an empty list. A summary exposes no component object, bridge, grant or management action.

Daily Briefing prioritizes selected summaries, stores the latest private briefing and can notify only on changed highlights. The manual tool `read_daily_briefing({})` creates a snapshot without sending a scheduled notification. Test a wrong owner, missing owner, cancellation, self-exclusion, a failed contributor and two identical scheduled checks. Verify that rendering Main never initializes the full management bridge.
