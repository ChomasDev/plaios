import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import test from "node:test";
import { ESLint } from "eslint";
import config from "../../eslint.config.mjs";
import { readPlugins } from "./workspace.mjs";
import "./test/cli-templates.mjs";

const cwd = resolve(import.meta.dirname, "fixtures");
const entryFile = "packages/relay/src/index.ts";
const entry = readFileSync(resolve(cwd, entryFile), "utf8");
const eslint = new ESLint({
  cwd,
  overrideConfigFile: true,
  overrideConfig: [
    ...config,
    {
      settings: { plaios: readPlugins(cwd) },
      languageOptions: { parserOptions: { project: resolve(cwd, "tsconfig.json") } },
    },
  ],
});

async function lint(source, filePath = "packages/relay/src/helper.ts") {
  const [result] = await eslint.lintText(source, { filePath });

  assert.equal(result.fatalErrorCount, 0, JSON.stringify(result.messages));

  return result.messages.filter(({ severity }) => severity === 2);
}

test("resolves aliases, namespace imports, generics, default exports and React helpers", async () => {
  const results = await eslint.lintFiles(["packages/relay/src", "packages/relay/web"]);

  assert.equal(results.length, 5);
  assert.deepEqual(results.flatMap(({ messages }) => messages), []);
});

test("checks each manifest role through re-exports and rejects local lookalikes", async () => {
  const [result] = await eslint.lintFiles(["packages/team/broken/src/classes.ts"]);
  const missing = [
    "OutputInterface",
    "Environment",
    "EventBus",
    "ApprovalGate",
    "ContextProvider",
    "System2",
  ];

  assert.equal(result.messages.length, missing.length);

  for (const [index, message] of result.messages.entries()) {
    assert.equal(message.ruleId, "plaios/require-contract");
    assert.equal(message.messageId, "missing");
    assert.match(message.message, new RegExp(`implement ${missing[index]} from @plaios/core/domain`));
  }
});

test("requires explicit contracts on aliased exports, anonymous classes and class expressions", async () => {
  const relay = await lint("export class Relay {}", "packages/relay/src/relay.ts");
  const context = await lint("export default class {}", "packages/relay/src/context.ts");
  const gate = await lint(entry.replace("implements Policy", ""), entryFile);

  assert.equal(relay.length, 2);
  assert.match(relay[0].message, /PublicRelay.*InputInterface/);
  assert.match(relay[1].message, /PublicRelay.*OutputInterface/);
  assert.match(context[0].message, /ContextProvider/);
  assert.match(gate[0].message, /ApprovalGate/);
});

test("allows the scoped event provider exported by the domain", async () => {
  const messages = await lint(entry.replace("EventBus,", "EventBusProvider as EventBus,"), entryFile);

  assert.deepEqual(messages, []);
});

test("fails when an export disappears or hides its class behind an untyped cast", async () => {
  for (const source of ["export {};", "export default (class {} as any);"]) {
    const messages = await lint(source, "packages/relay/src/context.ts");

    assert.equal(messages[0]?.messageId, "unresolved", source);
  }
});

test("reports a missing manifest entry even when there is no source file to lint", async () => {
  const [result] = await eslint.lintFiles(["packages/team/broken/package.json"]);

  assert.equal(result.messages.length, 1);
  assert.equal(result.messages[0].line, 1);
  assert.equal(result.messages[0].messageId, "unresolved");
  assert.match(result.messages[0].message, /NoEntry/);
});

test("rejects static, type-only, relative, re-exported, dynamic and CommonJS imports", async () => {
  const [result] = await eslint.lintFiles(["packages/team/broken/src/dependencies.ts"]);

  assert.deepEqual(result.messages.map(({ line }) => line), [1, 2, 3, 4, 5, 6, 7, 8]);

  for (const message of result.messages) {
    assert.equal(message.ruleId, "plaios/no-plugin-imports");
    assert.equal(message.messageId, "concrete");
    assert.match(message.message, /@plaios\/relay/);
  }
});

test("checks the web surface and uses package metadata independently of directory names", async () => {
  const messages = await lint('import "@example/broken/page";', "packages/relay/web/page.tsx");

  assert.equal(messages.length, 1);
  assert.equal(messages[0].messageId, "concrete");
});

test("allows self imports and shared libraries, including names with a common prefix", async () => {
  const messages = await lint(`
    import "@plaios/core/domain";
    import "@plaios/core";
    import "@plaios/microfrontend";
    import "@plaios/systems";
    import "@plaios/remote-client";
    import "@plaios/voice-profile/profile";
    import "@plaios/voice-profile/effect";
    import "@plaios/relay/roles/context";
    import "@example/broken-tools";
    import "./relay.js";
    import "node:path";
    export * from "./context.js";
  `);

  assert.deepEqual(messages, []);
});

test("leaves host code, generated files, test helpers and fixtures outside the rules", async () => {
  for (const path of [
    "app-dynamic/src/index.ts",
    "packages/relay/test/integration.ts",
    "packages/relay/src/__tests__/adapter.ts",
    "packages/relay/src/example.test.ts",
    "packages/relay/src/fixtures/adapter.ts",
    "packages/relay/vendor/example/src/index.ts",
    "packages/relay/dist/src/index.ts",
  ]) {
    assert.equal(await eslint.isPathIgnored(path), true, path);
  }
});

