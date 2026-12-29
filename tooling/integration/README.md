# Main on a local clone

Use a recursive checkout with the workspace dependencies installed. From the repository root, build once and run the demo.

```sh
pnpm build
pnpm demo:main
```

Open the printed `http://127.0.0.1:…/#main` URL. All names, token counts and rates are examples. Use synthetic data only.

1. Open **Liste personali**. The shopping list has three open items and one completed item. In chat, try “Mostra la lista Spesa” to read the saved items through the actual tool. The demo model cannot edit lists.
2. Open **Mission Control**. The first step has already checked the three open items. In **Approvazioni**, approve the pending `agent-budget.read` request within ten minutes. The worker reads **Agent Budget** and verifies the monthly limit of 5 USD. Denying the request prevents that read. Open **Notifiche Demo** for the local delivery history.
3. Check **Personal CRM**, the on-demand briefing and the suggestion in **Canvas**. The sample cron job stays suspended. Both time-based adapters use an inert scheduler.

Press Ctrl+C to stop the demo and remove its temporary SQLite database, configuration and runtime. Restart for a fresh approval. Main and the display receiver listen only on loopback. The standalone process clears its inherited environment and uses an isolated home, an explicit environment map and synthetic models. No Telegram, external provider or registry is required. Store access, uploads, runtime changes and unapproved bridge methods are disabled.

## Checks

```sh
pnpm demo:main --check
pnpm test:integration
```

The first command starts a fresh demo, checks the host API, grants its own synthetic budget request, verifies the result and exits. The interactive demo leaves the decision to you. The second command runs the isolated runtime, approval, restart and delivery tests.

## Browser verification

After building, run `pnpm test:ui` with an installed Chrome or Chromium browser. On other platforms set `PLAIOS_CHROME` to the executable path. The test creates a fresh browser profile, SQLite database and temporary host. It opens the Main contributors at 1280 and 320 px, checks mobile search, persisted favorites and theme controls, then moves and removes a standalone port. It pairs a local web receiver and waits for an acknowledged list from a synthetic Mac chat. A pending approval shows the same expiry in the Rome and New York time zones. The test grants it from a mobile viewport and verifies that a second use needs a new grant. Finally it opens both graph layouts without reloading Main, then attaches, previews and removes a one-pixel PNG in the private inspector. Use synthetic data only. Browser requests outside the test origins are blocked.

For the same test using only installed PLAIOS archives, run `pnpm test:ui --release <release-directory>`. The test stages a new temporary profile offline, validates the archives and loads both the host and plugins from it. Only the local deterministic model double is added. Populate the pnpm store first with `pnpm stage:main` if third-party dependencies are missing. The temporary profile is removed even on failure.
