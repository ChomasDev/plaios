# PLAIOS Microfrontend

Shared React contracts, configuration UI, theme tokens, and shadcn-style
components for capability-owned PLAIOS screens.

Each plugin exports a separate microfrontend for every interface it implements.
The host imports `@plaios/microfrontend/styles.css` once and mounts the entry
declared by the interface's `web` manifest field.

The host binds `onSaveConfig` to the current page and instance. The editor stays read-only
without that callback. It never calls a management endpoint itself. Private fields start
empty. Leaving them blank keeps existing credentials, including values hidden by the host.
Pass the supplied props through to the editor and use only the component's own data bridge.
