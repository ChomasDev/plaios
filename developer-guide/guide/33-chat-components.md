---
id: chat-components
part: Superpowers
title: Chat components
tagline: Pair a small model-facing spec with a React renderer and a scoped data query.
---
A capability can teach the web chat to draw cards. The model supplies typed arguments in the host's UI language. A React component renders them. Keep the answer readable in plain text for other channels.

## One name on both sides

The host reads `uiComponents()` from the runtime instance with a web entry. Return a synchronous array of public `UIComponentSpec` objects. Keep the method pure and cheap. Put the spec in a React-free module inside your own package and share it with the web entry. An `openui` export alone does not register a component.

```ts src/ui-components.ts
import type { UIComponentSpec } from "@plaios/core/domain";

export const WEB_SOURCES: UIComponentSpec = {
  name: "WebSources",
  description: 'Show sources after search_web. Use WebSources("returned-id") with the actual result id.',
  props: [{ name: "searchId", type: "string", description: "Id returned by search_web." }],
};
```

```tsx web/action/index.tsx excerpt
import type { OpenUIComponentModule } from "@plaios/microfrontend";
import { WEB_SOURCES } from "../../src/ui-components.js";
import { WebSources } from "./chat/web-sources.js";

export const openui: OpenUIComponentModule<SearchBridge, { searchId?: string }>[] = [
  { ...WEB_SOURCES, component: WebSources },
];
```

This excerpt assumes the plugin's own `SearchBridge` type and `WebSources` renderer. Also export the default [page](#pages). A separate `Chat` export can show a compact companion under an answer that used the capability. To show that widget automatically in [Canvas](#canvas), declare `web.canvas: chat`.

## Register metadata and load on demand

The host validates the public declarations and sends them as `chatComponents`. It considers the first 64 specs per interface. Use a unique component name and up to 32 uniquely named props. Names begin with an ASCII letter or underscore, continue with letters, digits or underscores and fit in 100 characters. Avoid `__proto__`. Descriptions allow 2,048 characters for the component and 1,024 per prop. Invalid declarations are skipped. The browser keeps the first definition for a repeated component name.

The browser builds its OpenUI library from that metadata. Only rendering a referenced component imports the corresponding module, resolves the named `openui` item, loads styles and reads the instance's bridge if present. A renderer with self-contained arguments needs no data bridge. Keep module initialization free of effects. Missing renderers or failed bridge reads can offer a link back to the component.

## Renderer contract

The renderer gets `MicrofrontendProps<TData>`, `args: TArgs` and an optional `onOpen(instanceId)`. Spec props support `string`, `string[]`, `number` and `boolean`, with optional positional arguments. Use the same names, order and types in the renderer.

- Explain when to display the card and which preceding result supplies its id. Pass an opaque id instead of URLs or private data. Validate the id and verify owner access on the server. Treat model arguments as untrusted.
- Fetch through your own read-only bridge query. Handle missing, expired or foreign results safely. Never run a command, send a message or approve an action just because a card rendered.
- Use `onOpen` for navigation. Keep interactive management on the authenticated page. Render text safely, validate external links and keep secrets out of props.

Test a real returned id, a fabricated id, missing data and a text-only destination. Assert that reading specs loads no browser renderer or bridge and that an answer mentioning a single card leaves unrelated modules untouched. A [paired screen](#output-video) uses passive typed frames and cannot render these React components.
