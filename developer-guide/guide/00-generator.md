---
id: generator
part: Start here
title: Plugin generator checklist
tagline: Start here before generating or changing a plugin. Read the contracts, then prove the package works.
---
Use `read_developer_guide({"chapter":"generator"})` as the first step of a generator. Pass `{"chapter":null}` for the index, then the actual kind, for example `{"chapter":"context"}`. Each link in this guide names another chapter. Read the [package layout](#anatomy), [constructor options](#injection), [boundaries](#boundaries) and every kind you plan to implement. Check the current source under `core/src/domain` and the target host before writing code.

There are 14 [interface kinds](#anatomy). Use the manifest's actual role. Main and Canvas contributions, OpenUI renderers, paired displays and shared audio libraries each have their own integration rules. None adds a kind. For a new workspace plugin keep its public package and interface ids in the [index](#plugins).

## Plan the smallest package

For “convert this forecast to Fahrenheit”, use one [action](#action). For “tell me when the list is empty”, first look for [Mission Control](#missions) and Personal Lists in the [plugin index](#plugins). Reuse an existing capability through its catalog contract. Add a new interface only for a job that needs one.

1. Write down who can ask, what changes, which data leaves the process, what persists and how to verify the result. Name the failure behavior for guests, missing identity, denied approval and cancellation.
2. Run `pnpm plaios create action weather --yes` from the workspace root for the [complete example](#quickstart). Substitute a fresh kebab-case name and comma-separated kinds for your project. Link workspace dependencies with `pnpm install`. For an existing plugin, edit its files in place.
3. Match every manifest interface to a public class with explicit `implements`, constructor dependencies and a resolvable React page. Replace scaffold TODOs. Add a real test script and fixtures. Keep the two package versions in sync.
4. Test valid, invalid and forbidden calls using local doubles. Include missing optional services, two owners, restart, duplicate delivery, timeouts and cleanup wherever applicable. For protected changes, prove that a pending call has no effect and a spent grant cannot be reused.
5. Run every check below and inspect the archive. Report actual results and any unfinished integration checks. Keep publishing, installing into a running host and real side effects separate from generation.

## Choose the relevant chapters

| What the plugin does | Read before designing it |
|---|---|
| Presents status, controls or a visual answer | [Main summaries](#main-directory), [pages and ports](#pages), [OpenUI cards](#chat-components) |
| Offers a timely action or automatic widget | [Canvas suggestions and explicit widget opt-in](#canvas) |
| Uses a microphone, speaker or paired screen | [Voice adapters](#voice), [outputs](#output), [paired screens](#output-video) |
| Reads an image, manages a collection or produces a file | [Attachments, owner grants, jobs and downloads](#assets), [single-use approvals](#approvals) |
| Runs work in the background | [Missions](#missions), [inputs](#input), [single-use approvals](#approvals) |
| Learns from prior outcomes | [Learning](#learning), [context](#context) |
| Reduces model calls or routes a reply | [Efficient routing](#orchestrator), [agent loop](#agent), [outputs](#output) |
| Remembers personal information | [Scoped memory](#memory), [database](#database), [owner and configuration](#config) |
| Reacts to another plugin | [Events](#events), [capability catalog](#discovery), [plugin index](#plugins) |

## Machine checklist

This JSON is a worked plan for `weather`. Replace the package directory, kind list and class names together. Run the commands from the workspace root in order. A missing script, skipped check, nonzero exit, missing export or failed assertion blocks delivery. Fix the source and rerun. Never disable a rule or weaken a test to pass.

```json generator checklist
{
  "read": ["anatomy", "plugins", "injection", "boundaries", "action", "config", "pages", "ship"],
  "package": "@plaios/weather",
  "interfaces": [
    { "id": "weather.action", "kind": "action", "className": "WeatherCapability", "implements": "Capability", "required": [], "optional": [] }
  ],
  "files": [
    "agent-os.package.yaml", "package.json", "tsconfig.json",
    "src/index.ts", "src/action.ts", "web/action/index.tsx",
    "web/styles.css", "test/action.test.mjs"
  ],
  "checks": [
    "pnpm lint",
    "pnpm test:lint",
    "pnpm --dir packages/weather lint",
    "pnpm --dir packages/weather typecheck",
    "pnpm --dir packages/weather build",
    "pnpm --dir packages/weather test",
    "pnpm --dir packages/weather pack --out weather.tgz",
    "tar -tzf packages/weather/weather.tgz"
  ],
  "archive": [
    "package/agent-os.package.yaml", "package/package.json",
    "package/dist/src/index.js", "package/dist/src/index.d.ts",
    "package/dist/web/action/index.js", "package/dist/web/action/index.d.ts",
    "package/web/styles.css"
  ],
  "publish": false
}
```

Check transitive files too. Load the packed class and web entry in a clean fixture with the declared dependencies. Verify no local configuration, secret, unwanted artifact or unresolved workspace version ships. See [Build, pack and install](#ship).

## Reject these outputs

| Reject | Generate instead |
|---|---|
| A dependency on another plugin, a relative escape, a computed loader or a private host endpoint | Use the [public contract](#boundaries) and a declared service. Stop if none exists. |
| A copied interface, a cast to the concrete class or `capabilityDiscovery.register(...)` | Explicitly implement the domain type. Consumers use [get and discover](#discovery). |
| `config.ownerId`, `input.userId`, a model-selected device or `approved: true` | Require trusted identity and origin. Leave authorization to the [gate](#approvals). |
| A raw database provider, a second writer in the same scope or an unfiltered memory read | Use the injected [database](#database) and enforce [user and session scope](#memory). |
| Publishing private prompts, credentials or tool payloads on the bus, in Main or in UI specs | Publish [small facts](#events) and return a [read-only summary](#main-directory). |
| Inferring widgets from exports or importing every bridge to discover a card | Declare `web.canvas` for a [widget](#canvas) or `uiComponents()` for an [OpenUI answer](#chat-components). |
| Sharing audio by importing another transport | Use the [shared voice library](#voice) for audio code. Request real operations through the host catalog. |
| Sending a chat answer to `outputChannel: "video"` | Select [video.present](#output-video) as a companion and keep the primary reply. |
| A test that only imports the package, an ignored lint failure or a release before inspection | Exercise real behavior, pass every check and review the packed files. |
