import assert from "node:assert/strict";
import { ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test, { mock } from "node:test";
import { isMainThread, Worker, workerData } from "node:worker_threads";
import { parse } from "yaml";

import { parseDynamicAppConfig, serializeDynamicAppConfig } from "../../app-dynamic/dist/src/config.js";
import { loadPackageManifest } from "../../app-dynamic/dist/src/manifest.js";
import { root, reservePort } from "./local-runtime.mjs";

function packageFolder(name) {
  assert.match(name, /^@plaios\/[a-z0-9-]+$/);
  return name === "@plaios/developer-guide" ? join(root, "developer-guide") : join(root, "packages", name.split("/")[1]);
}

async function example(name) {
  const source = await readFile(join(root, "examples", "plaios." + name + ".yaml"), "utf8");
  const config = parseDynamicAppConfig(source);
  const declared = parse(source).components;
  const entries = new Map();

  for (const [i, component] of config.components.entries()) {
    const { instanceId, version, package: pkg, interface: id } = component;
    assert.equal(instanceId, declared[i].instanceId, id + " must have an explicit instance ID");
    const dir = packageFolder(pkg);
    const metadata = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    const manifest = await loadPackageManifest(dir);
    assert.equal(pkg, metadata.name);
    assert.equal(version, metadata.version, pkg + " package.json");
    assert.equal(version, manifest.version, pkg + " agent-os.package.yaml");

    const entry = manifest.interfaces.find((candidate) => candidate.id === id);
    assert.ok(entry, pkg + " is missing " + id);
    for (const key of Object.keys(component.config ?? {})) {
      const field = entry.config?.find((field) => field.key === key);
      assert.ok(field, instanceId + " has an undeclared setting " + key);
      assert.notEqual(field.type, "secret", instanceId + " must obtain secrets from its environment");
    }
    entries.set(instanceId, { ...component, entry });
  }

  return { config, entries };
}

function checkWiring({ config, entries }) {
  const components = [...entries.values()];
  const enabled = components.filter((item) => item.enabled !== false);
  const ports = new Map();

  function listen(port, id) {
    assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, id + " needs a valid port");
    assert.ok(!ports.has(port), id + " conflicts with " + ports.get(port) + " on port " + port);
    ports.set(port, id);
  }

  function model(kind, id) {
    const selected = entries.get(id);
    assert.equal(selected?.entry.kind, kind, "Invalid " + kind + " reference " + id);
    assert.notEqual(selected.enabled, false, "Disabled model " + id);
  }

  assert.equal(config.server.host, "127.0.0.1");
  listen(config.server.port, "Main");
  const registry = new URL(config.registry);
  if (["127.0.0.1", "localhost"].includes(registry.hostname) && registry.port) {
    listen(Number(registry.port), "registry");
  }
  assert.ok(config.active?.system2);
  for (const [kind, id] of Object.entries(config.active)) model(kind, id);

  for (const item of components) {
    const { instanceId, entry, config: settings } = item;
    if (item.webPort !== undefined) listen(item.webPort, instanceId + " web");

    // Wyoming and SSH ports are destinations. Only local listeners compete with Main.
    if (["output-video.output", "desktop.input"].includes(entry.id)) {
      listen(settings.port ?? entry.config.find(({ key }) => key === "port").default, instanceId);
    }
    if (settings.bundledServer) listen(Number(new URL(settings.baseUrl).port), instanceId);

    for (const field of ["system1Instance", "system2Instance", "economyModelInstance"]) {
      if (settings[field]) model(field === "system1Instance" ? "system1" : "system2", settings[field]);
    }

    for (const dependency of entry.required ?? []) {
      if (dependency === "main") continue; // Directory supplied by the host.
      if (dependency === "input") {
        assert.equal(entry.kind, "output");
        const matches = components.filter((input) =>
          input.entry.kind === "input" && input.package === item.package &&
          input.entry.className === entry.className && input.entry.entry === entry.entry &&
          (!settings.inputInstance || input.instanceId === settings.inputInstance),
        );
        assert.equal(matches.length, 1, instanceId + " must resolve to one paired input");
        assert.equal(matches[0].enabled !== false, item.enabled !== false, instanceId + " pair must be enabled together");
        continue;
      }

      assert.ok(enabled.some((provider) => provider !== item && provider.entry.kind === dependency),
        instanceId + " needs an active " + dependency + " provider");
    }
  }
}

function checkLocalChannels({ config, entries }) {
  for (const id of [
    "input:telegram", "output:telegram", "action:telegram-media", "input:voice-live", "input:voice-echo",
    "output:voice-echo", "input:desktop", "output:desktop", "action:action-home-assistant", "system1:system1-jev",
  ]) {
    assert.equal(entries.get(id)?.enabled, false, id + " must start disabled");
  }

  const local = [...entries.values()].filter(({ entry, enabled }) =>
    enabled !== false && ["input", "output"].includes(entry.kind),
  );
  assert.deepEqual(local.map(({ interface: id }) => id).sort(), [
    "daily-briefing.input", "github-guardian.input", "missions.input", "night-reflection.input",
    "output-video.output", "research-watch.input",
  ]);
  assert.equal(entries.get("output:output-video").config.host, "127.0.0.1");
  assert.equal(entries.get("database:main").config.databasePath, ".agent-os/data/agent-os.sqlite");
  assert.equal(entries.get("env:env-node:2").config.filePath, ".env");
  assert.equal(entries.get("env:env-node:2").config.exampleFilePath, ".env.example");
  assert.equal(config.active.system2, "system2:main");
  assert.equal(entries.get("agent:agent-loop").config.economyModelInstance, "system2:economy");
}

