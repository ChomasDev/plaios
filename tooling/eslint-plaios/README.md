# PLAIOS plugin contracts

Run `pnpm lint` from the workspace root. For a single plugin, use
`pnpm exec eslint --config ./eslint.config.mjs packages/weather --max-warnings=0`
from the same directory after replacing `weather` with its package directory. Run `pnpm test:lint` to exercise the rules
against fixtures and the CLI's actual plugin templates. Neither check needs a build.
Use `pnpm typecheck` separately to verify method signatures.

The flat config finds `agent-os.package.yaml` in top-level projects such as
`developer-guide`, in `packages/*` and in `packages/*/*`. It checks the manifest,
`package.json` and production files in `src`, `web` and standalone `receiver` directories. The host, tests, fixtures,
vendor files and build outputs stay outside these checks. The shared microfrontend kit also enforces the host-bridge rule so a reusable helper cannot silently issue management requests. Inline ESLint directives
cannot disable the rules.

## Registering an implementation

`plaios/require-contract` follows the manifest's `entry` and `className` (or named
`export`) through package exports and TypeScript re-exports. Each registered class
must have a resolvable public class export and declare `implements` for every role it serves, including roles inherited from
a base class. Helpers and React components have no such requirement.

| Manifest kind | Interface exported by `@plaios/core/domain` |
| --- | --- |
| `input`, `output` | `InputInterface`, `OutputInterface` |
| `action`, `discovery` | `Capability`, `CapabilityDiscovery` |
| `env`, `database`, `memory` | `Environment`, `DatabaseProvider`, `Memory` |
| `agent`, `orchestrator` | `AgentLoop`, `Orchestrator` |
| `system1`, `system2` (legacy `ai`) | `System1`, `System2` |
| `events` | `EventBus` or its scoped extension `EventBusProvider` |
| `approvals`, `context` | `ApprovalGate`, `ContextProvider` |

Imports from `@plaios/core`, namespace imports and aliases resolve to the same domain
symbols. A local interface with the same name fails the check. When adding a kind,
update the mapping in `require-contract.mjs` and the fixtures.

An output or action that reuses a live input declares `required: [input]`. Both roles belong
in the same manifest with matching `className` and `entry`. The default entry is
`.`. An optional input does not establish a pairing. At runtime the host still
needs an active instance and may require `inputInstance` to disambiguate it.

```yaml
interfaces:
  - id: relay.input
    kind: input
    className: Relay
    web: { entry: ./web/input, canvas: chat }
  - id: relay.output
    kind: output
    className: Relay
    required: [input]
```

Omit `web` for the conventional page. An explicit `web` needs a non-empty
`entry`. Its optional `canvas` value selects `scene` or `chat`. The host finds
the instance that supplies that surface.

## Depending on another service

Declare the required interface in the manifest and let the host supply the service.
Import its type from the domain. Shared libraries without a runtime manifest, such
as `@plaios/microfrontend`, `@plaios/systems`, `@plaios/remote-client` and
`@plaios/voice-profile` (including `/profile` and `/effect`), are allowed.

- `plaios/no-private-endpoints` rejects literal private, shared and link-local
  IP addresses and endpoint URLs in plugin code, including model instructions.
  `plaios/valid-manifest` checks descriptions and configuration defaults too.
  Supply private destinations in the operator's profile. Loopback and example
  hosts such as `https://display.example` remain available for local demos.
  The check covers recognizable constants. Review generated prompts and test
  data before shipping, including any settings assembled dynamically.
- `plaios/no-host-storage` rejects identifiable host configuration, runtime,
  private storage paths and manually built publication or upload URLs. Receive
  bytes through `AttachmentReader`, scoped records through `AssetLibrary` and
  finished links through `ArtifactPublisher`. Declare `assetJobs` with a media
  service if work must finish after the answer. The operator assigns the collection.
- `plaios/service-contracts` also rejects erased constructor and service types,
  including `unknown` or `any`. A paired role uses the input's one constructor.
  Keep its dependencies on the input and implement every advertised role.
- `plaios/explicit-environment` rejects the host process environment, direct dotenv
  loaders and implicit child environments. Only an implementation registered
  exclusively as `env` can read `process.env`. Keep that access inside the class.
  Import Node launchers by name and pass an explicit options object with `env`
  last if using spreads. A literal `{}` is enough for an isolated worker.
  A constant alias or `promisify(execFile)` is checked at its call sites. Supply
  a narrowly selected set of keys from the injected view. Test SDK launches too.
  Static checks cannot tell which options a third-party SDK will pass at runtime.
- `plaios/no-plugin-imports` checks imports, exports, type references and CommonJS
  loaders. Use literal specifiers and keep relative paths inside the plugin.
  Computed loads, external file URLs, symlink escapes, runtime code evaluation
  and imports from unlinted folders fail lint. The same [package policy](../../app-dynamic/src/plugin-boundary/package-policy.ts)
  applies before installation and at runtime. Production source cannot import
  build output or helpers from arbitrary folders. The distribution's bundled
  viewer has an explicit, [reviewed inventory](../release/README.md#updating-the-bundled-viewer).
  Its paths and file digests are validated again during packaging and staging.
- `plaios/no-plugin-dependencies` checks runtime, optional, peer and bundled
  dependencies, package aliases and import/export maps. Integration tests may
  declare concrete plugins as `devDependencies`. Production imports still fail.
- `plaios/no-plugin-lookups` checks literal comparisons and collection lookups
  for other workspace plugins by package name, package id, interface id or
  conventional instance id. Use a declared service, a canvas role or the instance
  selected by the user. Capability ids remain valid in `CapabilityCatalog.get()`.
- `plaios/valid-manifest` checks service names, duplicates across `required` and
  `optional`, host-owned config keys such as `cwd` and `ownerId`, and environment names.
  Declare `env` when listing `environmentKeys`. Use uppercase names in that list.
  Both the list and `config[].env` reject credentials prefixed with `PLAIOS_ADMIN_`.
- `plaios/service-contracts` checks the constructor options of each registered class.
  Declare mandatory services in `required`. Optional properties also need a declaration.
  For instance, `memory?: Memory` can use `optional: [memory]`. Declare `discovery`
  to receive `capabilityDiscovery: CapabilityCatalog`. Only the host registers
  capabilities. Use the scoped `Database` and `EventBus` views. Declare literal
  environment reads in `environmentKeys` or `config[].env`.
  The rule checks consumer methods against the domain using TypeScript symbols.
  It follows local assertions, constant aliases, destructuring and property tests.
  Use `Memory.recall()` or `Memory.associate?.()` for shared operations. Casting
  injected memory to `MemoryIndex` or a local interface to call `listNodes()`,
  `neighbors()`, `upsertNode()` or `link()` fails lint. Providers can use their
  own methods internally. A subset such as `Pick<Memory, "recall">` is valid.
- `plaios/host-bridge` detects direct requests to PLAIOS control routes, including
  `/api/runtime`, `/api/components`, `/api/canvas` and `/api/bridge`. This includes
  `window.fetch` and statically identifiable bound requests. Use the microfrontend's
  data bridge or host callbacks such as `onSaveConfig`. Ordinary service requests are allowed.

The workspace lint and [release packer](../release/README.md#plugin-checks) pin
the root configuration. Packing fails before writing archives if source checks
produce warnings or errors. The packer and installer also apply the portable
rules to extracted scripts, including browser receivers. Never substitute
compiled checks for source type checking. JavaScript omits `implements` clauses.

These checks use TypeScript symbols and statically identifiable calls and URLs.
Keep runtime isolation and permission checks in the host for dynamically constructed
values, custom instance ids and third-party code.
