# PLAIOS

**The Pluggable AI Operating System.** Say it “PLAY-os”. The model, tools, memory, router, channels and review policy are replaceable packages. The host owns the connections between them. A plugin describes its interfaces and dependencies in `agent-os.package.yaml` and implements the contracts exported by `@plaios/core/domain`.

**[Guida a Main, missioni e schermi](docs/main.md)** · [How to run](docs/how-to-run.md) · [Plugin generator checklist](developer-guide/guide/00-generator.md) · [Plugin index](developer-guide/guide/05-plugins.md)

## Try Main from this checkout

Use Node 24.7 or newer and pnpm 10.28.0 for the complete workspace. A Git checkout needs both submodules. If either is empty, run `git submodule update --init --recursive`.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm demo:main
```

Open the printed loopback address. The [temporary demo](tooling/integration/README.md) includes sample lists, an approval, a mission, a budget, reminders, a local notification inbox and a deterministic model. Press Ctrl+C to stop it. Run `pnpm demo:main --check` for the automated path. No external credentials or registry publication are needed.

For a persistent installation, [stage the packages locally](docs/how-to-run.md#local-profile) or select a trusted registry. The [Main profile](examples/plaios.main.yaml) leaves remote channels disabled. The [full profile](examples/plaios.full.yaml) enables Telegram and uses Codex. Both target the exact workspace versions. Review [administrative access](app-dynamic/ADMIN-ACCESS.md) and [existing graph compatibility](packages/memory-graph/COMPATIBILITY.md) before upgrading an installation.

## How a request moves through PLAIOS

<p align="center">
  <img src="docs/assets/architecture.svg" alt="PLAIOS input, memory, routing, tool discovery, execution and outputs" width="100%">
</p>

1. A trusted input supplies the channel, session and identity. The host serializes turns within a session. Guests follow a restricted path.
2. Conversation history, selected memories and owner-scoped context providers prepare the request. Long documents can contribute just the relevant passages.
3. An orchestrator chooses a local response, a direct capability or a model-assisted route. The agent can use an optional economy model. Discovery supplies the allowed catalog.
4. The host checks a capability call, including nested calls, against the current identity, lifetime and approval policy. It publishes bounded activity events. Background jobs persist their own progress.
5. The selected output delivers the response. A companion display can receive an approved visual request mapped to the input’s device and room. A receipt is required to claim delivery.
6. The host records the outcome and updates history. Learning and reflection keep proposed changes available for review.

Read [one turn in detail](developer-guide/guide/02-journey.md). The host passes restricted service views. Installed Node and React packages still run with shared process or browser privileges. Review code before allowing it access to real data.

## Develop a plugin

```sh
pnpm plaios create action weather --yes
pnpm install
```

Start with the [generator checklist](developer-guide/guide/00-generator.md), [quickstart](developer-guide/guide/04-quickstart.md) and [authoring skill](.claude/skills/create-plaios-plugin/SKILL.md). The guide is Markdown and an installable plugin with the tool `read_developer_guide`. Keep package generation, review, publication and deployment separate.

- The [core](core/src/domain/index.ts) defines the contracts. [Dependency injection](developer-guide/guide/30-injection.md), [boundaries](developer-guide/guide/37-boundaries.md) and [ESLint](tooling/eslint-plaios/README.md) describe what a consumer can do.
- The [host](app-dynamic) composes the packages in [packages/](packages), loads their React pages and serves Main. The [UI kit](microfrontend) supplies shared components. Use [Main](developer-guide/guide/25-main-directory.md) for a summary, [Canvas](developer-guide/guide/27-canvas.md) for timely suggestions and [the display protocol](developer-guide/guide/26-output-video.md) for another screen.
- The [package manager](package-manager) owns setup and scaffolding. [Local releases](tooling/release/README.md) use verified archives. The [registry](registry) is optional for local staging.

## Verify the workspace

| Command | Result |
| --- | --- |
| `pnpm build` | Build libraries, the host, CLI, guide and plugins |
| `pnpm typecheck` | Check TypeScript across the workspace |
| `pnpm lint` | Enforce plugin boundaries, contracts and manifest rules with no warnings |
| `pnpm test` | Run ESLint regressions, release tests, package tests and integration tests |
| `pnpm test:integration` | Exercise real plugin compositions with isolated data after a build |
| `pnpm test:ui` | Open Main in local Chrome or Chromium and test navigation, screen pairing, delivery and graph attachments |
| `pnpm pack:main artifacts/my-release --lock` | Pack the local runtime and pin third-party dependencies in a new directory |
| `pnpm stage:main artifacts/my-release ~/my-plaios-profile` | Install a new isolated profile from those tarballs |
| `pnpm plaios` | Configure or start a registry-backed project |
| `pnpm landing:dev` | Run the project landing page |

## Working with the submodules

The host and packages are separate repositories within one pnpm workspace. A coordinated Git release records the changes in [plaios-app](https://github.com/ChomasDev/plaios-app) and [plaios-packages](https://github.com/ChomasDev/plaios-packages), then records the matching submodule commits in the parent. Check all three working trees before updating a checkout. An uncommitted parent diff alone does not include edits inside a submodule.
