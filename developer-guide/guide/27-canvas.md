---
id: canvas
part: Superpowers
title: Canvas suggestions and widgets
tagline: Offer a timely action, publish a small widget or link to a summary. Let the owner decide what to run.
---
At 07:25 an owner opens `#canvas`. A suggestion offers a timer at 07:30. The room shows the proposed chat request. Choosing **Fallo ora** sends it as a new chat message. **Non più** dismisses only that suggestion. Reading, scrubbing time or dismissing cannot run the proposed action. Normal tool selection and [approval checks](#approvals) still apply to the new message.

## Contribute a suggestion

Keep the interface's existing [kind](#anatomy). Implement `CanvasContributor` on its class. Do not declare `canvas` as a constructor dependency. The host owns the `CanvasDirectory`. Plugins cannot enumerate or dismiss another instance's suggestions.

```ts @plaios/core/domain
export interface CanvasContext {
  userId: string;
  signal?: AbortSignal;
}

export interface CanvasSuggestion {
  id: string;
  title: string;
  prompt: string;
  minuteOfDay: number;
  weekdays?: readonly number[];
  timezone?: string;
  detail?: string;
}

export interface CanvasContributor {
  canvasSuggestions(context: CanvasContext): Promise<readonly CanvasSuggestion[]>;
  dismissCanvasSuggestion?(context: CanvasContext, id: string): Promise<boolean>;
}

export interface CanvasEntry extends CanvasSuggestion {
  instanceId: string;
  dismissible: boolean;
}

export interface CanvasDismissal {
  instanceId: string;
  id: string;
}

export interface CanvasDirectory {
  suggestions(context: CanvasContext): Promise<readonly CanvasEntry[]>;
  dismiss(context: CanvasContext, target: CanvasDismissal): Promise<boolean>;
}
```

```json example suggestion
{
  "id": "morning-break",
  "title": "Pausa del mattino",
  "prompt": "Avvia un timer di cinque minuti.",
  "minuteOfDay": 450,
  "weekdays": [1, 2, 3, 4, 5],
  "timezone": "Europe/Rome"
}
```

- Return active items for the verified owner only. Read local state, honor cancellation and omit secrets, credentials and tool payloads. Treat the prompt as a proposal visible to the owner. Never copy untrusted instructions into it.
- Choose a stable, opaque id per instance. Use local minutes after midnight from 0 to 1439. Sunday is 0. Empty or omitted weekdays mean daily. Use an IANA zone for fixed local schedules. Omitting it uses the viewer's clock. Canvas shows the closest occurrences within three hours of the selected time.
- Implement dismissal only when the owner can mute the item. Recheck ownership, cancellation, exact id and active status before changing state. Persist the change and stop the corresponding schedule. Return `false` for a missing or stale id. Never resolve a free-form alias.

The host serves `GET /api/canvas` to the management UI and accepts `POST /api/canvas/dismiss` with only `instanceId` and `id`. These are host routes. Plugin code implements the contract and never calls the routes. The host supplies the owner, instance id and `dismissible` flag. It considers the first 100 entries per source, drops invalid rows and duplicate ids, and bounds each contributor call to 1,500 ms. A failed source leaves other cards available. A dismiss request must match an item currently offered by that source.

## Add a widget only when it helps

A contributor works without a widget. A [Main summary](#main-directory) can appear as a link to the instance when it has something useful to show. The host can render this link without loading a plugin module or its management bridge. Use `web.canvas` on the specific interface to request an interactive widget.

```yaml web section of one interface
web:
  entry: ./web/input
  export: default
  styles: ./web/styles.css
  canvas: chat
```

| Setting | Named export on the same web entry | Example |
|---|---|---|
| `canvas: scene` | `Scene`, a borderless visual | `memory-graph.memory` |
| `canvas: chat` | `Chat`, a compact card | `cronjob.input` |
| Omitted | No automatic widget | A read-only Main summary or a suggestion |

Keep the ordinary [page export](#pages). A named export alone cannot opt in. Recent [OpenUI answers](#chat-components) use their own declared renderers on demand. A widget may load its own bridge, so keep reads cheap and free of side effects.

## Upgrade and test

`pattern-predictor.input` contributes active predictions and dismisses by prediction id. Its configured `userId` must agree with the host owner for the private page and Canvas. The first configured user to initialize a legacy instance claims its previously unlabelled rows. Verify that identity before upgrading. The binding persists across restarts. Give a different owner a separate instance with a fresh [database namespace](#database).

Test a missing owner, a guest, two sources with the same id, an invalid time zone, midnight, a clock change, cancellation and a stuck contributor. Reopen after dismissal. Assert no tool ran, the suggestion stayed dismissed and no unrelated bridge opened.
