import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { createPlugin } from "../src/create-plugin.js";
import { PLUGIN_KINDS } from "../src/plugin-kinds.js";

const workspace = resolve(import.meta.dirname, "../../..");

// Use the workspace's actual contracts and React types, without installing a fixture.
async function compile(directory: string) {
  const modules = join(directory, "node_modules");
  const dependencies = {
    "@plaios/core": "core",
    "@plaios/microfrontend": "microfrontend",
    "@types/node": "package-manager/node_modules/@types/node",
    "@types/react": "microfrontend/node_modules/@types/react",
    react: "microfrontend/node_modules/react",
  };

  for (const [name, path] of Object.entries(dependencies)) {
    const target = join(modules, name);
    await mkdir(dirname(target), { recursive: true });
    await symlink(join(workspace, path), target, "junction");
  }

  const typescript = dirname(fileURLToPath(import.meta.resolve("typescript/package.json")));
  execFileSync(process.execPath, [join(typescript, "bin/tsc"), "-p", directory], { stdio: "inherit" });

  return import(pathToFileURL(join(directory, "dist/src/index.js")).href);
}

async function lintTemplates(root: string) {
  const tooling = join(workspace, "tooling/eslint-plaios");
  const { default: config } = await import(pathToFileURL(join(workspace, "eslint.config.mjs")).href);
  const { readPlugins } = await import(pathToFileURL(join(tooling, "workspace.mjs")).href);
  const project = join(root, "tsconfig.json");

  await writeFile(project, JSON.stringify({
    extends: join(tooling, "tsconfig.json"),
    include: [join(workspace, "core/src"), "packages/*/src", "packages/*/web"],
  }));

  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: [
      ...config,
      {
        settings: { plaios: readPlugins(root) },
        languageOptions: { parserOptions: { project } },
      },
    ],
  });
  const results = await eslint.lintFiles(["packages/demo"]);

  // Each kind emits a backend and a page. Also lint the index, package metadata and plugin manifest.
  assert.equal(results.length, PLUGIN_KINDS.length * 2 + 3);
  assert.ok(results.some((result) => result.filePath.endsWith("/agent-os.package.yaml")));
  assert.deepEqual(results.flatMap(({ messages }) => messages), []);

  // Prove the checker resolved the fixture's manifest.
  const [broken] = await eslint.lintText("export class DemoApprovalGate {}", {
    filePath: "packages/demo/src/approvals.ts",
  });

  assert.equal(broken!.messages[0]?.ruleId, "plaios/require-contract");
}

test("all generated interfaces compile together and satisfy the workspace lint rules", async (t) => {
  const root = await mkdtemp(join(import.meta.dirname, "providers-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  const plugin = await createPlugin({ workspaceRoot: root, kinds: PLUGIN_KINDS, name: "demo" });
  const { DemoEventBusProvider, DemoContextProvider, DemoApprovalGate } =
    await compile(plugin.packageDirectory);

  await t.test("lint checks the manifest, runtime and web modules", () => lintTemplates(root));

  await t.test("events bind the source, isolate subscribers and invalidate scoped handles", async () => {
    const bus = new DemoEventBusProvider();
    const publisher = bus.scope("input:one");
    const subscriber = bus.scope("action:two");
    const seen: { type: string; source: string; data: unknown }[] = [];

    assert.equal(publisher.scope, undefined);
    subscriber.subscribe("ready", (event: { data: { count: number } }) => {
      event.data.count = 0;
    });
    const unsubscribe = subscriber.subscribe("ready", (event: (typeof seen)[number]) => {
      seen.push(event);
    });

    await publisher.publish({ type: "other" });
    await publisher.publish({ type: "ready", source: "forged", data: { count: 1 } });
    unsubscribe();
    await publisher.publish({ type: "ready" });

    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.type, "ready");
    assert.equal(seen[0]!.source, "input:one");
    assert.deepEqual(seen[0]!.data, { count: 1 });

    await bus.close();
    await assert.rejects(publisher.publish({ type: "ready" }), /closed/);
    assert.throws(() => subscriber.subscribe("ready", () => {}), /closed/);
  });

  await t.test("event feedback is bounded and unrelated publications still work", async () => {
    const bus = new DemoEventBusProvider();
    const seen: string[] = [];

    bus.subscribe("repeat", () => bus.publish({ type: "repeat" }));
    bus.subscribe("*", (event: { type: string }) => {
      seen.push(event.type);
    });

    await assert.rejects(bus.publish({ type: "repeat" }), /delivery failed/);
    await bus.publish({ type: "separate" });
    assert.equal(seen.at(-1), "separate");

    await bus.close();
  });

  await t.test("context keeps only counts for the same non-guest user, channel and session", async () => {
    const provider = new DemoContextProvider();
    const message = {
      userId: "owner",
      sessionId: "chat",
      channel: "web",
      text: "private",
    };
    const trace = { runId: "run", tools: [{ ok: true }, { ok: false }] };

    await provider.recordTurn(message, "private answer", trace);
    await provider.recordTurn({ ...message, guest: { instructions: "guest" } }, "", { tools: [] });
    assert.deepEqual(await provider.contextFor(message), [
      { label: "Previous turn", text: "1 of 2 tool calls succeeded." },
    ]);

    for (const change of [
      { guest: { instructions: "guest" } },
      { userId: "anonymous" },
      { userId: "other" },
      { userId: undefined },
      { sessionId: "other" },
      { channel: "other" },
    ]) {
      assert.deepEqual(await provider.contextFor({ ...message, ...change }), []);
    }

    for (let index = 0; index < 100; index++) {
      await provider.recordTurn({ ...message, sessionId: String(index) }, "", trace);
    }

    assert.deepEqual(await provider.contextFor(message), []);
    assert.equal((await provider.contextFor({ ...message, sessionId: "99" })).length, 1);
    await provider.close();
    assert.deepEqual(await provider.contextFor({ ...message, sessionId: "99" }), []);
  });

  await t.test("approval can never be granted by tool input or caller metadata", async () => {
    const gate = new DemoApprovalGate();
    const request = {
      verifiedRead: true,
      context: { userId: "owner", metadata: { approved: true } },
      input: { approved: true, action: "read", requiresApproval: false },
    };

    for (const execution of [undefined, {}, { requiresApproval: true }, { requiresApproval: "false" }]) {
      const decision = await gate.authorize({ ...request, manifest: { id: "demo.run", execution } });
      assert.equal(decision.status, "denied");
    }

    const manifest = { id: "demo.read", execution: { requiresApproval: false } };
    assert.deepEqual(await gate.authorize({ ...request, manifest }), { status: "allowed" });
  });
});
