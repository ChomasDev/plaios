import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, stat } from "node:fs/promises";
import { parse } from "yaml";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

import { AgentRuntime } from "../../app-dynamic/dist/src/agent-runtime.js";
import { DynamicRuntime } from "../../app-dynamic/dist/src/runtime.js";
import { makeFixture, reservePort } from "./local-runtime.mjs";

async function setup(t) {
  const fixture = await makeFixture();
  const runtime = new DynamicRuntime(fixture.folder, fixture.runtimeRoot, fixture.configPath, fixture.config);
  t.after(async () => {
    await runtime.close();
    await fixture.clean();
  });

  await runtime.load();
  assert.deepEqual(runtime.snapshot().components.filter((item) => item.runtimeError), []);

  return { runtime, fixture };
}

const screen = "output:output-video";
const approvals = "approvals:approval-center";
const mission = "input:missions";

async function json(url, body, token) {
  return fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3_000),
    redirect: "error",
  });
}

test("Main aggregates real plugins. The time fast path uses no model or tool.", async (t) => {
  const { runtime } = await setup(t);
  const summaries = await runtime.summaries();

  assert.equal(summaries.length, 14);
  assert.ok(summaries.some(({ instanceId }) => instanceId === "action:lists"));
  assert.ok(summaries.every(({ summary }) => summary.title && summary.status !== "attention"));
  assert.ok(summaries.some(({ instanceId }) => instanceId === mission));
  assert.doesNotMatch(JSON.stringify(summaries), /qa-owner|synthetic\.sqlite|__agentOsAction|\btoken\b/i);

  const reply = await runtime.chat("Che ore sono?", "qa-clock");
  assert.match(reply.text, /\d{1,2}:\d{2}/);

  const [clock] = runtime.telemetry.snapshot().runs.recent;
  assert.equal(clock.modelCalls, 0);
  assert.equal(clock.toolCalls, 0);
  assert.equal(clock.modelTier, "local");

  const budget = await runtime.bridgeData("action:agent-budget");
  assert.equal(budget.dashboard.report.totals.turns, 1);
  assert.equal(budget.dashboard.report.totals.modelCalls, 0);
});

async function until(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;

    await delay(20);
  }

  assert.fail("Timed out: " + check);
}

test("The host runs an approved call once by itself, rejects replay and preserves the queue across reload", async (t) => {
  const { runtime } = await setup(t);
  const query = () => runtime.chat("Mostra la lista Spesa", "qa-list");

  assert.equal((await query()).text, "APPROVAL_REQUIRED");

  const pending = (await runtime.bridgeData(approvals)).pending;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].capabilityId, "lists.manage");
  assert.equal((await runtime.summaries()).find((entry) => entry.instanceId === approvals).summary.status, "attention");

  await runtime.reload();
  // The server follows this turn and saves it in the conversation. Nobody has to repeat the request.
  const continued = [];
  runtime.onContinued = async (sessionId, question, work) => continued.push({ sessionId, question, ...await work() });
  await runtime.callAction(approvals, "actions.grant", [pending[0].id]);
  await until(() => continued.length === 1);
  assert.deepEqual(continued, [{
    sessionId: "qa-list",
    question: "Approvato: `manage_lists`",
    text: "Confermato dopo il permesso",
    components: ["action:lists"],
  }]);
  assert.equal((await runtime.bridgeData(approvals)).history[0].status, "used");

  await runtime.restartComponents(["action:lists"]);
  assert.match((await query()).text, /^APPROVAL_REQUIRED/);
  const after = await runtime.bridgeData(approvals);
  assert.equal(after.pending.length, 1);
  assert.notEqual(after.pending[0].id, pending[0].id);

  // A refusal is final: nothing is left to run.
  await runtime.callAction(approvals, "actions.deny", [after.pending[0].id]);
  await delay(50);
  assert.equal(continued.length, 1);

  const budget = await runtime.bridgeData("action:agent-budget");
  assert.equal(budget.dashboard.report.totals.turns, 3);
  assert.equal(budget.dashboard.report.totals.inputTokens, 51);
  assert.equal(budget.dashboard.report.totals.outputTokens, 9);
  assert.equal(budget.dashboard.report.totals.toolCalls, 3);
});

test("Chat displays use the real protected tool, receiver, acknowledgement and persistent revocation", async (t) => {
  const { runtime } = await setup(t);
  const info = await runtime.bridgeData(screen);
  assert.ok(info.running && info.configured);

  const binding = { channel: "web", device: "mac", name: "Desktop", shared: false };
  const pair = await runtime.callAction(screen, "actions.issueCode", [binding]);
  const paired = await json(info.receiverUrl + "/api/pair", { code: pair.code });
  assert.equal(paired.status, 200);
  const { token, displayId } = await paired.json();
  assert.ok(displayId && token);
  assert.equal(JSON.stringify(await runtime.summaries()).includes(token), false);

  const prompt = "Mostra sullo schermo la lista da fare";
  const request = (device) => runtime.chat(prompt, "qa-display", undefined, undefined, { device });
  assert.match((await request("mobile")).text, /^NO_PAIRED_DISPLAY/);

  const frameRequest = json(info.receiverUrl + "/api/frame", undefined, token);
  const answer = request("mac");
  const frame = await (await frameRequest).json();
  assert.equal(frame.kind, "list");
  assert.deepEqual(frame.items, ["Uno", "Due"]);
  assert.equal((await json(info.receiverUrl + "/api/ack", { id: frame.id }, token)).status, 204);
  assert.match((await answer).text, /^Confermato/);

  await runtime.reload();
  assert.equal((await runtime.bridgeData(screen)).displays[0].id, displayId);
  await runtime.callAction(screen, "actions.revoke", [displayId]);
  await runtime.reload();

  const fresh = await runtime.bridgeData(screen);
  assert.equal((await json(fresh.receiverUrl + "/api/frame", undefined, token)).status, 401);
  assert.equal(fresh.displays.length, 0);
});

