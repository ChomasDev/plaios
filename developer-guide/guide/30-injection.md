---
id: injection
part: Superpowers
title: What the host hands your constructor
tagline: Declare dependencies on each interface. Borrow the smallest public view that does the job.
---
The host calls `new YourClass(options)`. The object contains resolved [config](#config), project paths `cwd` and `workingDirectory`, and an optional host-supplied `ownerId`. The host resolves the owner from `AGENT_OS_USER_ID`. A plugin must never configure or infer the owner itself. An authenticated turn's `userId` and the configured owner serve different purposes.

## Service declarations

Services are injected only when listed under `required` or `optional` for the consuming interface. List each service once across both arrays. A missing required service prevents activation. Handle an absent optional service explicitly. Unknown dependencies are errors, even in `optional`. Use the actual dependency name on the left and the constructor key on the right.

| Declare | Constructor key and domain type | Scope |
|---|---|---|
| `env` | `env: Environment` | Only declared environment names. An env composition instead gets `providers: Environment[]`. |
| `database` | `database: Database` | [Instance namespace](#database), with no provider methods. |
| `memory` | `memory: Memory` | [User-scoped operations](#memory), without lifecycle or graph internals. |
| `assets` | `assets: AssetLibrary` | The operator's [owner collection](#assets), supplied through a capable memory provider. |
| `artifacts` | `artifacts: ArtifactPublisher` | [Private downloads](#assets) and the associated `dataDirectory`. |
| `assetJobs` | `assetJobs: AssetJobs` | [Media tasks](#assets). Also declare `assets` or `artifacts`. |
| `events` | `events: EventBus` | Publish and subscribe as this instance. |
| `main` | `main: MainDirectory` | Read [owner summaries](#main-directory), excluding this instance. |
| `discovery` | `capabilityDiscovery: CapabilityCatalog` | [get and discover](#discovery), mediated execution only. |
| `system1` | `system1: System1` | Typed judgments. |
| `system2` | `system2: System2` | Generative model. Also `model` unless a config field named `model` occupies it. |
| `input` | No borrowed input object | A paired output or action shares the same live transport. |

An explicit `economyModelInstance` on a System 2 consumer can supply `economyModel`. See [model selection](#models). An agent, router or discovery consumer gets no implicit model. There is no constructor dependency for approval grants, context providers, live outputs or arbitrary component instances.

The host reads [Canvas contributions](#canvas) through `CanvasDirectory` and [OpenUI specs](#chat-components) through `uiComponents()`. Neither is an injectable service. Do not add `canvas` or `openui` to the dependency arrays. A [shared library](#boundaries) belongs in `package.json`.

## Match options to the manifest

```yaml on a consuming interface
required: [database, discovery]
optional: [events]
config:
  - key: maxAttempts
    type: number
    default: 6
```

```ts src/worker-options.ts
import type { CapabilityCatalog, Database, EventBus } from "@plaios/core/domain";

export interface WorkerOptions {
  database: Database;
  capabilityDiscovery: CapabilityCatalog;
  events?: EventBus;
  ownerId?: string;
  maxAttempts?: number;
}
```

## Loading and lifetimes

The dynamic host loads `env`, `database`, `events`, `memory`, models, `approvals`, `discovery`, `context`, inputs, outputs, actions, the agent and the orchestrator in that order. Choose dependencies that can exist when you load. The host registers capabilities after construction. Resolve catalog entries when doing the work.

A paired output or action declares `required: [input]` and matches the input’s package, runtime entry and class, or named export if no class is specified. If several matching inputs exist, choose the intended one with `config.inputInstance`. A shared adapter uses the input's options and lifetime. Declare constructor dependencies on the input. The output owns delivery. A declared action alone owns registration of the sending tool, even when the operator omits or disables that action. The transport tool is private to the configured owner. Ordinary interfaces with identical class names are independent.

For older adapters with the same input, paired output and dependency-free action, the host reuses the input as well. Generated packages must declare both pairings explicitly. Await `initialize()` before the agent starts listening and prepare to stop or close the shared instance once.

Service views expire on shutdown or reload. Stop your own work, release subscriptions and avoid retaining old views or calling lifecycle methods on borrowed services. The implementation is in `app-dynamic/src/component-options.ts`, `service-views.ts` and `capability-access.ts`. Read those files when verifying host behavior. Never import them into a plugin.
