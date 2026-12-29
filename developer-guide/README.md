# PLAIOS Developer Guide

The Developer Guide page and the `read_developer_guide` capability use the same Markdown. Start with the [generator checklist](guide/00-generator.md) before creating or changing a plugin. It includes a machine-readable plan, rejection examples and the commands to verify the result.

## Find a contract

On the page, choose **Generator checklist**, **First plugin** or **Plugin index**. Select a box on the map to open the corresponding interface chapter. The chapter menu also works on small screens.

| Input to `read_developer_guide` | Result |
|---|---|
| `{"chapter":null}` | All chapter ids, titles, taglines and kind aliases |
| `{"chapter":"generator"}` | Authoring checklist and validation plan |
| `{"chapter":"quickstart"}` | A local conversion tool and its test |
| `{"chapter":"plugins"}` | Workspace examples and their interface ids |
| `{"chapter":"events"}` | The contract for a kind. Any of the 14 kinds works, including `system1` and `system2`. |
| `{"chapter":"main-directory"}` | How to contribute or read an owner-scoped summary |
| `{"chapter":"canvas"}` | Timed suggestions, dismissal and explicit widget opt-in |
| `{"chapter":"chat-components"}` | OpenUI declarations and renderers loaded on demand |
| `{"chapter":"voice"}` | Browser and Echo roles, permission checks and the shared voice library |
| `{"chapter":"output-video"}` | Pair a companion display and test a voice-to-screen route |

Read [package anatomy](guide/03-anatomy.md), [host injection](guide/30-injection.md) and [trust boundaries](guide/37-boundaries.md) alongside each selected kind. Trace [one message](guide/02-journey.md) to see how routing, memory, approval, events and a paired screen work together. See [missions](guide/23-missions.md) and [learning](guide/24-learning.md) for background work.

Use [Canvas](guide/27-canvas.md) for owner-selected suggestions and [OpenUI](guide/33-chat-components.md) for a card in an answer. [Voice adapters](guide/28-voice.md) can present a result on a [paired screen](guide/26-output-video.md) while keeping the spoken reply.

## Edit and verify the guide

Edit `guide/NN-name.md`. Keep chapter ids stable and unique. Use one of the parts `Start here`, `The components` or `Superpowers`. The optional comma-separated `kinds` field connects a chapter to the map and reader.

```markdown
---
id: input
part: The components
title: Inputs
tagline: Receive an authenticated message or run a background worker.
kinds: input
---
```

Link to chapters with `[Inputs](#input)`. Label complete TypeScript fences with their source path, such as `ts src/action.ts`, so the example tests can compile them. Keep package and manifest versions in sync. The build embeds Markdown into `src/guide/content.generated.ts`. Include the regenerated file with the source changes.

Run from the workspace root with linked dependencies and built public contracts.

```sh
pnpm lint
pnpm test:lint
pnpm --dir developer-guide lint
pnpm --dir developer-guide typecheck
pnpm --dir developer-guide build
pnpm --dir developer-guide test
pnpm --dir developer-guide pack --out developer-guide.tgz
tar -tzf developer-guide/developer-guide.tgz
```

Inspect the [packed exports and dependencies](guide/35-ship.md) before any release.