test("A busy optional port leaves Main running and a subsequent reconcile recovers", async (t) => {
  const { runtime, fixture } = await setup(t);
  const conflict = createServer();
  t.after(() => conflict.listening && conflict.close());

  conflict.listen(fixture.webPort, "127.0.0.1");
  await once(conflict, "listening");
  await runtime.startPortals();

  const status = () => runtime.snapshot().components.find((item) => item.instanceId === mission);
  assert.ok(status().webPortError);
  assert.ok((await runtime.summaries()).length);
  conflict.close();
  await once(conflict, "close");

  await runtime.startPortals();
  assert.equal(status().webPortError, undefined);
  const response = await fetch("http://127.0.0.1:" + fixture.webPort);
  assert.match(await response.text(), /#plugin\/input%3Amissions/);

  await runtime.close();
  await delay(5);
  await assert.rejects(() => fetch("http://127.0.0.1:" + fixture.webPort));
});

test("Main can move and remove a private panel port without interrupting the receiver", async (t) => {
  const { runtime, fixture } = await setup(t);
  await runtime.startPortals();
  const status = () => runtime.snapshot().components.find((item) => item.instanceId === mission);
  const old = fixture.webPort;
  const port = await reservePort();
  const receiver = (await runtime.bridgeData(screen)).receiverUrl;
  const url = (port) => "http://127.0.0.1:" + port + "/";

  for (const invalid of [-1, 0, 3.14, 65536, fixture.config.server.port]) {
    await assert.rejects(() => runtime.setWebPort(mission, invalid));
  }
  await assert.rejects(() => runtime.setWebPort(approvals, old), /altr/);
  const conflict = createServer();
  t.after(() => conflict.listening && conflict.close());
  conflict.listen(port, "127.0.0.1");
  await once(conflict, "listening");
  await assert.rejects(() => runtime.setWebPort(mission, port), /EADDRINUSE/);
  assert.equal(status().webPort, old);
  assert.match(await (await fetch(url(old))).text(), /input%3Amissions/);
  conflict.close();
  await once(conflict, "close");

  await runtime.setWebPort(mission, port);
  assert.equal(status().webPort, port);
  assert.match(await (await fetch(url(port))).text(), /input%3Amissions/);
  await assert.rejects(() => fetch(url(old)));
  assert.equal((await runtime.bridgeData(screen)).receiverUrl, receiver);
  await runtime.setWebPort(mission, null);
  await assert.rejects(() => fetch(url(port)));
  const source = parse(await readFile(fixture.configPath, "utf8"));
  assert.equal(source.components.find((item) => item.instanceId === mission).webPort, undefined);
  assert.equal(status().webPort, undefined);
  assert.equal((await stat(fixture.configPath)).mode & 0o077, 0);
});

test("rejected settings roll back in memory and on disk, concurrent edits keep secrets and configuration", async (t) => {
  const { runtime, fixture } = await setup(t);
  const guardian = "input:github-guardian";
  const descriptor = (id) => runtime.snapshot().components.find((item) => item.instanceId === id);
  const file = () => readFile(fixture.configPath, "utf8");
  const original = await file();
  const owner = descriptor("env:env-node");
  assert.ok(owner);
  assert.equal(owner.config.values, undefined);
  assert.equal(descriptor(guardian).config.token, undefined);
  const starts = t.mock.method(AgentRuntime.prototype, "start");
  await assert.rejects(() => runtime.updatePackage("@plaios/missions", "file:outside"), /registry tag/);
  assert.equal(starts.mock.callCount(), 0);

  await assert.rejects(() => runtime.updateConfig(screen, { port: -1 }), /port/i);
  assert.equal(starts.mock.callCount(), 1, "only the restored runtime may start the background workers");
  assert.equal(await file(), original);
  assert.ok((await runtime.bridgeData(screen)).running);

  const changed = await Promise.all([
    runtime.updateConfig(guardian, { intervalMinutes: 45, token: "" }),
    runtime.setWebPort(mission, null),
    runtime.updateConfig(screen, { host: "127.0.0.1", port: 0, ttlSeconds: 54 }),
  ]);
  assert.equal(changed[0].config.token, undefined);
  const persisted = parse(await file()).components;
  assert.equal(persisted.find((item) => item.instanceId === guardian).config.token, "synthetic");
  assert.equal(descriptor(guardian).config.intervalMinutes, 45);
  assert.equal(descriptor(screen).config.ttlSeconds, 54);
  assert.equal(descriptor(mission).webPort, undefined);
  assert.doesNotMatch(JSON.stringify(runtime.snapshot()), /qa-owner|"token":"synthetic"/);
  assert.match((await runtime.chat("Che ore sono?", "qa-post-config")).text, /\d{1,2}:\d{2}/);
});
