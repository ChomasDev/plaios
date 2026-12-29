---
name: create-plaios-plugin
description: Design, create, change and verify a PLAIOS plugin or integration. Use for workspace packages, channels, tools, services, pages, Canvas, OpenUI, tests and release preparation.
---

# Create a PLAIOS plugin

Read [developer-guide/guide/00-generator.md](../../../developer-guide/guide/00-generator.md) first. If using the installed guide, call `read_developer_guide({"chapter":"generator"})`, then `read_developer_guide({"chapter":null})` for the index. Use its machine checklist and keep `"publish": false`. Check the local domain contracts and host before generating code. For an existing plugin, preserve its working behavior and edit it in place.

## Choose a role

Read [anatomy](../../../developer-guide/guide/03-anatomy.md), [injection](../../../developer-guide/guide/30-injection.md), [configuration](../../../developer-guide/guide/31-config.md), [boundaries](../../../developer-guide/guide/37-boundaries.md) and each relevant chapter below. Search the [plugin index](../../../developer-guide/guide/05-plugins.md) for a reusable capability. Choose the smallest set of the 14 kinds that meets the request.

| Kind | Explicit contract and chapter |
|---|---|
| `input` | [InputInterface](../../../developer-guide/guide/10-input.md) |
| `output` | [OutputInterface](../../../developer-guide/guide/11-output.md) |
| `action` | [Capability](../../../developer-guide/guide/12-action.md) |
| `memory` | [Memory](../../../developer-guide/guide/13-memory.md) |
| `orchestrator` | [Orchestrator](../../../developer-guide/guide/14-orchestrator.md) |
| `agent` | [AgentLoop](../../../developer-guide/guide/15-agent.md) |
| `discovery` | [CapabilityDiscovery](../../../developer-guide/guide/16-discovery.md) |
| `system1` | [System1](../../../developer-guide/guide/17-models.md) |
| `system2` | [System2](../../../developer-guide/guide/17-models.md) |
| `database` | [DatabaseProvider](../../../developer-guide/guide/18-database.md) |
| `env` | [Environment](../../../developer-guide/guide/19-env.md) |
| `events` | [EventBusProvider](../../../developer-guide/guide/20-events.md) |
| `approvals` | [ApprovalGate](../../../developer-guide/guide/21-approvals.md) |
| `context` | [ContextProvider](../../../developer-guide/guide/22-context.md) |

## Scaffold and implement

1. Record who may call the plugin, data read and written, external effects, approvals, cancellation and how to verify the result. Check [missions](../../../developer-guide/guide/23-missions.md) for background work, [learning](../../../developer-guide/guide/24-learning.md) for reviewed context and [routing](../../../developer-guide/guide/02-journey.md) for model and channel selection.
2. Follow the [quickstart](../../../developer-guide/guide/04-quickstart.md). For a new package use the workspace root and a fresh kebab-case name. For example, run `pnpm plaios create action weather --yes` or `pnpm plaios create input,output inbox --yes`. Link the workspace with `pnpm install`. Keep the package private, replace TODOs and add behavior tests and a real `test` script.
3. Match `agent-os.package.yaml` and `package.json` versions, exports, files, setup entries, keywords and pages. Explicitly implement the public `@plaios/core/domain` contracts on each exported class. Declare every borrowed service per interface. Keep setup safe on first use and release listeners, timers, subscriptions and ports on stop or close.
4. Use only declared views. Consumers of `discovery` receive `capabilityDiscovery: CapabilityCatalog` with `get` and `discover`. The host owns registration and policy. Never import another plugin, depend on one in production, reach through a service view, call private host routes or bypass isolation with aliases, casts, deep paths, loaders, subprocesses or copied code. If a necessary operation has no public contract, describe the gap and stop that integration.
5. Keep secrets in declared environment-backed fields. Private addresses belong in operator configuration. Use example.org or 192.0.2.1 when illustrating a connection in prompts or tests. Derive identity from authenticated context and the host's `ownerId`. Never trust a model-supplied user, approval, device or scope. Enforce user, resource and session ownership per operation. Keep guests out of personal history. Test stale grants and ensure uncertain writes cannot replay. Validate strict tool arguments, return structured results and write concise [tool instructions](../../../developer-guide/guide/34-ai-docs.md).
6. Export a [page](../../../developer-guide/guide/32-pages.md) for every interface. Use [MainContributor](../../../developer-guide/guide/25-main-directory.md) for status and [CanvasContributor](../../../developer-guide/guide/27-canvas.md) for owner-selected suggestions. Only the host consumes CanvasDirectory. Set `web.canvas` only for an intentional `Scene` or `Chat` widget. For [OpenUI](../../../developer-guide/guide/33-chat-components.md), declare public specs via `uiComponents()` and export matching `openui` renderers for on-demand loading.
7. For [voice adapters](../../../developer-guide/guide/28-voice.md), share audio code through `@plaios/voice-profile/profile` or `@plaios/voice-profile/effect`. The library grants no device or user privileges. Keep the primary reply on its channel. Call [video.present](../../../developer-guide/guide/26-output-video.md) through the protected catalog only with a verified origin and an unambiguous binding. A shared TV requires an explicit owner request.
8. Read [media contracts](../../../developer-guide/guide/29-assets.md) before processing attachments, private files or work that outlives a turn. Require the exact services. Leave collection grants to the operator. Test changed attachments and expired readers. Never reconstruct file paths or call host storage APIs.
9. For a shared transport, declare the input once and pair each output or action with `required: [input]`. Test one initialization and one shutdown per linked instance. Disabling the action must remove tool access independently of normal replies.

## Verify the package

Follow [Build, pack and install](../../../developer-guide/guide/35-ship.md). Substitute the actual package path and artifact name throughout this example. Use local doubles for services, credentials and devices. Test successful and forbidden operations, invalid input, missing optional services, cancellation, reload and relevant [recovery cases](../../../developer-guide/guide/36-sharp-edges.md).

```bash
pnpm lint
pnpm test:lint
pnpm --dir packages/weather lint
pnpm --dir packages/weather typecheck
pnpm --dir packages/weather build
pnpm --dir packages/weather test
pnpm --dir packages/weather pack --out weather.tgz
tar -tzf packages/weather/weather.tgz
```

Fix each failure at its source and rerun. Keep ESLint rules and warnings enforced. Never suppress errors, skip scripts, change trust settings, weaken assertions or move production code outside lint coverage. For host integration changes, build the workspace with `pnpm build` and run `pnpm test:integration`. Update the guide's plugin index and regenerate and test the guide when its examples change.

Inspect the packed manifest, resolved dependencies, runtime, types, pages, styles and assets. Load public entries in a clean local fixture. Report checks, results, unresolved issues and what was actually exercised. Package generation authorizes no release, registry write, deployment, live host change or real side effect. Only perform a separately requested release after verifying the target, version, permissions, dependencies and reviewed archive with all checks enabled.
