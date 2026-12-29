# How to run PLAIOS

Use the [Main guide](main.md) for the operator workflow, screen pairing and the next plugin generator. This page separates an isolated demo, a persistent local profile and registry-backed development.

## Workspace

Use Node 24.7 or newer for all packages, pnpm 10.28.0, Git and tar. The host itself requires Node 22.15 or newer for its module hooks. Check the engines of the actual plugins you deploy. For a fresh Git checkout use `git clone --recursive https://github.com/ChomasDev/plaios.git`. Source archives with the two projects already included do not need a submodule update.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm demo:main --check
```

Run `pnpm demo:main` to explore a [temporary local graph](../tooling/integration/README.md). Its model, prices and inbox are synthetic. Optional remote integrations stay off. Stopping the demo removes its temporary files.

## Local profile

The instructions below install this checkout’s packages into an empty profile without publishing to a registry. Work from the repository root in one shell. A profile holds private data. Use a fresh private directory and leave the running installation untouched.

```sh
umask 077
stamp=$(node -p 'Date.now()')
release="artifacts/plaios-$stamp"
profile="$HOME/plaios-local-$stamp"
pnpm pack:main "$release" --lock
pnpm stage:main "$release" "$profile"
cp examples/plaios.main.yaml "$profile/plaios.yaml"
cp .env.example "$profile/.env.example"
cd "$profile"
printf 'AGENT_OS_USER_ID=%s\n' "$(node -p 'crypto.randomUUID()')" > .env
./.agent-os/runtime/node_modules/.bin/plaios-app --config ./plaios.yaml --no-install
```

Keep the generated identity stable. Use it for your own channel mappings. This is a new installation with a fresh identity. For an upgrade, preserve the original owner, instance IDs and data locations. Configure Claude Code with an existing local login or set `ANTHROPIC_API_KEY` securely before using a real model. Local clock questions can work without a model call. The optional second Claude Code instance uses `haiku` for the economy tier. Choose a model available on your account or remove `economyModelInstance` and that second instance.

The `--lock` flag resolves runtime dependencies once and writes `runtime-lock.yaml` alongside the tarballs. Keep that file and `release.json` together. Staging verifies the lock and uses frozen mode. Omit the flag for an offline pack with local versions pinned and third-party versions resolved at staging.

The lock step and first staging operation may fetch third-party dependencies from npm. Append `--offline` to the staging command if the pnpm store already contains them. [Release verification](../tooling/release/README.md) checks digests, package metadata and installed files. Trust the origin of the release separately. A digest that ships with an archive is not a publisher signature.

Open `http://127.0.0.1:3100/#main`. Check `/api/health` for the host, `/api/runtime` for component errors and `/api/main` for the owner’s summaries. The sample mission page also opens at `http://127.0.0.1:3210/`. The display receiver uses loopback port 4788 by default. Change ports if another project already occupies them.

## Channels and credentials

| Feature | Setup |
| --- | --- |
| Main | Bind loopback. For a private HTTPS proxy use the exact `PLAIOS_ADMIN_ORIGIN` and `PLAIOS_ADMIN_TOKEN` in the service process. Read [Main access](../app-dynamic/ADMIN-ACCESS.md). Host authentication is evaluated before dotenv loads. |
| Owner | Set `AGENT_OS_USER_ID` to a stable, private account ID. It enables owner-scoped summaries, actions and reviews. It is an identity, not an administrative password. |
| WhatsApp | Upgrade [the adapter](../packages/whatsapp/README.md) and host together. Preserve the existing session directory and configure the owner on the input. Enable the paired send action only when needed. Never run two processes on the same linked account. |
| Telegram | Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and [the user mapping](../packages/telegram/README.md). Enable input before its paired output. Use a separate test bot for staging. |
| Codex | The [full example](../examples/plaios.full.yaml) uses Codex, Telegram and the map tool. Configure Codex login or the API key, select a supported model and review every enabled integration before launch. |
| Voice | [Voice Live](../packages/voice-live/README.md) uses `PLAIOS_VOICE_API_KEY` or `OPENAI_API_KEY`. [Voice Echo](../packages/voice-echo/README.md) also requires a Wyoming endpoint. Set the room on both sides. |
| Displays | Use [pairing](../packages/output-video/README.md). Give other devices a trusted private HTTPS address for the receiver. Keep Main’s credential separate. |
| Research | Enable the optional Perplexity Search component with `PERPLEXITY_API_KEY` or supply another authorized `web.search` capability. For private GitHub Actions monitoring, grant only the read access needed to the selected repositories. |
| Home Assistant | Configure `HOME_ASSISTANT_URL` and `HOME_ASSISTANT_TOKEN`. Check the guest policy, device scope and approval gate before enabling any controls. |
| OpenRouter-compatible HTTP | Set `OPENROUTER_API_KEY` and `OPENROUTER_API_USER_ID` for the trusted account. A request body can no longer choose the authenticated owner. Read the [migration notes](../packages/openrouter-api/README.md). |

