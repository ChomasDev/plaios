# PLAIOS Package Manager

CLI and programmatic API for creating PLAIOS plugin packages.

## Run PLAIOS

```sh
pnpm plaios         # first run asks for the AI, channels and tools, writes plaios.yaml + .env, then starts
pnpm plaios init    # redo the setup
```

## Create a plugin

Run the creator from the PLAIOS workspace root.

```sh
pnpm plaios create
pnpm plaios create input,output inbox --yes
pnpm plaios create --kind system2 --kind memory --name assistant --yes
pnpm plaios create events,context,approvals safeguards --yes
```

The installed `plaios` binary accepts the same arguments.

```sh
plaios create --kind action --name browser
```

Supported kinds are `input`, `output`, `action`, `agent`, `orchestrator`,
`discovery`, `database`, `memory`, `system1`, `system2`, `env`, `events`,
`context` and `approvals`. The CLI accepts `ai` as an alias for `system2`.

A plugin may implement any combination of these interfaces. The creator writes
one module per interface, exports them from `src/index.ts`, and registers all of
them in the plugin's `agent-os.package.yaml` manifest.

Each selected interface also receives its own React microfrontend entry.

```text
packages/inbox/
├── src/
│   ├── input.ts
│   └── output.ts
└── web/
    ├── input/index.tsx
    ├── output/index.tsx
    └── styles.css
```

The generated screen uses the shared shadcn/Tailwind configuration editor from
`@plaios/microfrontend` and can be replaced with capability-specific UI.

## Provider defaults

| Kind | Core contract | Generated behavior |
| --- | --- | --- |
| `events` | `EventBusProvider` | In-memory delivery by event type or `*`. The host binds the source with `scope()`. Each subscriber receives a copy. |
| `context` | `ContextProvider` | Summarizes the previous turn's tool counts for the same channel, user and session. Skips guests and anonymous users. Keeps at most 100 sessions in memory. |
| `approvals` | `ApprovalGate` | Denies every call unless its manifest explicitly sets `execution.requiresApproval` to `false`. Input and metadata cannot grant approval. |

Set `execution.requiresApproval: true` in the runtime capability manifest for a
protected tool. The example gate has no grant mechanism. A gate that accepts
grants must verify an owner decision for the exact operation and input through
the control plane. Keep secrets, prompts and raw tool results out of events.

## Check and select a workspace plugin

After linking the new package's workspace dependencies, run the checks and
build its runtime and web entries before starting the host.

```sh
pnpm --filter @plaios/safeguards lint
pnpm --filter @plaios/safeguards typecheck
pnpm --filter @plaios/safeguards build
pnpm plaios init
```

The workspace lint checks the manifest's exported classes for explicit
`implements` clauses and checks imports and package dependencies. Use types
from `@plaios/core/domain` and shared libraries. Declare dependencies by kind
in the consuming interface's `agent-os.package.yaml`. For example, a consumer
that needs storage and can publish events when available declares both.

```yaml
required: [database]
optional: [events]
```

Select the providers in setup. The host resolves these declarations and
injects the services, so the consumer never imports a concrete plugin.

First run and `plaios init` read `plaios.setup` from packages with a manifest
in `packages/*` or `packages/*/*` under the configuration's PLAIOS workspace.
Local entries take precedence over registry entries for the same npm name and
remain selectable if registry search fails. The three provider kinds appear
together under the tools step when created in one package. Select one event
bus and one approval gate at most. Multiple context providers can coexist.

Selected local entries use a pnpm `link:` path relative to the configuration's
`.agent-os/runtime` directory. They skip registry availability and copying
checks. Rebuild after source edits. A configuration with local links needs
the same workspace layout on another machine. Other packages still use the
selected registry.
