---
id: boundaries
part: Superpowers
title: Plugin boundaries and trust
tagline: Use public contracts for every integration. Keep lint, host checks and owner authorization intact.
---
A plugin owns its package. It may read its own files and use public dependencies to perform its declared job. Cross-plugin communication goes through the host's [declared services](#injection). If a needed operation has no public contract, describe the missing contract and stop that integration. Never work around the boundary.

## Allowed imports

- Keep runtime, React entries, styles, assets, local aliases and re-exports inside the package. Use literal imports. A pnpm link to a whole package can be valid. A symlink escaping one of its entry files is unsafe.
- Use public exports of `@plaios/core`, especially `@plaios/core/domain`, and `@plaios/microfrontend`. The shared libraries are `@plaios/systems`, `@plaios/remote-client` and `@plaios/voice-profile`. Use the `RemoteClient` contract and the shared transport for permitted remote operations. Never import an SSH plugin's implementation.
- [Voice Live and Echo](#voice) each declare the shared audio library in `package.json`. Import `@plaios/voice-profile/profile` or `@plaios/voice-profile/effect`. The library has no plugin manifest and confers no capabilities, identity, network transport or device access. Keep the two plugins independent.
- Node built-ins and ordinary third-party libraries are available for legitimate package work. Declare real dependencies. A package with its own plugin manifest is still a plugin under an unrelated npm name. A concrete provider used by an integration test belongs only in test code and `devDependencies`.

## Borrow a narrow view

A constructor accepts only the service methods it uses. Import the domain type or select a smaller set with `Pick`. For example, a voice input that saves history can accept `Pick<Memory, "remember">`. Keep `DatabaseProvider.scope`, raw SQL, graph traversal, registration and lifecycle methods off consumer views. A local interface, `as any` assertion or type guard cannot expand permissions. Optional [memory associations](#memory) still require two records owned by the same user.

## Reject workarounds

| Forbidden pattern | Contract to use |
|---|---|
| Importing a sibling plugin, its types, private files, host, CLI or global runtime | Domain types and declared views. Move genuinely reusable code to a reviewed shared library. |
| Smuggling an implementation through aliases, package maps, deep paths, symlinks, vendored code, computed loaders, dynamic evaluation or a subprocess | A literal public dependency. Never escape the package or load code supplied by a model. |
| Calling another plugin's bridge, admin route or private local server | Its approved catalog operation, a domain event or a read-only Main summary. The page uses its own bridge. Only the host reads the [Canvas directory](#canvas) and collects [OpenUI specs](#chat-components). |
| Casting a view back to a provider, using global state or opening another component's database or config files | Only the exposed methods. Treat stale views and absent services as unavailable. |
| Erasing constructor option types with `unknown` or `any`, rebuilding an upload URL or private directory | Use [media contracts](#assets). A message reader, collection, job and published artifact have different lifetimes. |
| Including personal addresses in model instructions, endpoint defaults or test conversations | Use a reserved example such as `https://display.example`. Let the operator configure the address in a private profile. |
| Copying the host environment, loading a dotenv file or passing an implicit environment to a subprocess | [Declare keys and construct a minimal child environment](#env). Test the actual launched process with a synthetic sentinel. |
| Promoting a guest or trusting an approval id, forged event, stored prompt or tool result | Verify the transport identity. Protect both tool execution and the owner control plane. |

## What enforces this

Run `pnpm lint` and `pnpm test:lint` from the workspace root. The workspace allows zero warnings. `plaios/require-contract` checks the exported class for each role. Omitting both `className` and the named `export` fails this check. `plaios/no-plugin-imports` and `plaios/no-plugin-dependencies` check imports, runtime dependency metadata and maps. `plaios/valid-manifest`, `plaios/service-contracts` and `plaios/host-bridge` check declarations, service use and direct host calls. `plaios/explicit-environment` checks direct access to ambient variables and enforces explicit child environments for Node launchers. `plaios/no-host-storage` rejects recognized host paths and manufactured download URLs. `plaios/no-plugin-lookups` blocks known plugin and instance lookups. `plaios/no-private-endpoints` rejects hardcoded internal addresses in source, including model instructions. The manifest rule also checks descriptions and defaults. Inline directives cannot switch off these checks. Keep production code in `src` and `web`. A standalone web receiver can live in `receiver`. Imports from unchecked helper directories fail. Never move executable plugin code under excluded tests, fixtures, vendor or build directories. The existing map viewer uses an explicit inventory. Packing and staging check the digest of every file on that list.

The host checks package identities, resolved targets and imports through Node and Vite. A boundary violation can raise `ERR_PLAIOS_PLUGIN_BOUNDARY`. The runtime also restricts service methods and enforces capability policy. Lint cannot prove every runtime path or validate every caller. Test the negative cases with the [generator checklist](#generator).

> **Warning** These checks are defense in depth for trusted code. They provide no OS sandbox, filesystem isolation, network isolation or protection from every dependency or process. Review packages and transitive dependencies before installation. Keep management access private. Use separate operating-system controls where stronger isolation is required.
