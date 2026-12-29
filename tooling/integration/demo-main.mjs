import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { cp, mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parse, stringify } from "yaml";

import { LocalModel, makeFixture, root } from "./local-runtime.mjs";

const approvals = "approvals:approval-center";
const missions = "input:missions";
const budget = "action:agent-budget";
const lists = "action:lists";
const crm = "action:personal-crm";
const briefing = "input:daily-briefing";
const notifications = "output:demo";
const predictor = "input:pattern-predictor";
const cron = "input:cronjob";
const owner = "qa-owner";

// Keep the real tool result visible. Unrecognized turns never claim to have changed anything.
class DemoModel extends LocalModel {
  async ask(state, questions, options) {
    const answers = await super.ask(state, questions);
    if (/viaggio/i.test(state.text) && "cap:plaios.subagents" in answers) {
      answers["cap:plaios.subagents"] = { type: "noul", noul: 1 };
    }
    options?.onUsage?.({ model: this.model, calls: 1, inputTokens: 212, outputTokens: 9, estimated: true });

    return answers;
  }

  async processWithFunctions(input, tools, options) {
    const prompt = typeof input === "string" ? input : input.text;
    const team = tools.find(({ name }) => name === "run_subagents");
    if (team && /viaggio/i.test(prompt)) return this.planTrip(team, options);
    if (prompt.includes("Compito DEMO")) return this.pretend(prompt, options);

    const tool = tools.find(({ name }) => name === "manage_lists");
    let text = "DEMO locale · Prova a scrivere “Mostra la lista Spesa” o “Organizza un viaggio a Lisbona”.";

    if (tool) {
      const result = await tool.execute({
        action: "show", listName: "Spesa", items: null,
      }, { callId: crypto.randomUUID() });
      text = result.success
        ? "DEMO · Spesa · Da comprare: " + result.data.open.join(", ") + "."
        : "DEMO · Lettura non riuscita (" + result.error.code + ").";
    }

    options?.onUsage?.({ model: this.model, calls: 1, inputTokens: 1847, outputTokens: 314, estimated: true });

    return { type: "text", text };
  }

  /** Real sub-agents with invented work, long enough to watch them on the home. */
  async planTrip(team, options) {
    await this.think("Divido il viaggio in parti che possono andare avanti insieme.", options);
    await team.execute({
      tasks: [
        { title: "Voli per Lisbona", task: "Compito DEMO: cerca i voli da Venezia a Lisbona." },
        { title: "Hotel in centro", task: "Compito DEMO: trova tre hotel in centro." },
        { title: "Meteo di marzo", task: "Compito DEMO: controlla il meteo medio di marzo." },
      ],
    }, { callId: crypto.randomUUID() });

    return { type: "text", text: "DEMO · Tre subagenti hanno finito. Non ho cercato né prenotato niente." };
  }

  async pretend(prompt, options) {
    await this.think("Leggo il compito e scelgo da dove partire. Poi confronto le fonti e tengo solo quello che serve.", options);

    return { type: "text", text: "DEMO · Finito: " + prompt.slice(-60) };
  }

  async think(text, options) {
    // The fixture serializes this class into a plugin of its own, without this file's imports.
    const { setTimeout: wait } = await import("node:timers/promises");

    for (const word of text.split(" ")) {
      options?.onReasoning?.(word + " ");
      await wait(150, undefined, { signal: options?.signal });
    }
  }
}

// A proactive turn has no open web chat to write to. Keep its deliveries in this process only.
class DemoInbox {
  channel = "demo";
  messages = [];

  async write(content) {
    let text = "";
    for await (const chunk of content) text += chunk;

    this.messages = [text, ...this.messages.slice(0, 9)];
  }

  microfrontendData() {
    return { messages: this.messages };
  }
}

async function installInbox(fixture) {
  const folder = join(fixture.runtimeRoot, "node_modules/@plaios/demo-inbox");
  const name = "@plaios/demo-inbox";
  const version = "1.0.0";
  const id = "demo.output";
  await mkdir(folder);
  await writeFile(join(folder, "package.json"), JSON.stringify({
    name, version, type: "module", exports: { ".": "./index.js", "./web/output": "./panel.js" },
  }));
  await writeFile(join(folder, "agent-os.package.yaml"), stringify({
    schemaVersion: 1, id: "notifiche-demo", name: "Notifiche Demo", version,
    interfaces: [{ id, kind: "output", className: "DemoInbox", channel: "demo" }],
  }));
  await writeFile(join(folder, "index.js"), "export " + DemoInbox.toString());
  await writeFile(join(folder, "panel.js"),
    'export default function Inbox({data}) { return data?.messages.join(" · ") || "Nessuna notifica"; }');
  fixture.config.components.push({ package: name, version, interface: id, instanceId: notifications, config: {} });
}

