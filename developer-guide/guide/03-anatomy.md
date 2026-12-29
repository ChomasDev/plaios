---
id: anatomy
part: Start here
title: Anatomy of a package
tagline: One npm package, one manifest and a page for every interface.
---
A plugin is an npm package with a schema version 1 `agent-os.package.yaml`. The workspace discovers plugins in `packages/*` and `packages/*/*`. The [quickstart](#quickstart) builds this one.

```text packages/weather
agent-os.package.yaml
package.json
tsconfig.json
src/index.ts              public exports
src/action.ts             WeatherCapability
web/action/index.tsx      default React export
web/styles.css
test/action.test.mjs
```

```yaml agent-os.package.yaml
schemaVersion: 1
id: weather
name: Weather
version: 0.1.0
description: Convert forecast temperatures locally
interfaces:
  - id: weather.action
    kind: action
    name: WeatherCapability
    entry: .
    export: .
    className: WeatherCapability
    description: Convert a known Celsius temperature to Fahrenheit
    required: []
    optional: []
    startup: { when: always }
```

## Four different names

| Example | Meaning |
|---|---|
| `@plaios/weather` | npm package name. Keep the package and YAML versions equal. |
| `weather.action` | Interface id referenced by `components[].interface` in `plaios.yaml`. |
| `action:weather` | Configured instance id. Keep it stable and [unique after database normalization](#database). |
| `weather.convert` and `convert_temperature` | Capability id used by discovery and provider-safe tool name used by the model. Declare these on the class's runtime manifest. |

## Pick one of the 14 kinds and implement its contract

Import the actual interface from `@plaios/core/domain`. Write `implements` explicitly on every registered class, even a subclass. The lint rule resolves the exported symbol through the package entry and re-exports. A local lookalike fails. New code uses `system2` for the legacy `ai` kind.

| Kind | Contract | Responsibility |
|---|---|---|
| [input](#input) | `InputInterface` | Receive messages or run a scheduled worker. |
| [output](#output) | `OutputInterface` | Deliver replies or provide a companion display. |
| [action](#action) | `Capability` | Execute a typed tool. |
| [memory](#memory) | `Memory` | Store working history and durable facts. |
| [orchestrator](#orchestrator) | `Orchestrator` | Select a route using descriptors. |
| [agent](#agent) | `AgentLoop` | Run the chosen tools and model. |
| [discovery](#discovery) | `CapabilityDiscovery` | Index host-supplied descriptors. |
| [system1](#models) | `System1` | Answer typed questions. |
| [system2](#models) | `System2` | Generate answers and call functions. |
| [database](#database) | `DatabaseProvider` | Supply isolated storage views. |
| [env](#env) | `Environment` | Provide settings and secrets. |
| [events](#events) | `EventBusProvider` | Bind sources and deliver domain events. |
| [approvals](#approvals) | `ApprovalGate` | Authorize exact requests. |
| [context](#context) | `ContextProvider` | Supply advisory fragments and observe outcomes. |

`main` is a [directory dependency](#main-directory). A contributor adds a method to an existing class. The host consumes [Canvas suggestions](#canvas) directly. Missions, learning, budgets and paired displays also use existing kinds.

## Resolve the exports

The host constructs `new WeatherCapability(options)` from the package export named by `entry` (default `.`). Use the exact named `className` exported by `src/index.ts`. A named `export` is a fallback. The page convention is `./web/<kind>`, default export, optional `./web/styles.css`. An explicit `web` object names its own `entry`, `export` and optional `styles`. Keep resolved targets inside the package.

```json package.json excerpt
{
  "type": "module",
  "exports": {
    ".": { "types": "./dist/src/index.d.ts", "import": "./dist/src/index.js" },
    "./web/*": { "types": "./dist/web/*/index.d.ts", "import": "./dist/web/*/index.js" },
    "./web/styles.css": "./web/styles.css"
  },
  "files": ["dist", "web", "agent-os.package.yaml"]
}
```

Declare [services](#injection) and [config](#config) per interface. `startup.when` accepts `always`, `ifConfigured` or `manual`. Store auto-add skips manual entries. Validate required config in every case. Descriptive YAML fields such as `surfaces`, `permissions` or `capability` never grant authority. The executable tool schema and execution policy live on the [capability](#action).

To add an automatic [Canvas widget](#canvas), set `web.canvas` to `scene` or `chat` on the interface with the corresponding named export. Keep the ordinary page. [OpenUI](#chat-components) uses a separate host declaration for each renderer.

## Several roles

Telegram uses the same adapter class for a paired input and output. Cron exposes a management capability from its input. Prefer separate classes for independent roles. For a shared transport, verify which instance owns the configuration, database and listener, including on reload. A second interface must never be a way to acquire another instance's services.