test("blocks computed paths, indirect loaders and alternate resolution bases", async () => {
  for (const source of [
    "import(name)",
    'import(new URL("file:///other/entry.js"))',
    'import("@example/" + plugin)',
    'import(`@example/${name}`)',
    "require(name)",
    'declare const require: any; require("@example/broken")',
    'declare function require(id: string): unknown; require("@example/broken")',
    "require.resolve(name)",
    "module.require(name)",
    'module[key]("@example/broken")',
    'const host = globalThis; host.require("@example/broken")',
    'const { require: load } = module; load("@example/broken")',
    'const alias = module; alias.require("@example/broken")',
    'const other = process.mainModule; other.require("@example/broken")',
    "const alias = require",
    "import.meta.resolve(name)",
    "const resolve = import.meta.resolve",
    'require("node:module")',
    'import("node:module")',
    'import { createRequire } from "module"; createRequire("file:///other")("./index.js")',
    'import { createRequire } from "module"; createRequire("file:///other").resolve("library")',
    'import { createRequire as make } from "node:module"; const req = make(import.meta.url); req(name)',
    'import { createRequire } from "module"; createRequire(import.meta.url)("@example/broken")',
    'import { createRequire } from "module"; export const loader = createRequire(import.meta.url)',
  ]) {
    const messages = await lint(source);

    assert.equal(messages[0]?.ruleId, "plaios/no-plugin-imports", source);
  }
});

test("allows local literal loads and literal module resolution from an imported SDK", async () => {
  const messages = await lint(`
    import { createRequire } from "node:module";
    const require = createRequire(import.meta.url);
    require.resolve("cesium/package.json");
    const sdkUrl = import.meta.resolve("@openai/codex-sdk");
    createRequire(sdkUrl).resolve("@openai/codex/bin/codex.js");
    import("./relay.js");
    import("#local/src/relay.js");
  `);

  assert.deepEqual(messages, []);
});

test("rejects escaping paths, URL imports, package traversal and development aliases", async () => {
  for (const value of [
    "../../team/broken/../broken/src/classes.js?raw",
    "../../../app-dynamic/src/index.ts",
    "../node_modules/@example/broken",
    "../test/wrapper.js",
    "./__fixtures__/wrapper.js",
    "./wrapper.test.js",
    "@plaios/relay/../broken",
    "../../team/%62roken/src/index.js",
    "/tmp/other/file.js",
    "file:///tmp/other/file.js",
    "data:text/javascript,export default 1",
    "test-only/subpath",
    "#library/broken",
    "#local/../team/broken/src/classes.js",
    "#vendor/../hidden.js",
  ]) {
    const messages = await lint(`import ${JSON.stringify(value)};`);

    assert.equal(messages[0]?.ruleId, "plaios/no-plugin-imports", value);
  }
});

test("follows directory and source-file symlinks before the .js output exists", async (t) => {
  const directory = mkdtempSync(resolve(cwd, "packages/relay/links-"));

  t.after(() => rmdirSync(directory));

  for (const [name, target] of [["alias", "src"], ["hidden.ts", "src/classes.ts"]]) {
    const link = join(directory, name);

    symlinkSync(resolve(cwd, "packages/team/broken", target), link);

    try {
      const path = name === "alias" ? "alias/unbuilt.js" : "hidden.js";
      const messages = await lint(`import "../${basename(directory)}/${path}";`);
      const mapped = await lint(`import "#local/${basename(directory)}/${path}";`);

      assert.equal(messages[0]?.messageId, "concrete", path);
      assert.equal(mapped[0]?.messageId, "concrete", path);
    } finally {
      unlinkSync(link);
    }
  }
});

test("checks production dependencies, aliases and conditional exports at their JSON locations", async () => {
  for (const declaration of [
    { dependencies: { "@example/broken": "workspace:*" } },
    { optionalDependencies: { alias: "npm:@example/broken@^1.0" } },
    { peerDependencies: { alias: "npm:@example/broken" } },
    { dependencies: { alias: "workspace:@example/broken@*" } },
    { dependencies: { alias: "file:../team/broken" } },
    { dependencies: { alias: "link:../team/broken" } },
    { dependencies: { alias: "file:///tmp/other" } },
    { bundledDependencies: ["@example/broken"] },
    { bundleDependencies: ["@example/broken"] },
    { imports: { "#hidden": { default: "@example/broken/internal" } } },
    { exports: { ".": { import: "../team/broken/src/index.js" } } },
  ]) {
    const text = JSON.stringify(declaration, null, 2);
    const messages = await lint(text, "packages/relay/package.json");

    assert.equal(messages.length, 1, text);
    assert.equal(messages[0].ruleId, "plaios/no-plugin-dependencies");
    assert.match(text.split("\n")[messages[0].line - 1], /broken|other/);
  }
});

test("allows shared dependencies, test-only plugins and local package import maps", async () => {
  const text = JSON.stringify({
    dependencies: {
      "@plaios/remote-client": "workspace:*",
      "@plaios/core": "workspace:*",
      "@plaios/voice-profile": "workspace:*",
    },
    devDependencies: { "@example/broken": "workspace:*" },
    imports: { "#local/*": "./src/*" },
    exports: { ".": { import: "./dist/src/index.js" } },
  });

  assert.deepEqual(await lint(text, "packages/relay/package.json"), []);
});

test("reports invalid runtime dependency declarations instead of aborting the lint run", async () => {
  const messages = await lint('{"dependencies": ["@example/broken"]}', "packages/relay/package.json");

  assert.equal(messages[0].messageId, "invalid");
});

test("rejects runtime code evaluation", async () => {
  for (const source of [
    'eval("code")',
    'const execute = eval; execute("code")',
    'globalThis.eval("code")',
    'const key = "ev" + "al"; globalThis[key]("code")',
    'window.eval("code")',
    'window["eval"]("code")',
    'global.eval("code")',
    'new window.Function("code")',
    'const host = globalThis; host.Function("code")',
    'const { eval: run } = globalThis; run("code")',
    'setTimeout("code", 10)',
    'new Function("code")',
    'const run = Function; run("code")',
    'new globalThis.Function("code")',
    '(() => {}).constructor("code")()',
    'const Run = (() => {}).constructor; Run("code")',
    'import * as vm from "node:vm"',
  ]) {
    const messages = await lint(source);

    assert.ok(messages.length > 0, source);
  }
});