// Keep the compiled plugin, its UI and validation. Only the scheduler is inert.
// The temporary entrypoint injects the adapter's public scheduler option before start().
async function installOfflineInput(fixture, name, config, seed) {
  const source = join(root, "packages", name);
  const folder = join(fixture.runtimeRoot, "node_modules/@plaios", name);
  const manifest = parse(await readFile(join(source, "agent-os.package.yaml"), "utf8"));
  const pkg = JSON.parse(await readFile(join(source, "package.json"), "utf8"));
  const { id, className } = manifest.interfaces[0];
  const entry = pkg.exports["."].import;
  pkg.exports["."].import = "./demo.js";

  await mkdir(folder);
  await symlink(join(source, "node_modules"), join(folder, "node_modules"), "dir");
  await cp(join(source, "dist"), join(folder, "dist"), { recursive: true });
  await cp(join(source, "web"), join(folder, "web"), { recursive: true });
  await writeFile(join(folder, "agent-os.package.yaml"), stringify(manifest));
  await writeFile(join(folder, "package.json"), JSON.stringify(pkg));
  await writeFile(join(folder, "demo.js"), `
    import cron from "node-cron";
    import { ${className} as Adapter } from "${entry}";
    const scheduler = { validate: cron.validate, schedule: () => ({ destroy() {}, getNextRun: () => new Date(Date.now() + 3_600_000) }) };
    const seed = ${seed.toString()};

    export class ${className} extends Adapter {
      constructor(options) { super({ ...options, scheduler }); }
      async start(listener) {
        await seed(this);
        return super.start(listener);
      }
    }
  `);
  fixture.config.components.push({
    package: pkg.name, version: pkg.version, interface: id, instanceId: "input:" + name, config,
  });
}

const actions = new Map([
  [approvals, ["actions.refresh", "actions.grant", "actions.deny"]],
  [missions, ["queries.refresh", "actions.create", "actions.control"]],
  [budget, ["queries.usage", "actions.save"]],
  [crm, ["actions.refresh", "actions.apply"]],
  [briefing, ["actions.refresh", "actions.generate"]],
  [lists, ["actions.refresh", "actions.edit"]],
  [cron, ["actions.refresh"]],
  [predictor, ["actions.refresh", "actions.dismiss"]],
]);

function allowRequest({ method, url }) {
  const { pathname } = new URL(url, "http://127.0.0.1");

  if (method === "GET") {
    return [
      "/api/health", "/api/runtime", "/api/main", "/api/canvas", "/api/telemetry",
      "/api/conversations", "/api/conversations/item", "/api/conversations/questions", "/api/chat/turn",
      "/api/home", "/api/home/overview", "/api/agents", "/api/agents/item",
    ].includes(pathname) || /^\/api\/components\/[^/]+\/(data|descriptor)$/.test(pathname);
  }

  return method === "POST" && (
    ["/api/chat", "/api/conversations/visit", "/api/canvas/dismiss", "/api/home/settle", "/api/agents/stop"].includes(pathname) ||
    /^\/api\/components\/[^/]+\/action$/.test(pathname)
  );
}

async function prepare(fixture) {
  const component = (id) => fixture.config.components.find(({ instanceId }) => instanceId === id);
  delete component(missions).webPort;
  component(missions).config = {
    outputChannel: "demo",
    allowedCalls: "lists.manage:show,agent-budget.read",
    maxAttempts: 1,
  };
  component(approvals).config.protectedCapabilityIds = "agent-budget.read";
  for (const id of ["input:github-guardian", "input:research-watch"]) {
    Object.assign(component(id).config, { intervalMinutes: 0, outputChannel: "demo" });
  }
  for (const tier of ["standard", "small"]) {
    component("system2:" + tier).config.model = "demo-" + tier;
  }

  await installInbox(fixture);
  await installOfflineInput(fixture, "cronjob", {
    userId: owner, preferredOutputChannel: "demo", defaultTimezone: "Europe/Rome",
  }, async (adapter) => {
    const job = await adapter.addCronjob({
      name: "DEMO · Controllo del venerdì", cronExpression: "0 18 * * 5", prompt: "Mostra la lista Spesa",
    });
    await adapter.suspendCronjob(job.id);
  });
  await installOfflineInput(fixture, "pattern-predictor", {
    userId: owner, outputChannel: "demo", timezone: "UTC",
  }, async (adapter) => {
    await adapter.addPrediction({
      description: "DEMO · Rivedi la lista della spesa",
      actionPrompt: "Mostra la lista Spesa",
      time: new Date().toISOString().slice(11, 16),
    });
  });
  await writeFile(fixture.configPath, stringify(fixture.config));
  const { SQLiteDatabaseProvider } = await import("../../packages/sqlite/dist/src/index.js");
  const { ListsCapability } = await import("../../packages/action-lists/dist/src/index.js");
  const database = new SQLiteDatabaseProvider(component("database:sqlite").config);

  try {
    const tool = new ListsCapability({ database: database.scope("action-lists"), ownerId: owner });
    const edit = async (action, listName, items) => {
      const result = await tool.execute({ action, listName, items }, {
        userId: owner, runId: "demo", callId: crypto.randomUUID(), startedAt: new Date(),
      });
      assert.equal(result.success, true);
    };

    await edit("add", "Spesa", ["Pane", "Limoni", "Caffè", "Latte"]);
    await edit("complete", "Spesa", ["Latte"]);
    await edit("add", "DEMO · Cena in terrazza", ["Contare i posti", "Preparare la playlist"]);
  } finally {
    await database.close();
  }
}

