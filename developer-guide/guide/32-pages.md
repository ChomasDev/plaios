---
id: pages
part: Superpowers
title: Pages, ports and the data bridge
tagline: Ship a React page for every interface and reach it through Main or an optional local webPort.
---
Every interface needs a resolvable web entry. The default is `./web/<kind>` with a default React export. An explicit `web.entry` can reuse a page. Export it from `package.json` and check its compiled file in the tarball.

```tsx web/action/index.tsx
"use client";

import { CapabilityMicrofrontend, type MicrofrontendProps } from "@plaios/microfrontend";

export default function WeatherPage(props: MicrofrontendProps) {
  return <CapabilityMicrofrontend {...props} />;
}
```

`MicrofrontendProps<TData>` supplies `component`, optional `data` and optional `onSaveConfig`. Use `CapabilityMicrofrontend` for the standard configuration editor and summary, or compose `MicrofrontendFrame`, `ConfigurationEditor`, `InstanceSummary` and the shared controls. A custom page can use its own layout.

## Open one plugin

Use the URL-encoded **instance id** in each route. Open `#main/<id>` within [Main](#main-directory), `#plugin/<id>` for a standalone page or `#component/<id>` to manage the component. For example, `/#plugin/input%3Atelegram` opens the standalone Telegram input. In `plaios.yaml`, set `webPort` on the component alongside `instanceId`, outside `config`.

```yaml plaios.yaml component excerpt
components:
  - package: "@plaios/telegram"
    version: 0.2.0
    interface: telegram.input
    instanceId: input:telegram
    webPort: 3210
```

Open `http://127.0.0.1:3210/`. The loopback listener embeds Main's existing page, or redirects for a specific IPv6 destination. `GET /health` checks the listener alone. The listener forwards no API calls. The page uses Main's permissions and runtime. A separate port provides no extra authentication or isolation.

Open the app and select its settings button, or find the component in **Impostazioni**. Expand **Versione, porta e riavvio**, choose a port and save. Clear the field and save to remove the listener. If the new listener cannot bind, the host keeps the previous setting. A plugin cannot create or change this listener through its injected services.

Choose an unused integer from 1 to 65535, distinct from Main's port and other component ports. Test a conflict, an occupied port and removal on reload. Omit `webPort` to keep the view on Main alone. A [passive screen receiver](#output-video) uses its own separate transport.

Main checks the socket, Host and browser origin. A wildcard bind alone cannot expose management access. Keep the default on loopback or use a trusted tunnel. A private HTTPS reverse proxy requires the host process settings `PLAIOS_ADMIN_ORIGIN` and `PLAIOS_ADMIN_TOKEN`. With a token, local requests also authenticate. Keep the token out of URLs, plugin configuration, bundles and logs. A standalone port still uses Main's own authority and policies. See the host's `ADMIN-ACCESS.md` before changing deployment settings.

## Bridge only what the page needs

The host serializes `microfrontendData()` into page data and turns functions into callable browser actions. Return a narrow, owner-authorized snapshot. For a private page, expose no records or controls without a configured owner. Authenticate page and bridge access at the host. Check ownership and validate arguments again on the server for each action.

```ts method on a private plugin
async microfrontendData() {
  const owner = this.ownerId;
  if (!owner) return { configured: false };

  return {
    configured: true,
    counts: await this.countsFor(owner),
    queries: { refresh: () => this.countsFor(owner) },
  };
}
```

- The host binds a function to its path. A call under `queries.` skips the automatic refresh. Other calls refresh page data. Naming something a query confers no permission.
- Return plain data. Dates become ISO strings, bigint becomes a string and bytes become a length descriptor. Cycles and class instances are omitted. Never expose a database, environment, provider, catalog, arbitrary method dispatcher or another plugin's controls.
- A web component uses only its own bridge. Never call host management endpoints directly or use a chat renderer to issue approvals. For a cross-plugin overview, use the [Main directory](#main-directory).
- Use only the host-provided `onSaveConfig` callback and pass the full visible config object. Without that callback, including on chat and scene surfaces, the shared editor is read-only. Keep secrets in [environment-backed settings](#config). Treat page refresh and plugin reload as separate lifetimes.

## Styling

```css web/styles.css
@import "@plaios/microfrontend/styles.css";
@source ".";
```

Use host theme tokens and prefix local styles. For [chat components](#chat-components), declare the public spec in `uiComponents()` and export `openui` from the web entry. Keep shared specs free of backend imports. For an automatic [Canvas widget](#canvas), opt into `web.canvas` and export `Scene` or `Chat`. Leave it unset when a summary link suffices.
