---
id: config
part: Superpowers
title: Configuration and secrets
tagline: Resolve configuration once, validate it at the boundary and keep private values off every surface.
---
Each interface declares its own fields. A field names a constructor option, its type, optional environment fallback, default, requirement and description.

```yaml agent-os.package.yaml interface excerpt
config:
  - key: apiKey
    env: WEATHER_API_KEY
    type: secret
    required: true
    description: Forecast provider credential
  - key: timeoutMs
    type: number
    default: 10000
    description: Request timeout in milliseconds
  - key: includeWind
    type: boolean
    default: false
```

## Resolve and validate

1. The host starts with a copy of the component's `config` in `plaios.yaml`.
2. For a field that is undefined or an empty string, it checks the declared `env` key through the environment provider. An installed provider is authoritative. With no provider the host reads that declared key from its process. A fallback can resolve a field even without a direct `env` service.
3. For an unresolved value, use the field's `default`. An unresolved required field prevents activation. An explicit saved value, including a default already written by setup, takes precedence.
4. The host coerces a declared `number` to a finite number. A `boolean` accepts booleans and the strings `"true"`, `"false"`, `"1"` and `"0"`. Validate the application's own ranges, lengths, URLs, enums, path ownership and secret formats in the constructor.

Use `string`, `number`, `boolean` or `secret`. Configuration data is still untrusted. Avoid copying arbitrary config keys onto the instance. The host reserves service and identity names, including `cwd`, `ownerId`, `providers`, `env`, `memory`, `database`, `events`, `approvals`, `main`, `discovery`, `capabilityDiscovery`, `system1`, `system2`, `economyModel`, `contextProviders`, `signal`, `assets`, `assetJobs`, `artifacts`, `dataDirectory` and `assetNamespace`. Prototype keys are forbidden. Only the operator can grant [a collection](#assets) at the top level of the component.

## Handle secrets

- Keep credentials in the trusted environment or secret provider. Reference only the variable name in the manifest. Declare [environmentKeys](#env) for any additional exact names needed through a declared environment service. Never ask for host admin credentials.
- `type: secret` makes `read_capability_docs` show only whether the field is set. It cannot encrypt a value saved in a file. Avoid pasting secrets into page config, defaults, fixtures or examples.
- Keep secrets out of URLs, logs, error text, chat, Main, event payloads, bridge results and packed files. A feature-specific client should hold its own credentials.
- A [page](#pages) passes the visible settings through `onSaveConfig`. The host strips private fields from the response, including private values nested in objects and lists. The editor keeps a secret blank. An omitted or empty private field preserves the stored value. A nonempty replacement updates it. To remove an existing credential, remove it from its actual source, including YAML overrides, and reload.
- Validate before saving. Test a missing secret, a malformed configuration, an edit to an unrelated setting and a failed reload. Check the bridge, public snapshot, tool documentation and summaries for accidental disclosure.