function client(url) {
  const request = (path, body) => fetch(url + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  const json = async (path, body) => {
    const response = await request(path, body);
    assert.ok(response.ok, path + " · HTTP " + response.status);

    return response.json();
  };
  const path = (id) => "/api/components/" + encodeURIComponent(id);

  return {
    json,
    request,
    panel: (id) => json(path(id) + "/data"),
    action: (id, name, ...args) => json(path(id) + "/action", { path: name, args }),
  };
}

async function waitForMission({ action }, id, status) {
  const deadline = performance.now() + 5_000;

  do {
    const rows = await action(missions, "queries.refresh");
    const mission = rows.find((row) => row.id === id);
    if (mission?.status === status) return mission;
    if (["failed", "cancelled", "uncertain", "expired"].includes(mission?.status)) {
      throw new Error("Missione interrotta · " + mission.detail);
    }

    await delay(20);
  } while (performance.now() < deadline);

  throw new Error("La missione demo non ha raggiunto lo stato " + status);
}

async function populate(api) {
  const runtime = await api.json("/api/runtime");
  assert.deepEqual(runtime.components.filter((item) => item.runtimeError).map((item) => item.instanceId), []);

  const response = await api.request("/api/chat", { text: "Mostra la lista Spesa", sessionId: "demo-main" });
  assert.equal(response.status, 200);
  const events = (await response.text()).trim().split("\n").map((row) => JSON.parse(row));
  assert.ok(events.at(-1).done && events.at(-1).components.includes(lists));
  assert.match(events.map(({ delta }) => delta).join(""), /Pane, Limoni, Caffè/);

  const { dashboard } = await api.panel(budget);
  const rates = dashboard.report.models.map(({ model }) => ({ model, inputPerMillion: 3, outputPerMillion: 12 }));
  const usage = await api.action(budget, "actions.save", { rates, monthlyTokens: 50_000, monthlyUsd: 5 }, "month");
  assert.ok(usage.report.totals.estimatedCostUsd > 0);
  assert.equal(usage.report.totals.incompleteTurns, 0);

  const contact = await api.action(crm, "actions.apply", {
    action: "create", name: "Giulia · DEMO", relationshipContext: "Cena in terrazza",
  });
  await api.action(crm, "actions.apply", {
    action: "follow_up", contactId: contact.id, note: "Confermare i posti a tavola",
    dueAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
  });

  const { id } = await api.action(missions, "actions.create", {
    goal: "DEMO · Controlla la spesa e verifica i consumi del mese",
    steps: [
      {
        title: "Verifica che restino tre prodotti da comprare",
        capabilityId: "lists.manage",
        inputJson: JSON.stringify({ action: "show", listName: "Spesa", items: null }),
        path: "open.length",
        equals: 3,
      },
      {
        title: "Verifica che il limite mensile sia di 5 USD",
        capabilityId: "agent-budget.read",
        inputJson: JSON.stringify({ period: "month" }),
        path: "month.costLimitUsd",
        equals: 5,
      },
    ],
  });
  const mission = await waitForMission(api, id, "approval");
  assert.equal(mission.steps[0].observed, 3);
  const { pending } = await api.panel(approvals);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, mission.approvalId);
  assert.equal(pending[0].capabilityId, "agent-budget.read");
  await api.action(briefing, "actions.generate");

  return mission;
}