test("inline directives cannot turn off the dependency or contract checks", async () => {
  const messages = await lint(`
    /* eslint-disable plaios/require-contract */
    export default class {}
    // eslint-disable-next-line plaios/no-plugin-imports
    import "@example/broken";
  `, "packages/relay/src/context.ts");

  assert.deepEqual(messages.map(({ messageId }) => messageId), ["missing", "concrete"]);
});

test("discovers top-level workspace plugins independently of their directory names", async () => {
  const workspace = new ESLint({ cwd: resolve(import.meta.dirname, "../..") });
  const [result] = await workspace.lintText("export class DeveloperGuideCapability {}", {
    filePath: "developer-guide/src/index.ts",
  });

  assert.equal(result.messages[0]?.messageId, "missing");
  assert.equal(await workspace.isPathIgnored("developer-guide/agent-os.package.yaml"), false);
  assert.equal(await workspace.isPathIgnored("app-dynamic/src/server.ts"), true);
});

async function lintManifest(body) {
  const path = "packages/relay/agent-os.package.yaml";
  const messages = await lint("schemaVersion: 1\ninterfaces:\n" + body, path);

  for (const message of messages) assert.equal(message.ruleId, "plaios/valid-manifest");

  return messages;
}

test("reports unsupported, duplicate or contradictory dependencies at the YAML item", async () => {
  const messages = await lintManifest(`  - kind: action
    required: [input, database, database, ai]
    optional: [system2, approvals, unknown]
  - kind: input
    className: Relay
    required: database
  - kind: output
    className: Relay
    required: [input]
`);

  assert.deepEqual(messages.map(({ line, messageId }) => [line, messageId]), [
    [4, "pair"],
    [4, "duplicate"],
    [5, "duplicate"],
    [5, "dependency"],
    [5, "dependency"],
    [8, "invalid"],
  ]);
});

test("canvas selects a surface and explicit web pages supply an entry", async () => {
  const valid = await lintManifest(`  - { kind: input, web: { entry: ./web/input, canvas: chat } }
  - { kind: memory, web: { entry: ./web/graph, canvas: scene } }
  - { kind: action }
`);

  assert.deepEqual(valid, []);

  const invalid = await lintManifest(`  - kind: action
    web:
      entry: ./web/action
      canvas: broken.input
  - { kind: action, web: { entry: ./web/action, canvas: false } }
  - { kind: action, web: { entry: ./web/action, canvas: null } }
  - { kind: input, web: { canvas: chat } }
  - { kind: input, web: { entry: " " } }
  - { kind: input, web: [] }
`);

  assert.deepEqual(invalid.map(({ line, messageId }) => [line, messageId]), [
    [6, "canvas"],
    [7, "canvas"],
    [8, "canvas"],
    [9, "web"],
    [10, "web"],
    [11, "web"],
  ]);
});

test("pairs an output or action only with the same implementation and entry in its own manifest", async () => {
  const valid = await lintManifest(`  - { kind: output, className: Relay, required: [input] }
  - { kind: input, className: " Relay ", entry: . }
  - { kind: input, className: Relay, entry: ./other }
  - { kind: output, className: Relay, entry: ./other, required: [input, database] }
  - { kind: output, className: Standalone }
  - { kind: input, export: default, entry: ./named }
  - { kind: output, export: default, entry: ./named, required: [input] }
  - { kind: action, export: default, entry: ./named, required: [input] }
  - { kind: action, className: Relay, required: [input] }
`);

  assert.deepEqual(valid, []);

  const invalid = await lintManifest(`  - { kind: input, className: Adapter, entry: ./local }
  - { kind: action, className: Adapter }
  - { kind: output, className: Adapter, required: [input] }
  - { kind: output, className: Other, entry: ./local, required: [input] }
  - { kind: output, className: Adapter, entry: ./local, optional: [input] }
  - { kind: input, entry: ./missing, export: . }
  - { kind: output, entry: ./missing, required: [input] }
  - { kind: input, export: Named, entry: ./named }
  - { kind: action, export: Other, entry: ./named, required: [input] }
  - { kind: action, className: Adapter, entry: ./local, optional: [input] }
`);

  assert.deepEqual(invalid.map(({ line, messageId }) => [line, messageId]), [
    [5, "pair"],
    [6, "pair"],
    [7, "dependency"],
    [9, "pair"],
    [11, "pair"],
    [12, "dependency"],
  ]);
});

test("runtime names and paths cannot disappear behind empty or non-string fields", async () => {
  const messages = await lintManifest(`  - { kind: input, className: "  " }
  - { kind: output, entry: null }
  - { kind: action, export: 123 }
  - { kind: action, web: { entry: ./web/action, export: false, styles: "" } }
`);

  assert.deepEqual(messages.map(({ line }) => line), [3, 4, 5, 6, 6]);
});

test("rejects host-owned constructor options, including the display owner", async () => {
  const keys = [
    "__proto__", "constructor", "prototype", "database", "env", "providers", "memory",
    "system1", "system2", "economyModel", "capabilityDiscovery", "discovery", "main",
    "approvals", "events", "ownerId", "contextProviders", "signal", "cwd",
    "assets", "assetJobs", "artifacts", "assetNamespace", "dataDirectory",
  ];
  const fields = keys.map((key) => "      - key: " + key).join("\n");
  const messages = await lintManifest("  - kind: output\n    config:\n" + fields);

  assert.equal(messages.length, keys.length);

  for (const [index, message] of messages.entries()) {
    assert.equal(message.line, index + 5);
    assert.equal(message.messageId, "reserved");
    assert.ok(message.message.includes(keys[index]));
  }
});