Configure a working private output before enabling schedules. Enable only one polling instance per bot. Keep secrets in the service environment or a protected dotenv file. Empty private fields in the settings UI preserve saved credentials. Remove obsolete values at their source. Keep a backup before changing settings.

## Registry workflow

For registry-backed development, `pnpm registry` starts the registry and Store. Its default address is `http://localhost:4873`. Install compatible, reviewed versions of the host and shared packages before plugins that depend on them. A local staging release is independently usable without a registry. Avoid mixing a staged profile’s pinned file overrides with Store updates.

In a separate project, `plaios` runs setup and `plaios start` starts an existing registry profile. In a checkout use `pnpm plaios start --config /absolute/path/to/plaios.yaml`. Without a configuration the host creates a minimal starter including Telegram. The local Main example above is a fuller graph with outside channels disabled.

To add a package, start with `pnpm plaios create action weather --yes`, follow the [generator checklist](../developer-guide/guide/00-generator.md), implement its tests and run the complete verification suite. Keep the two package versions synchronized. Publication and installation into a running project are separate decisions. See [shipping](../developer-guide/guide/35-ship.md).

## Upgrade

1. Inventory package versions, installed plugins outside the workspace, owner mappings, actual data directories, local modifications, paired channels and active tasks. Check [graph compatibility](../packages/memory-graph/COMPATIBILITY.md), especially consumers of older image methods and `reinforce(ids)`. A staged prerelease does not imply a safe in-place upgrade from a higher deployed version.
2. Back up the service unit, executable versions, existing runtime lockfile, private configuration, credentials, consistent SQLite state and files, including node images and uploads. Use a quiescent copy or a database backup mechanism. Copying a live SQLite file alone may omit recent writes in its WAL.
   For legacy JSON uploads, check the original file bytes against a known copy. Older builds could overwrite a JSON upload with its metadata. Restore damaged files from backup before migrating.
3. Verify the backup can be restored to an isolated profile. Start there with external inputs, notification outputs, schedulers and real credentials disabled. Use fresh ports and a test identity for synthetic data. Never start multiple pollers or workers on the same live database or bot.
4. Compare owner visibility, stored rows, attachments and graph relationships against expectations. Exercise a rejected permission, a repeated call, a restart after a checkpoint and a revoked screen. Check the old third-party plugins against the scoped interfaces before enabling them.
5. Switch only after validating the exact profile. On failure stop the new host, restore compatible packages, data, identity and configuration together and restart the previous service. Check health, active components and channel counts before re-enabling notifications.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Main has no summaries | Verify `AGENT_OS_USER_ID`, enabled contributors and `runtimeError` on the runtime snapshot. |
| A configured plugin is unavailable | Check its required services, environment fields, installed version and exported page. In staging launch the profile’s own binary with `--no-install`. |
| An approval appears to do nothing | A manual tool request requires an identical retry. A mission can retry on an event. Old grants expire and cannot be reused. |
| An HTTP request is denied | Verify scheme, host, port, origin and credentials. A wildcard bind alone does not authorize remote access. |
| A display never confirms delivery | Check the pairing, room and input profile, the explicit TV request, the foreground receiver, and allowed media origins. |
| A registry cannot find a local version | Use the verified local release, or choose an available version from the intended registry. Never silently replace a pinned version with latest. |
