# Local PLAIOS release

Run these commands from a complete checkout or extracted source ZIP with the
workspace dependencies installed, Node 24.7 or newer, pnpm 10.28.0 and tar.
Git is optional. Build first so the compiled entrypoints, web bundles and
worklets reflect your current sources.

```sh
pnpm build
pnpm test:release
stamp=$(node -p 'Date.now()')
release=".agent-os/main-checks/pack-qa-$stamp"
profile="$HOME/plaios-local-$stamp"
pnpm pack:main "$release" --lock
pnpm stage:main "$release" "$profile"
pnpm test:ui --release "$release"
```

Use a new directory for each command. The pack destination must be under
`.agent-os/` or `artifacts/` in this checkout. The profile can be outside the
repository and must be separate from the release. Both commands refuse to
overwrite existing directories.

## Plugin checks

Before it creates a destination, `pack:main` runs ESLint with the workspace
configuration and fails on warnings, errors or unchecked plugin metadata.
Run `pnpm lint` during development to see the same diagnostics. A nested
ESLint config cannot replace the workspace config in either command.

Both `pack:main` and `stage:main` verify the extracted packages. The shared
checks cover manifests, dependency maps, compiled imports, dynamic loading,
management routes, storage, private endpoints and access to process variables.
Only an implementation registered exclusively as `env` may read `process.env`.
Tests cover re-exports, mixed classes and browser entries. Runtime code can
reference its own extracted build files. Source imports from `dist` still fail.
These checks do not run plugin code or grant access to operating-system resources.

In a browser build, leave third-party dependencies external. Main scans the
resolved web entries of enabled components for Vite's dependency cache.
When using esbuild, `packages: "external"` keeps the local code separate
from the declared third-party libraries. See the [graph bundle](../../packages/memory-graph/scripts/build-web.mjs).

## What goes into a release

`pack:main` selects the CLI, package manager, host, core, microfrontend,
developer guide, workspace plugins and their shared runtime dependencies.
It excludes the workspace root, registry, unrelated apps, private packages and
local plugins under `.agent-os/`. It runs pnpm
pack with lifecycle scripts disabled in a temporary copy of the declared
package files. It pins `workspace:*` in declaration order before packing to
keep the same metadata on repeated builds. It never publishes a package.

By default packing runs offline. A version 1 release pins the local packages
and defers third-party resolution to staging. Add `--lock` to create a
version 2 release with `runtime-lock.yaml`. This option invokes the pinned
pnpm in lockfile-only mode, with lifecycle scripts and pnpm hooks disabled.
It can fetch missing registry metadata from npm. Reuse this exact release
when installing on another machine. A later fresh resolution can see newer
third-party versions.

The copy excludes test trees, fixtures, hidden files, uploads, private media,
database files, symlinks and unrelated build outputs. The display receiver
icons, map markers and two referenced satellite layers with attribution are
product assets. The bundled map viewer uses the same reviewed file inventory
in a Git checkout and a source ZIP.
The host uses the Vite web sources. Its old compiled web and landing outputs
are omitted.

Only a verified set of tarballs gets a `release.json`. It records package
names, versions, archive names, byte counts, file counts, SHA-256 digests and
plugin interface IDs. Checks cover exports and re-exports, CLI bins,
workspace dependency versions, compiled imports, manifest roles, web surfaces,
styles and runtime assets. TypeScript inspects the shipped JavaScript without
starting plugins. The source linter's manifest rule also runs on the packed
YAML. It checks the input shared by WhatsApp's output and action and requires
`assets` or `artifacts` when a role requests `assetJobs`. The checks do not
replace a fresh build or functional tests.

## Updating the bundled viewer

Keep `tooling/release/vendor-files.txt` in the source ZIP. Each line names one
reviewed path relative to `packages/action-gods-eye-view/vendor/gods-eye-view/`.
Every file, including executable code, carries a lowercase SHA-256 digest after a space.
Both packing and staging require every listed file and validate those digests.
Extra files in a developer's viewer directory are ignored. Extra vendor paths
inside a tarball fail validation.

For an upstream update, review the changed runtime files and their attribution,
then edit only the corresponding entries. Use `shasum -a 256 <file>` for each
changed runtime file or asset. Run `pnpm test:release` before packing. In a Git
checkout the suite also verifies that each listed file is tracked.

## Installing a profile

`stage:main` checks the archive list, SHA-256 digests, package metadata and
manifest IDs before invoking pnpm. Use a release from a trusted source. The
index detects changes to the archives and carries no publisher signature.

For version 2 it also checks the lockfile digest, single workspace, overrides,
registry sources and per-package integrity before pnpm runs. Each local entry
must match the corresponding archive's SHA-512. Staging uses `--frozen-lockfile`
and compares the installed lockfile with the original bytes. A missing or
changed lockfile stops installation. The same applies to a lockfile next to
a version 1 index.

The new profile contains `.agent-os/runtime/`, including a copy of the
archives, an isolated workspace with `packages: []`, a private package
manifest, its own lockfile and installed modules. Relative `file:./archives/`
dependencies and overrides pin the entire local graph. React and React DOM
are pinned to 19.2.4. The installer skips lifecycle scripts and pnpm hooks.
After installation it checks local resolutions in the lockfile, repeats the
archive digests and compares every installed PLAIOS file with the unpacked
release.

Use `--offline` when the pnpm store already contains all third-party dependencies
for this platform. Omit it to prefer cached dependencies and fetch missing
third-party packages from `https://registry.npmjs.org/`.

### Retrying a failed installation

Staging installs at the final path because pnpm launchers can embed absolute
paths. A normal installation or verification failure removes the newly created
runtime if the original directories and expected contents can still be
identified. Its parent directories are removed only if empty. If the profile
directory is gone, rerun the same command after resolving the reported error.

Staging preserves the original error. A conflicting file, a changed directory,
an unexpected runtime entry or an interrupted cleanup can leave a partial
profile or a private `.failed-runtime-*` directory beside it. Inspect these
before removing anything. Use a fresh profile path if the original still
exists. Existing profiles and sibling files are never part of recursive cleanup.

## Running the local host

Staging never starts a server, claims a demo port, creates a configuration or
copies credentials. Supply a separate `plaios.yaml` in the new profile with
the desired components and a free local port. Run the installed host directly
to preserve the staged package versions.

```sh
cd "$profile"
./.agent-os/runtime/node_modules/.bin/plaios-app --help
./.agent-os/runtime/node_modules/.bin/plaios-app --config ./plaios.yaml --host 127.0.0.1 --no-install
```

If the configuration is absent the host creates its starter configuration,
which includes Telegram. Use a synthetic configuration for an isolated demo.
The separate `pnpm demo:main` command creates a temporary profile with its own
loopback ports. Starting the installed host can activate any integrations
enabled in its configuration.