test("validates the host's distinct config.env and environmentKeys formats", async () => {
  const messages = await lintManifest(`  - kind: action
    required: [env]
    environmentKeys: [PUBLIC_KEY, lower, BAD-KEY, PLAIOS_ADMIN_ORIGIN]
    config:
      - { key: token, env: plaios_admin_token }
      - { key: other, env: BAD-KEY }
      - { key: workingDirectory, env: local_name }
  - kind: memory
    environmentKeys: [UNAVAILABLE]
`);

  assert.deepEqual(messages.map(({ messageId }) => messageId), [
    "environment", "environment", "environment", "environment", "environment", "invalid",
  ]);

  const valid = await lintManifest(`  - kind: system2
    environmentKeys: []
    config: [{ key: model, env: MODEL }, { key: workingDirectory }]
  - kind: action
    required: [env, database, events, discovery]
    optional: [system1, ai, main, memory]
    environmentKeys: [VISIBLE]
`);

  assert.deepEqual(valid, []);
});

function lintContext(properties, body = "") {
  return lint(`
    import type * as Domain from "@plaios/core/domain";
    interface Options { ${properties} }
    export default class implements Domain.ContextProvider {
      constructor(options: Options) { ${body} }
      async contextFor() { return []; }
    }
  `, "packages/relay/src/context.ts");
}

test("a transport validates constructor services once on its input, including a re-exported class", async () => {
  const file = "packages/relay/src/relay.ts";
  const source = readFileSync(resolve(cwd, file), "utf8");
  const implementation = (option) => source.replace("readonly channel", "constructor(options: { " + option + " }) {} readonly channel");

  assert.deepEqual(await lint(implementation("capabilityDiscovery?: Domain.CapabilityCatalog"), file), []);
  const invalid = await lint(implementation("memory: Domain.Memory"), file);
  assert.deepEqual(invalid.map(({ messageId }) => messageId), ["undeclared"]);
});

test("erasing the entire constructor cannot hide injected services", async () => {
  const file = "packages/relay/src/context.ts";
  const source = readFileSync(resolve(cwd, file), "utf8");

  for (const shape of ["any", "unknown", "Record<string, unknown>"]) {
    const erased = source.replace(/constructor\([\s\S]*?\) \{\}/, "constructor(options: " + shape + ") {}");
    const messages = await lint(erased, file);

    assert.ok(messages.some((item) => item.messageId === "untyped"), shape);
  }
});

test("matches constructor requirements to the declared services, including optional memory", async () => {
  const missing = await lintContext("memory?: Domain.Memory");
  const required = await lintContext("events: Domain.EventBus");
  const typo = await lintContext("discovery: Domain.CapabilityCatalog");
  const valid = await lintContext(`
    database: Domain.Database;
    events?: Domain.EventBus;
    capabilityDiscovery?: Domain.CapabilityCatalog;
    ownerId?: string;
    model?: string;
  `);

  assert.equal(missing[0]?.messageId, "undeclared");
  assert.equal(required[0]?.messageId, "required");
  assert.equal(typo[0]?.messageId, "unavailable");
  assert.deepEqual(valid, []);
});

test("accepts scoped services and rejects unscoped provider options", async () => {
  const messages = await lintContext("database: Domain.DatabaseProvider; events?: Domain.EventBusProvider");

  assert.deepEqual(messages.map(({ messageId }) => messageId), ["scoped", "scoped"]);
});

test("rejects graph-only methods on Memory through aliases, assertions and type guards", async () => {
  for (const expression of [
    "source.listNodes()",
    "(source as any).upsertNode({})",
    "const alias = source as unknown as Graph; alias.neighbors('id')",
    "const graph = <Graph><unknown>source; graph.neighbors('id')",
    "const graph = source as any; graph?.['list' + 'Nodes']()",
    "const { upsertNode: write } = source as any",
    "const method = 'neighbors'; (source as any)[method]('id')",
    "if ('link' in source) return typeof source.link === 'function'",
    "sendToHelper(source as unknown as Graph)",
    "const cast = source as Port & { inspectPrivateState(): unknown }",
  ]) {
    const messages = await lint(`
      import type { Memory as Port } from "@plaios/core/domain";
      interface Graph { neighbors(id: string): unknown }
      function read(source: Port) { ${expression} }
    `);

    assert.ok(messages.some((item) => item.messageId === "outsidePort"), expression);
    assert.match(messages[0].message, /Memory/, expression);
  }
});

test("a local service interface cannot give a constructor extra provider methods", async () => {
  for (const signature of [
    "database: { get(): unknown; rawQuery(sql: string): unknown }",
    "events?: Domain.EventBus & { scope(source: string): Domain.EventBus }",
    "memory?: Domain.Memory & { upsertNode(node: unknown): void }",
  ]) {
    const messages = await lintContext(signature);

    assert.ok(messages.some((item) => item.messageId === "outsidePort"), signature);
  }
});

test("named subsets of Memory retain the contract through utility types", async () => {
  for (const shape of ['Pick<Memory, "recall">', 'Partial<Pick<Memory, "recall">>']) {
    const messages = await lint(`
      import type { Memory } from "@plaios/core/domain";
      type Reader = ${shape};
      function read(source: Reader) {
        source.recall?.();
        return (source as any).listNodes();
      }
    `);

    assert.deepEqual(messages.map(({ messageId }) => messageId), ["outsidePort"], shape);
  }
});

