---
id: ship
part: Superpowers
title: Build, pack and install
tagline: Validate the source, inspect the exact archive and keep release decisions separate.
---
Use the workspace's pinned pnpm. Run checks from the workspace root with a real package path. The generated package starts private. Before validation add behavior tests, a working `test` script and the right service declarations. Keep `version` equal in `package.json` and `agent-os.package.yaml`.

Build the public contracts used by the package first when starting from a fresh checkout. For example, run `pnpm --filter @plaios/core build` and `pnpm --filter @plaios/microfrontend build` after linking dependencies. A voice adapter also needs the public `@plaios/voice-profile` build. Check the actual dependency graph for other shared libraries.

## 1. Run every check

```bash workspace root
pnpm lint
pnpm test:lint
pnpm --dir packages/weather lint
pnpm --dir packages/weather typecheck
pnpm --dir packages/weather build
pnpm --dir packages/weather test
pnpm --dir packages/weather pack --out weather.tgz
tar -tzf packages/weather/weather.tgz
```

Run the commands in order and stop on failure. Never skip a missing script, turn off lint, ignore an exit status, remove a failing test or use an empty test command. Keep new production source under lint. Fix the issue and repeat the [checklist](#generator). Apply the same checks to each affected package and test any changed integration against the actual host contracts.

For workspace changes, keep the [plugin index](#plugins) in sync with package names and interface ids. When changing how the host connects plugins, build the workspace with `pnpm build` and run `pnpm test:integration`. The suite uses a temporary runtime, real local plugins and loopback ports. Check which scenarios it exercises and add a focused test for new behavior.

The workspace ESLint configuration checks plugin manifests, package metadata and production sources, including the web entry. `pnpm lint` permits zero warnings. `pnpm test:lint` verifies rejection cases and CLI templates. The package lint and TypeScript checks cover its own changes. Run all of them. A successful build alone cannot establish that a plugin respects [boundaries](#boundaries).

## 2. Open the archive

Inspect `package/package.json` and `package/agent-os.package.yaml` inside the tarball. Verify versions, package name, keywords, interface ids, class exports and dependencies. Ensure `workspace:*` references became resolvable versions. `files` must include the manifest, compiled runtime, types, each web entry, styles and any assets, such as a receiver. Exclude credentials, local config and test data.

In a clean local fixture with the declared dependencies, import the public entry and each web subpath. Construct the class with contract doubles and render the page. A wildcard export can point at a missing file even when the TypeScript build succeeds. Exercise success, invalid input, guest denial, unavailable services, cancellation, reload and any approval or recovery path. Do not claim a host installation was verified from an archive listing alone.

For a complete local release of the public workspace, run `pnpm test:release` after the build. Use `pnpm pack:main artifacts/my-release --lock` to pin runtime dependencies, then `pnpm stage:main artifacts/my-release /absolute/new-profile` and `pnpm test:ui --release artifacts/my-release`. Use fresh destinations and keep the lockfile next to the index. The test starts its own temporary profile. Packaging a public release excludes private drafts. Test a new private package in a separate fixture with no production credentials.

### What a workspace release checks

`pnpm pack:main` runs the root ESLint configuration before creating a release directory. Warnings fail the check. The tool verifies that ESLint saw the package metadata and manifest of every selected plugin. Project-level ESLint configuration cannot replace those rules. Keep the explicit `implements` clauses in source, where the TypeScript checker can still see them.

Packing and staging both check the archive without running the plugin. They verify the manifest, dependency maps, web exports and the imports in compiled code and receiver scripts. They reject direct access to host routes, storage and undeclared process environments. Even after a re-export, only a class registered solely as an `env` provider may read `process.env`. For browser code, bundle local files and leave third-party libraries as declared dependencies. With esbuild, `packages: "external"` keeps those dependencies separate. Main scans the approved entrypoints of enabled panels before opening them.

If the compiled check reports a stale file, rebuild in a clean directory and inspect the resulting package. If the error is in your own code, fix it and add a failing example to the relevant rule. For authorization, scope or lifetime errors, add a host test. A successful check does not authorize installation or prove that a dependency is trustworthy. A standalone `pnpm pack` of a private draft does not perform the workspace release checks.

## 3. Offer the package in setup

The creator includes `plaios`, `capability` and the selected kinds in `keywords`. Check the generated `plaios.setup` entries. Group interfaces by the appropriate step, such as `ai`, `environment`, `database`, `channel` or `tool`. Here is an excerpt for the [local example](#quickstart).

```json package.json excerpt
{
  "plaios": {
    "setup": [{
      "step": "tool",
      "label": "Weather",
      "hint": "Convert a known temperature",
      "components": [{ "interface": "weather.action", "instanceId": "action:weather" }],
      "secrets": []
    }]
  }
}
```

For a provider credential, a setup question's `env` must match the corresponding manifest field. Mark secret questions accordingly. Keep answers out of source control. Select at most one event bus and one approval gate. Several context providers can coexist.

`pnpm plaios init` is an interactive setup operation that can change configuration and start the host. It checks local plugin setup entries in `packages/*` and `packages/*/*` as well as registry entries. Local entries take precedence for the same npm name. A selected local package uses a `link:` path relative to the runtime directory. Rebuild after edits and keep the same layout when moving a linked configuration.

## 4. Release deliberately

Only publish when the user has requested a release and the target registry and access are clear. Remove the private flag only for an intended release. Verify registry configuration, dependency availability, permissions and the exact version, then publish the reviewed package with normal checks enabled. A public release cannot be assumed from a local build.

The Store checks interface pages, adds non-manual entries to `plaios.yaml` with defaults and reloads. Check every instance for activation and web errors, confirm the expected scope and run a harmless example. Keep the previous working pin and preserve data on upgrade. Never retry a failed install by weakening trust or package checks.