async function exerciseMain({ folder, config }) {
  // The actual providers load, but an unexpected completion, CLI launch or outbound connection fails the test.
  const blocked = mock.fn(() => { throw new Error("The Main example must stay offline"); });
  mock.method(ChildProcess.prototype, "spawn", blocked);
  mock.method(Socket.prototype, "connect", blocked);
  mock.method(globalThis, "fetch", blocked);

  const { DynamicRuntime, versionedModuleUrl } = await import("../../app-dynamic/dist/src/runtime.js");
  const runtimeRoot = join(folder, ".agent-os/runtime");
  const configPath = join(folder, "plaios.yaml");
  await mkdir(join(runtimeRoot, "node_modules/@plaios"), { recursive: true });
  for (const name of new Set(config.components.map((part) => part.package))) {
    await symlink(packageFolder(name), join(runtimeRoot, "node_modules", name), "dir");
  }

  const claude = config.components.find(({ interface: id }) => id === "claude-code.ai");
  const entry = join(packageFolder(claude.package), "dist/src/index.js");
  const { ClaudeCodeProvider } = await import(versionedModuleUrl(entry, claude.version));
  for (const method of ["ask", "functionCall", "processInput", "processWithFunctions"]) {
    mock.method(ClaudeCodeProvider.prototype, method, blocked);
  }

  const [mainPort, missionPort] = await Promise.all([reservePort(), reservePort()]);
  config.server.port = mainPort;
  config.components.find(({ interface: id }) => id === "missions.input").webPort = missionPort;
  config.components.find(({ interface: id }) => id === "output-video.output").config.port = 0;
  await writeFile(configPath, serializeDynamicAppConfig(config));

  const runtime = new DynamicRuntime(folder, runtimeRoot, configPath, config);
  try {
    await runtime.load();
    await runtime.startPortals();
    const snapshot = runtime.snapshot();
    assert.equal(snapshot.components.length, config.components.length);
    assert.deepEqual(snapshot.components.filter((part) => part.runtimeError || part.webPortError)
      .map((part) => [part.instanceId, part.runtimeError ?? part.webPortError]), []);
    const summaries = await runtime.summaries("it");
    assert.equal(summaries.length, 14);
    assert.equal(summaries.find(({ instanceId }) => instanceId === "action:lists")?.summary.title, "Liste personali");
    assert.equal((await runtime.bridgeData("input:missions")).ownerConfigured, true);
    assert.match((await runtime.chat("Che ore sono?", "example-clock")).text, /\d{1,2}:\d{2}/);
    const [turn] = runtime.telemetry.snapshot().runs.recent;
    assert.deepEqual([turn.modelTier, turn.modelCalls, turn.toolCalls], ["local", 0, 0]);
    assert.ok((await stat(join(folder, ".agent-os/data/agent-os.sqlite"))).isFile());
  } finally {
    await runtime.close();
  }
  assert.equal(blocked.mock.callCount(), 0);
}

if (!isMainThread && workerData?.task === "plaios-example") {
  await exerciseMain(workerData);
} else {
  for (const name of ["main", "full"]) {
    test(name + " example resolves pinned interfaces, services, model references, transport pairs and ports", async () => {
      const graph = await example(name);
      checkWiring(graph);
      if (name === "main") checkLocalChannels(graph);
    });
  }

  test("Main loads from the example with an isolated owner and answers local time without a provider", async (t) => {
    const graph = await example("main");
    checkLocalChannels(graph);
    const folder = await mkdtemp(join(tmpdir(), "plaios-main-example-"));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { task: "plaios-example", folder, config: graph.config },
      execArgv: [],
      env: { HOME: folder, TMPDIR: folder, XDG_CONFIG_HOME: folder, AGENT_OS_USER_ID: "qa-example-owner" },
    });

    try {
      const [code] = await once(worker, "exit", { signal: AbortSignal.timeout(10_000) });
      assert.equal(code, 0);
    } finally {
      await worker.terminate();
    }
  });

  test("the Main and setup guides resolve local Markdown links and section anchors", async () => {
    for (const name of ["main.md", "how-to-run.md"]) {
      const file = join(root, "docs", name);
      const contents = await readFile(file, "utf8");
      for (const [, href] of contents.matchAll(/\[[^\]\n]+\]\(([^\s)]+)\)/g)) {
        if (/^(?:[a-z]+:|\/\/)/i.test(href)) continue;
        const [path, anchor] = href.split("#");
        const target = path ? resolve(dirname(file), decodeURIComponent(path)) : file;
        await stat(target);

        if (!anchor) continue;
        const markdown = await readFile(target, "utf8");
        const headings = [...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, title]) =>
          title.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s+/g, "-"),
        );
        assert.ok(headings.includes(decodeURIComponent(anchor)), name + " links to a missing heading " + href);
      }
    }
  });
}