test("MemoryIndex is a separate host contract, including after destructuring the options", async () => {
  for (const expression of [
    "const index = options.memory as unknown as Domain.MemoryIndex; index.listNodes({})",
    "const { memory: store } = options as any; store.neighbors('id')",
    "const { memory } = options as any; (memory as Domain.MemoryIndex).listNodes({})",
    "const store = options.memory!; (store as any).reinforce([], 'id')",
    "const { listNodes } = options.memory as unknown as Domain.MemoryIndex",
    "const { memory: { neighbors } } = options as any",
  ]) {
    const messages = await lintContext("memory?: Domain.Memory", expression);
    const failures = messages.filter((item) => item.messageId === "outsidePort");

    assert.ok(failures.length, expression);
    assert.match(failures[0].message, /Memory/, expression);
  }
});

test("scoped views cannot be widened through local service assertions", async () => {
  for (const expression of [
    "const db = options.database as any; db.scope('foreign')",
    "const { database: db } = options; (db as any).rawQuery('query')",
    "const { scope } = options.events as unknown as { scope(id: string): unknown }",
    "const view = options.env as unknown as { getSecrets(): object }; view.getSecrets()",
    "pass(options.capabilityDiscovery as unknown as { getInstance(id: string): unknown })",
    "const privateOptions = options as any; privateOptions.database.admin()",
  ]) {
    const messages = await lintContext(`
      database: Domain.Database;
      events?: Domain.EventBus;
      env?: Domain.Environment;
      capabilityDiscovery?: Domain.CapabilityCatalog;
    `, expression);

    assert.ok(messages.some((item) => item.messageId === "outsidePort"), expression);
  }
});

test("the registered option stays scoped when its annotation is erased", async () => {
  for (const expression of [
    "options.database.scope('other')",
    "const { database: db } = options as any; db.rawQuery('query')",
    "const config = options as any; config.database.admin()",
  ]) {
    const messages = await lintContext("database: any", expression);

    assert.deepEqual(messages.map(({ messageId }) => messageId), ["untyped", "outsidePort"], expression);
  }

  const local = await lintContext("database: Domain.Database", `
    const custom = { database: { scope() {} } };
    custom.database.scope();
  `);

  assert.deepEqual(local, []);
});

test("rejects erased injection contracts even when the private adapter lives in a helper", async () => {
  for (const shape of ["unknown", "any", "Record<string, unknown>", "{}"]) {
    const messages = await lintContext("memory?: " + shape, "asGraph(options.memory)");

    assert.ok(messages.some((item) => item.messageId === "untyped"), shape);
  }
});

test("a component gets its own media collection, revocable jobs and publications", async () => {
  assert.deepEqual(await lintManifest("  - { kind: action, required: [assets, artifacts, assetJobs] }"), []);
  assert.equal((await lintManifest("  - { kind: action, required: [assetJobs] }"))[0]?.messageId, "invalid");

  for (const [service, contract, forbidden] of [
    ["assets", "AssetLibrary", "openAssets"],
    ["artifacts", "ArtifactPublisher", "readFile"],
    ["assetJobs", "AssetJobs", "resetOwner"],
  ]) {
    const messages = await lintContext(service + "?: Domain." + contract, "(options." + service + " as any)." + forbidden + "()");

    assert.ok(messages.some((item) => item.messageId === "outsidePort"), contract);
  }
  const direct = await lint('fetch("/api/artifacts/" + id)');

  assert.ok(direct.some(({ ruleId }) => ruleId === "plaios/host-bridge"));
});

test("provider implementations and genuine subsets keep their own valid methods", async () => {
  const messages = await lint(`
    import type { Memory, MemoryIndex, System2 } from "@plaios/core/domain";
    class Graph implements Memory {
      listNodes() { return []; }
      neighbors() { return this.listNodes(); }
      link() { return this.neighbors(); }
    }
    const memory = new Graph();
    memory.link();
    const graph = { upsertNode() {} };
    (graph as { upsertNode(): void }).upsertNode();
    function read(memory: Memory, model: System2) {
      memory.associate?.({ sourceId: "a", targetId: "b", userId: "me", type: "context" });
      const reader = memory as Pick<Memory, "recall">;
      reader.recall();
      const { get } = memory;
      const partial = model as { processInput: System2["processInput"] };
      return partial.processInput("hello");
    }
    function inspect(index: MemoryIndex) { return index.listNodes({ userId: "me" }); }
  `);

  assert.deepEqual(messages, []);
  assert.deepEqual(await lintContext("database: Pick<Domain.Database, 'get'>"), []);
});

test("an environment composition can iterate its provider array", async () => {
  const messages = await lint(`
    import type { Environment } from "@plaios/core";
    export class Derived implements Environment {
      constructor(options: { providers: Environment[] }) {
        options.providers.map((provider) => provider.getAll());
      }
    }
  `, "packages/team/broken/src/classes.ts");

  // This fixture lacks the env dependency. Array operations are still ordinary methods.
  assert.deepEqual(messages.map(({ messageId }) => messageId), ["undeclared"]);
});

test("a model config field occupies the option that would otherwise receive System2", async () => {
  const messages = await lintContext("model?: Domain.System2");

  assert.equal(messages[0]?.messageId, "unavailable");
});

test("a discovery provider in the same file cannot grant registry access to a consumer", async () => {
  const source = entry.replace(
    "declare readonly manifest:",
    "constructor(options: { capabilityDiscovery?: Registry }) {}\n  declare readonly manifest:",
  );
  const messages = await lint(source, entryFile);

  assert.deepEqual(messages.map(({ messageId }) => messageId), ["catalog"]);
});

test("catalog consumers cannot request a registry, even under aliases or through import types", async () => {
  for (const source of [
    'import type { CapabilityDiscovery as Registry } from "@plaios/core"; type Input = Registry;',
    'import type * as Ports from "@plaios/core/domain"; type Bad = Ports.CapabilityDiscovery;',
    'type Bad = import("@plaios/core/domain").CapabilityDiscovery;',
    'import type { CapabilityDiscovery } from "@plaios/core"; interface Bad extends CapabilityDiscovery {}',
  ]) {
    const messages = await lint(source);

    assert.equal(messages[0]?.messageId, "catalog", source);
  }

  const allowed = await lint(`
    import type { CapabilityCatalog, CapabilityDiscoveryQuery } from "@plaios/core";
    function search(tools: CapabilityCatalog, query: CapabilityDiscoveryQuery) {
      return tools.discover(query);
    }
    const catalog = { register() {} };
    catalog.register();
  `);

  assert.deepEqual(allowed, []);
});

