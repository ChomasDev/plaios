---
id: main-directory
part: Superpowers
title: The home, summaries and the directory
tagline: Put tasks and news on the home, and share one small, owner-scoped summary without opening the full plugin.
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

## Put something on the home

The home shows who is working, what is left to the owner and what is new. Add `HomeContributor` to an existing class only for things that need the owner. It needs no declared dependency and no web module.

```ts @plaios/core/domain
export interface HomeContext {
  userId: string;
  locale?: string;
  signal?: AbortSignal;
}

export interface HomeItem {
  id: string;
  kind: "todo" | "news" | "scheduled";
  title: string;
  detail?: string;
  at?: string;
  code?: string;
  choices?: readonly { id: string; label: string; prompt?: string }[];
  prompt?: string;
  url?: string;
  page?: string;
}

export interface HomeOverview {
  title: string;
  value?: string;
  detail?: string;
  trend?: readonly { label: string; value: number; text: string }[];
  items?: readonly {
    id: string;
    title: string;
    detail?: string;
    status?: "ok" | "attention" | "idle";
    at?: string;
    url?: string;
  }[];
}

export interface HomeContributor {
  homeItems(context: HomeContext): Promise<readonly HomeItem[]>;
  settleHomeItem?(context: HomeContext, id: string, choice?: string): Promise<boolean>;
  homeOverview?(context: HomeContext): Promise<HomeOverview | undefined>;
}
```

- `code` is the exact text that the owner answers about, such as a command. The host shows it whole, up to 4,096 characters.
- `todo` waits for the owner. Without `choices` they tick it, and `settleHomeItem` receives the id. With `choices` they answer in place. Resolve to `false` when the item no longer applies.
- `news` is worth knowing. The host remembers what the owner has seen by item id, so a new fact needs a new id.
- `scheduled` will happen by itself, at `at`.
- `prompt` offers to hand the item to an agent. It enters the chat only when the owner chooses it.
- `page` is a query for the component's own page, such as `edit=42`. The home opens that page in a window with the query in its address. Encode the value and read it from `location.hash`.

`homeOverview` is for one thing worth a look when nothing is happening, such as spending or builds. Give a `title`, one `value` in words, and either a `trend` of up to 60 points or up to 20 `items`. The home draws them without a frame. Each point needs a `text` that says it in full. Resolve to `undefined` when there is nothing to say yet.

Items name private things. Return an empty list for any other user, and check the owner again in `settleHomeItem`. Keep an id free of the item's text, because it can reach a log. Give `at` a UTC offset and `url` an HTTPS address.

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

The name of an app comes from `name` in its manifest. Use `locale === "it"` to translate labels and keep the default language for other callers. The host requests `GET /api/main?locale=it` by default. `icon` accepts a short name from the host palette. Unknown names fall back to the interface icon. Use plain text for titles and details. A summary must finish from its own state without calling the directory recursively.

When a preview shows a deadline or event time, provide `time: { at: instant.toISOString(), label: "Scade il" }` alongside `detail`. Use an ISO timestamp with `Z` or an explicit numeric offset. The screen formats it in the viewer’s local time zone. Leave the field out for a date without a time zone. If the timestamp is invalid, Main keeps the plain text fallback. Avoid formatting a server-local clock for a remote user.

The host validates summaries, coalesces simultaneous reads and gives each contributor 1,500 ms. It keeps at most six metrics and eight items. [Canvas](#canvas) and Daily Briefing show them. A failed, malformed or slow summary can produce an `attention` fallback without failing the rest. `#main/<id>` opens the selected instance inside PLAIOS. The [standalone view](#pages) uses `#plugin/<id>`. URL-encode the instance id in both cases.

[Canvas](#canvas) can link to useful Main summaries when the plugin has no automatic widget or nearby suggestion. Use `CanvasContributor` for an owner-selected action at a particular time. Keep a summary read-only.

## Read the directory

A consumer such as `daily-briefing.input` declares `required: [database, main]`. It receives a scoped, read-only `options.main: MainDirectory`. Call `await options.main.summaries({ userId, signal })` with a verified owner. The directory returns copies and omits the caller's own instance. A missing or wrong owner, a guest, a finished turn or a user who differs from the active turn gets an empty list. A summary exposes no component object, bridge, grant or management action.

Daily Briefing prioritizes selected summaries, stores the latest private briefing and can notify only on changed highlights. The manual tool `read_daily_briefing({})` creates a snapshot without sending a scheduled notification. Test a wrong owner, missing owner, cancellation, self-exclusion, a failed contributor and two identical scheduled checks. Verify that rendering the home never initializes the full management bridge.