async function verify(api, mission) {
  const trip = api.request("/api/chat", { text: "Organizza un viaggio a Lisbona", sessionId: "demo-trip" })
    .then((response) => response.text());
  const cards = await api.json("/api/main");
  const summary = (id) => cards.find(({ instanceId }) => instanceId === id).summary;
  assert.equal(summary(missions).status, "attention");
  assert.equal(summary(approvals).status, "attention");
  assert.deepEqual(summary(lists).metrics.map(({ value }) => value), [2, 5, 1]);
  assert.doesNotMatch(JSON.stringify(summary(lists)), /Limoni|Latte|Caffè|terrazza/);
  const personal = await api.panel(lists);
  assert.deepEqual(personal.lists.find(({ listName }) => listName === "Spesa").completed, ["Latte"]);
  const home = await api.json("/api/home");
  const bread = home.find(({ title }) => title === "Pane");
  assert.equal(home.filter(({ kind }) => kind === "todo").length, 7);
  assert.deepEqual(await api.json("/api/home/settle", { instanceId: bread.instanceId, id: bread.id }), { settled: true });
  assert.ok(!(await api.json("/api/home")).some(({ id }) => id === bread.id));
  assert.ok((await api.panel(budget)).dashboard.report.totals.estimatedCostUsd > 0);
  assert.equal((await api.request("/api/store")).status, 403);
  for (const [id, path] of [["input:research-watch", "actions.refresh"], [cron, "actions.resume"]]) {
    const response = await api.request("/api/components/" + encodeURIComponent(id) + "/action", { path, args: [] });
    assert.equal(response.status, 403);
  }
  assert.deepEqual((await api.panel(cron)).jobs.map(({ status }) => status), ["suspended"]);
  const [suggestion] = await api.json("/api/canvas");
  assert.equal(suggestion.instanceId, predictor);
  assert.equal(suggestion.dismissible, true);

  // The smoke test consumes its own grant and verifies the actual delegated read.
  await api.action(approvals, "actions.grant", mission.approvalId);
  const done = await waitForMission(api, mission.id, "verified");
  assert.equal(done.steps[1].observed, 5);
  const { messages } = await api.panel(notifications);
  assert.equal(messages.length, 2);
  assert.match(messages[0], /2\/2/);
  assert.deepEqual((await api.panel(approvals)).pending, []);

  assert.match(await trip, /Tre subagenti hanno finito/);
  const { runs } = await api.json("/api/agents");
  assert.deepEqual(runs.find(({ sessionId }) => sessionId === "demo-trip").agents.map(({ status }) => status), ["done", "done", "done"]);
}

async function run(check) {
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, shutdown);

  // Standalone process only. Neither inherited credentials nor user-specific config belong in the demo.
  for (const key of Object.keys(process.env)) delete process.env[key];

  const fixture = await makeFixture({ model: DemoModel });
  // Last-resort cleanup for an early exit from this demo process.
  const cleanOnExit = () => rmSync(fixture.folder, { recursive: true, force: true });
  process.once("exit", cleanOnExit);
  let app;
  try {
    process.chdir(fixture.folder);
    process.env.HOME = fixture.folder;
    process.env.XDG_CONFIG_HOME = fixture.folder;
    process.env.TMPDIR = fixture.folder;
    const origin = "http://127.0.0.1:" + fixture.config.server.port;
    const localFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      assert.equal(url.origin, origin, "La demo consente soltanto le proprie API locali.");

      return localFetch(input, { ...init, redirect: "error" });
    };

    await prepare(fixture);
    const { startDynamicApp } = await import("../../app-dynamic/dist/src/server.js");
    app = await startDynamicApp({
      currentDirectory: fixture.folder,
      configPath: fixture.configPath,
      install: false,
      handleSignals: false,
      allowRequest,
      allowAction: (id, path) => actions.get(id)?.includes(path) === true,
    });
    assert.equal(app.url, origin);
    const api = client(origin);
    const mission = await populate(api);

    if (check) {
      await verify(api, mission);
    } else {
      console.log("DEMO locale · " + origin + "/#main");
      console.log("Dati e costi sintetici. Apri le approvazioni per autorizzare la lettura del budget.");
      console.log("Premi Ctrl+C per chiudere ed eliminare la demo.");
      if (!stop.signal.aborted) {
        await new Promise((resolve) => stop.signal.addEventListener("abort", resolve, { once: true }));
      }
    }
  } finally {
    try {
      await app?.close();
    } finally {
      process.chdir(root);
      await fixture.clean();
      process.off("exit", cleanOnExit);
    }
  }
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--check")) {
  throw new Error("Uso: node tooling/integration/demo-main.mjs [--check]");
}

await run(args.includes("--check"));
if (args.includes("--check")) console.log("DEMO verificata · missione completata e dati temporanei eliminati.");