test("rejects register access on injected catalogs, including casts and destructuring", async () => {
  for (const expression of [
    "options.capabilityDiscovery?.register(tool)",
    '(options.capabilityDiscovery as any)["register"](tool)',
    "const tools = options.capabilityDiscovery; tools?.register(tool)",
    "const { register } = options.capabilityDiscovery!",
    "const tools = options.capabilityDiscovery as any; tools.register(tool)",
    "const { capabilityDiscovery: tools } = options as any; tools.register(tool)",
    'options.capabilityDiscovery?.["reg" + "ister"](tool)',
    'function use({ register }: Domain.CapabilityCatalog) { register(tool) }',
  ]) {
    const messages = await lintContext("capabilityDiscovery?: Domain.CapabilityCatalog", expression);

    assert.equal(messages[0]?.messageId, "catalog", expression);
  }
});

test("environment reads use a declared key and never request an admin credential", async () => {
  const messages = await lintContext("env?: Domain.Environment", `
    options.env?.get("LOCAL_NAME");
    options.env?.getRequired("LOCAL_LABEL");
    options.env?.getOrDefault("UNDECLARED", "fallback");
    options.env?.has("PLAIOS_ADMIN_TOKEN");
    process.env.PLAIOS_ADMIN_ORIGIN;
  `);

  assert.deepEqual(messages.map(({ messageId }) => messageId).sort(), ["ambient", "environment", "reserved", "reserved"]);
});

test("resolves literal environment keys, aliases and destructured admin fields", async () => {
  const messages = await lintContext("env?: Domain.Environment", `
    const key = "PLAIOS_ADMIN_X";
    const secrets = process.env;
    const { PLAIOS_ADMIN_ORIGIN: origin } = process.env;
    secrets.PLAIOS_ADMIN_URL;
    process.env[key];
    options.env?.get(key);
    options.env?.get(\`PLAIOS_ADMIN_TOKEN\`);
  `);

  assert.deepEqual(messages.map(({ messageId }) => messageId).sort(), [...Array(3).fill("ambient"), ...Array(5).fill("reserved")]);
});

test("web surfaces call the host through the bridge, including runtime reload and remote control", async () => {
  for (const source of [
    'window.fetch("/api/canvas/dismiss", { method: "POST" })',
    'window.fetch("/api/admin")',
    'window.fetch.bind(window)("/api/runtime/reload")',
    'window.fetch.call(window, "/api/settings/restart")',
    'window.fetch.apply(window, ["/api/admin"])',
    'const send = window.fetch.bind(window); send("/api/canvas")',
    'fetch("/api/runtime/reload", { method: "POST" })',
    'window.fetch("/api/bridge?action=save")',
    'fetch(`/api/components/${other}/action`)',
    'fetch(location.origin + "/api/main")',
    'fetch("http://127.0.0.1:4567/api/components/other/data")',
    'globalThis.fetch(`http://localhost:${port}/api/settings`)',
    'fetch(`https://${host}:${port}/api/runtime/reload`)',
    'fetch(`https://${host}/api/components/${name}`)',
    'fetch("https://remote.example/api/bridge/other")',
    'const url = "/api/runtime"; const request = fetch; request(url)',
    'const { fetch: send } = window; send("/api/components/restart")',
    'window["fe" + "tch"]("/api/runtime")',
    'fetch(new URL("/api/settings/update", location.origin))',
    'fetch(new Request("/api/store/install"))',
    'const xhr = new XMLHttpRequest(); xhr.open("POST", "/api/configuration")',
    'new EventSource("/api/telemetry")',
  ]) {
    const messages = await lint(source, "packages/relay/web/page.tsx");

    assert.equal(messages[0]?.ruleId, "plaios/host-bridge", source);
  }
});

test("the shared editor cannot supply a fallback call to a management endpoint", async () => {
  const workspace = new ESLint({ cwd: resolve(import.meta.dirname, "../..") });
  const filePath = "microfrontend/src/configuration.tsx";
  const [rejected] = await workspace.lintText('fetch("/api/configuration", { method: "PUT" })', { filePath });
  const [accepted] = await workspace.lintText("await onSaveConfig?.(config)", { filePath });

  assert.deepEqual(rejected.messages.map(({ ruleId }) => ruleId), ["plaios/host-bridge"]);
  assert.deepEqual(accepted.messages, []);
});

test("blocks literal lookups for another plugin by workspace identity", async () => {
  for (const source of [
    'const name = "@example/broken"; list.find((c) => c.packageName === name)',
    'if ("broken" === component.packageId) returnFromPage()',
    'if (plugin.id === "broken") openOther()',
    'runtime.plugins.find((item) => item.id === "broken")',
    'plugins.find(({ id }) => id === "broken")',
    'const foreign = "broken.input"; list.filter((item) => item.interfaceId === foreign)',
    'list.find((c) => c.id === "broken.input")',
    'list.find(({ instanceId }) => instanceId === "input:broken")',
    'if (entry.instanceId !== "broken.input:2") openOther()',
    'snapshot.components.get("broken.input")',
    'const key = "broken"; plugins[key]',
  ]) {
    const messages = await lint(source, "packages/relay/web/page.tsx");

    assert.equal(messages[0]?.messageId, "identity", source);
  }
});

test("plugin identifiers are distinct from capability targets, local ids and ordinary text", async () => {
  const messages = await lint(`
    import type { CapabilityCatalog } from "@plaios/core/domain";
    async function read(catalog: CapabilityCatalog) {
      const tool = await catalog.get("broken.input");
      if (tool?.manifest.id !== "broken.input") return;
      const title = "broken";
      const example = "@example/broken";
      const own = components.find((c) => c.packageName === "@plaios/relay");
      const copy = items.find((item) => item.id === "broken");
      const external = list.find((entry) => entry.instanceId === selected);
      return [title, example, own, copy, external, tool];
    }
  `);

  assert.deepEqual(messages, []);
});

test("web surfaces may call ordinary services and their component callbacks", async () => {
  const messages = await lint(`
    fetch("https://api.openai.com/v1/realtime/calls");
    fetch("https://service.test/api/chat");
    fetch("/api/weather");
    fetch("http://localhost:8123/api/states");
    fetch("/api/runtime-history");
    props.onSaveConfig?.({ name: "test" });
    data?.update?.({});
  `, "packages/relay/web/page.tsx");

  assert.deepEqual(messages, []);
});

test("host-owned storage stays behind collection, attachment, environment and publication ports", async () => {
  for (const source of [
    'readFile(join(root, ".agent-os", "uploads", id))',
    'const base = ".agent-os"; resolve(cwd, base, "artifacts", key)',
    'const upload = root + "/.agent-os/" + "plugin-data/" + id',
    'returnValue(`\${base}/.agent-os/runtime/node_modules/a`)',
    'writeFile("plaios.yaml", text)',
    'open(".npmrc")',
    'const file = "folder/../.env.production"; readFile(file)',
    'const link = "/api/uploads/file?id=" + id',
    'const link = `/api/artifacts/\${owner}/\${id}`',
  ]) {
    const messages = await lint(source);

    assert.ok(messages.some((item) => item.ruleId === "plaios/no-host-storage"), source);
  }

  assert.deepEqual(await lint(`
    const path = join(ownDataDirectory, "cache", id);
    const answer = await options.artifacts.publish(input);
    show(answer.url);
    const photos = ".agent-os/data/telegram/photos";
    const docs = "https://public.test/api/uploads";
  `), []);
});

test("a local createRequire alias cannot load ambient credentials or a subprocess launcher", async () => {
  for (const name of ["node:process", "child_process", "node:child_process", "dotenv/config"]) {
    const messages = await lint('import { createRequire } from "node:module"; const get = createRequire(import.meta.url); get("' + name + '");');

    assert.ok(messages.some((item) => item.messageId === "execution"), name);
  }
});

test("only the class registered for env may read the host process environment", async () => {
  const unrelated = entry.replace("class Unrelated {}", "class Unrelated { field = process.env.KEY }");

  assert.deepEqual((await lint(unrelated, entryFile)).map(({ messageId }) => messageId), ["ambient"]);

  const valid = await lintContext("env?: Domain.Environment", 'options.env?.get("LOCAL_NAME")');
  assert.deepEqual(valid, []);

  for (const source of [
    'process.env.NAME',
    'process.env.KEY = "value"',
    'delete process.env.KEY',
    'const { env: values } = process',
    'let values; ({ env: values } = process)',
    'const current = process; current.env',
    'globalThis.process["env"]',
    'const scope = globalThis; scope["pro" + "cess"].env',
    'const { process: current } = globalThis',
    '(process as any)["e" + "nv"]',
    'process.loadEnvFile(".env")',
    'import.meta.env.KEY',
    'import { env as raw } from "node:process"',
    'import * as p from "process"',
    'import "dotenv/config"',
    'require("node:process")',
    'await import("process")',
    'export * from "node:process"',
    'once(process, "message")',
  ]) {
    const messages = await lint(source);

    assert.ok(messages.some(({ messageId }) => messageId === "ambient"), source);
  }
});

test("host environment checks respect shadowing, public process attributes and IPC events", async () => {
  const messages = await lint(`
    import { once as listen } from "node:events";
    export const directory = process.cwd();
    export const message = listen(process, "message");
    function local(process: { env: string }) { return process.env; }
    const model = { process: { env: "value" } };
    export const value = model.process.env;
  `);

  assert.deepEqual(messages, []);
});

test("subprocesses need their own environment, including aliases and callback wrappers", async () => {
  for (const expression of [
    'start("program", [])',
    'start("program", { encoding: "utf8" })',
    'start("program", [], { env: undefined })',
    'start("program", [], { env: null })',
    'start("program", [], { env: {}, ...extra })',
    'const alias = start; alias("program")',
    'const run = wrap(start); run("program", [])',
    'wrap(start)("program")',
    'const options = { timeout: 1 }; start("program", [], options)',
    'const env = undefined; start("program", { env })',
  ]) {
    const messages = await lint(`
      import { execFile as start } from "node:child_process";
      import { promisify as wrap } from "node:util";
      ${expression};
    `);

    assert.equal(messages[0]?.messageId, "inherited", expression);
  }

  for (const name of ["spawn", "spawnSync", "exec", "execFile", "execSync", "execFileSync", "fork"]) {
    const messages = await lint('import { ' + name + ' } from "child_process"; ' + name + '("cmd")');
    assert.equal(messages[0]?.messageId, "inherited", name);
  }
});

test("subprocess imports cannot hide the call through dynamic access or other functions", async () => {
  for (const source of [
    'import cp from "node:child_process"; cp.spawn("program")',
    'import * as cp from "child_process"',
    'const child = require("node:child_process")',
    'const child = await import("node:child_process")',
    'import { spawn } from "node:child_process"; invoke(spawn)',
    'import { exec } from "node:child_process"; export const forward = exec',
    'import { exec } from "node:child_process"; exec.bind(null, "task")',
  ]) {
    const messages = await lint(source);

    assert.equal(messages[0]?.messageId, "indirect", source);
  }
});

test("explicit child environments support shared options, named imports, callbacks and promisify", async () => {
  const messages = await lint(`
    import { execFile, fork, spawn, type ExecFileOptions } from "node:child_process";
    import { promisify } from "node:util";
    const run = promisify(execFile);
    const env = selectEnvironment();
    const options: ExecFileOptions = { ...other, env };
    run("program", [], options);
    execFile("program", { env: {} }, done);
    promisify(execFile)("program", [], { env: {} });
    fork("program", [], { env: {}, execArgv: [] });
    spawn("program", { env });
    function local(spawn) { spawn("program"); }
  `);

  assert.deepEqual(messages, []);
});

test("internal addresses do not become model instructions, constants or endpoint examples", async () => {
  for (const source of [
    'const description = "Open http://100.64.5.8:3100 on the Mac."',
    'const example = "ssh -p 2222 example@100.64.5.8"',
    'const message = "L’endpoint del bridge è 10.1.1.7."',
    'const target = "[fd33:cc99::7]:4788"',
    'const endpoint = "192.168.10.8:3210"',
    'const socket = "ws://192.168.10.8/bridge"',
    'const endpoint = "10.1.1.1"',
    'const address = "https://[fd33:cc99::7]/"',
    'const message = `Paired\nhttp://172.30.0.4:${port}/`',
    'const network = "10.123."; const server = "http://" + "10.123.7.6:8123"',
    'const network = "10.123."; const server = `http://${network}7.6:8123`',
  ]) {
    const messages = await lint(source);

    assert.ok(messages.some((item) => item.ruleId === "plaios/no-private-endpoints"), source);
    assert.ok(!JSON.stringify(messages).includes("100.64.5.8"));
  }

  for (const value of [
    "https://example.org", "http://192.0.2.40:3100", "http://127.0.0.1:3100",
    "ws://[::1]:4788", "https://10.22.1.1.example.org", "https://100.128.0.5",
    "http://172.32.0.1", "192.168.0.0/16", "10.0.0.256", "v10.11.12.13",
    "build-10.0.0.4", "v1.10.0.0.3", "http://10.1.1.7.example.com/",
  ]) {
    assert.deepEqual(await lint("const endpoint = " + JSON.stringify(value)), [], value);
  }
});

test("manifest fields use operator configuration instead of private addresses", async () => {
  const messages = await lintManifest(`  - kind: action
    description: "visit http://100.72.6.1"
    config:
      - key: url
        default: "https://192.168.1.7:8080/"
      - key: host
        default: "172.20.100.8"
      - key: other
        description: "Example http://[fd00::7]:8080/"
`);

  assert.deepEqual(messages.map(({ messageId }) => messageId), Array(4).fill("endpoint"));
  assert.deepEqual(await lintManifest(`  - kind: action
    config:
      - key: endpoint
        default: "http://127.0.0.1:4788/"
        description: "Example https://display.example"
`), []);
});

test("the loader and ESLint reserve the same host packages, independent of installed plugins", async () => {
  for (const id of [
    "plaios", "agent-os-runtime", "@plaios/app-dynamic", "@plaios/not-installed",
    "@plaios/package-manager", "@agent-os/runtime", "@PLAIOS/Secret",
  ]) {
    const source = await lint(`import "${id}/internal";`);
    const alias = await lint(JSON.stringify({
      optionalDependencies: { library: "npm:" + id + "@1" },
    }), "packages/relay/package.json");
    assert.equal(source[0]?.messageId, "concrete", id);
    assert.equal(alias[0]?.messageId, "concrete", id);
  }
});

test("production imports cannot delegate code to unlinted folders or add an unreviewed vendor map", async () => {
  for (const id of [
    "../build-entry.js", "../scripts/start.mjs", "../vendor/example/start.js", "../dist/src/index.js",
    "./vendor/hidden.ts", "#local/scripts/passthrough.js", "#vendor/build/vite.js",
  ]) {
    const messages = await lint(`import "${id}";`);
    assert.equal(messages[0]?.messageId, "unchecked", id);
  }

  for (const declaration of [
    { imports: { "#vendor/*": "./vendor/example/*" } },
    { exports: { "./helper": "./scripts/helper.mjs" } },
  ]) {
    const messages = await lint(JSON.stringify(declaration), "packages/relay/package.json");
    assert.equal(messages[0]?.messageId, "unchecked");
  }
});

test("the reviewed map inventory is scoped to its consumer and the standalone receiver is linted", async () => {
  const workspace = new ESLint({ cwd: resolve(import.meta.dirname, "../..") });
  const filePath = "packages/action-gods-eye-view/src/server-process.ts";
  const [allowed] = await workspace.lintText('import "#vendor/build/vite.js"', { filePath });
  const [blocked] = await workspace.lintText('import "#vendor/build/unreviewed.js"', { filePath });
  const [receiver] = await workspace.lintText('import "@plaios/sqlite"', {
    filePath: "packages/output-video/receiver/receiver.js",
  });

  assert.deepEqual(allowed.messages, []);
  assert.equal(blocked.messages[0]?.messageId, "unchecked");
  assert.equal(receiver.messages[0]?.messageId, "concrete");
});

test("omitting the implementation cannot silence the package contract check", async () => {
  const plugins = readPlugins(cwd);
  const component = plugins.find((plugin) => plugin.name === "@plaios/relay");

  component.interfaces = [{ ...component.interfaces[0], name: "." }];

  const workspace = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [...config, { settings: { plaios: plugins } }],
  });

  const [result] = await workspace.lintFiles(["packages/relay/package.json"]);
  assert.ok(result.messages.some(({ messageId }) => messageId === "unresolved"));
});
