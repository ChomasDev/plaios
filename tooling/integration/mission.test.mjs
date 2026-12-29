import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { DynamicRuntime } from "../../app-dynamic/dist/src/runtime.js";
import { makeFixture } from "./local-runtime.mjs";

const missions = "input:missions";
const approvals = "approvals:approval-center";
const events = "events:events-local";
const graph = "memory:memory-graph";
const label = "Progetto sintetico per Mission Control";

const write = {
  title: "Registra il progetto",
  capabilityId: "memory.graph.write",
  inputJson: JSON.stringify({
    nodes: [{ ref: "project", type: "project", label, attributes: [], weight: null, factDate: null }],
    edges: [],
  }),
  path: "nodes.length",
  equals: 1,
};
const check = {
  title: "Verifica le liste personali",
  capabilityId: "lists.manage",
  inputJson: JSON.stringify({ action: "list", listName: null, items: null }),
  path: "lists.length",
  equals: 0,
};

async function setup(t) {
  const fixture = await makeFixture();
  const services = new Set([
    "env-node.map", "sqlite.database", "events-local.events", "approval-center.approvals",
    "memory-graph.memory", "discovery-memory.discovery", "missions.input", "lists.action",
    "agent-loop.agent", "jev-orchestrator.orchestrator", "fixture.model",
  ]);
  const components = fixture.config.components.filter(({ interface: id }) => services.has(id));
  // Keep the writes local to the fixture and require separate grants even for a list read.
  components.find((item) => item.instanceId === approvals).config.protectedCapabilityIds = "memory.graph.write,lists.manage";
  components.find((item) => item.instanceId === missions).config = {
    outputChannel: "web",
    allowedCalls: "memory.graph.write,lists.manage:list",
    maxAttempts: 1,
  };

  const runtime = new DynamicRuntime(fixture.folder, fixture.runtimeRoot, fixture.configPath, {
    ...fixture.config, components,
  });
  t.after(async () => {
    try {
      await runtime.close();
    } finally {
      await fixture.clean();
    }
  });

  await runtime.load();
  assert.deepEqual(runtime.snapshot().components.filter((item) => item.runtimeError), []);
  const panel = await runtime.bridgeData(missions);
  assert.ok(panel.listening && panel.ownerConfigured && panel.eventsEnabled);
  assert.deepEqual(panel.operations.map((entry) => entry.capabilityId), [write.capabilityId, check.capabilityId]);
  return runtime;
}

// Poll the same read-only projection used by the dashboard. No clock or worker internals.
async function waitFor(runtime, id, status, predicate = () => true) {
  const deadline = performance.now() + 3_000;
  let latest;
  do {
    const rows = await runtime.callAction(missions, "queries.refresh", []);
    latest = rows.find((row) => row.id === id);
    if (latest?.status === status && predicate(latest)) return latest;

    await delay(5);
  } while (performance.now() < deadline);

  assert.fail(`Expected ${status} for ${id}, got ${JSON.stringify(latest)}`);
}

async function ticket(runtime, mission, capabilityId) {
  const { pending } = await runtime.bridgeData(approvals);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].capabilityId, capabilityId);
  assert.equal(pending[0].id, mission.approvalId);
  return pending[0].id;
}

async function completedCalls(runtime) {
  const { recent } = await runtime.bridgeData(events);
  return recent.filter(({ type }) => type === "capability.completed").length;
}

test("Main grants each mission step once, preserving a verified SQLite checkpoint through reload", async (t) => {
  const runtime = await setup(t);
  const projects = async () => (await runtime.bridgeData(graph)).nodes.filter((node) => node.label === label);
  const { id } = await runtime.callAction(missions, "actions.create", [{
    goal: "Registra un progetto e verifica le liste", steps: [write, check],
  }]);

  const pendingWrite = await waitFor(runtime, id, "approval");
  const first = await ticket(runtime, pendingWrite, write.capabilityId);
  assert.deepEqual(pendingWrite.steps.map((step) => step.attempts), [0, 0]);
  assert.deepEqual(await projects(), []);
  assert.equal(await completedCalls(runtime), 0);
  const main = (await runtime.summaries()).find((entry) => entry.instanceId === missions).summary;
  assert.equal(main.status, "attention");
  assert.equal(main.items[0].id, id);
  assert.ok(!JSON.stringify(main).includes(label));

  await runtime.callAction(approvals, "actions.grant", [first]);
  const partial = await waitFor(runtime, id, "approval", (item) => item.approvalId !== first);
  const second = await ticket(runtime, partial, check.capabilityId);
  assert.deepEqual(partial.steps.map((step) => step.attempts), [1, 0]);
  assert.ok(partial.steps[0].verifiedAt);
  assert.equal(partial.steps[0].observed, 1);
  assert.equal(partial.steps[1].verifiedAt, undefined);
  const saved = await projects();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].userId, "qa-owner");
  assert.equal(await completedCalls(runtime), 1);

  await runtime.reload();
  const restored = await waitFor(runtime, id, "approval");
  assert.equal(await ticket(runtime, restored, check.capabilityId), second);
  assert.deepEqual(restored.steps, partial.steps);
  assert.equal(await completedCalls(runtime), 0);

  await runtime.callAction(approvals, "actions.grant", [second]);
  const final = await waitFor(runtime, id, "verified");
  assert.deepEqual(final.steps[0], partial.steps[0]);
  assert.deepEqual(final.steps.map((step) => [step.attempts, step.observed]), [[1, 1], [1, 0]]);
  assert.ok(final.steps.every((step) => step.verifiedAt));
  assert.equal(final.approvalId, undefined);
  assert.equal(await completedCalls(runtime), 1);

  await runtime.reload();
  assert.deepEqual((await waitFor(runtime, id, "verified")).steps, final.steps);
  assert.deepEqual((await projects()).map((node) => node.id), [saved[0].id]);
  assert.equal(await completedCalls(runtime), 0);
  const { pending, history } = await runtime.bridgeData(approvals);
  assert.deepEqual(pending, []);
  assert.deepEqual(history.map((item) => item.id).sort(), [first, second].sort());
  assert.ok(history.every((item) => item.status === "used"));
  const summary = (await runtime.summaries()).find((entry) => entry.instanceId === missions).summary;
  assert.equal(summary.status, "ok");
  assert.equal(summary.items[0].status, "verified");
});

test("a verified mission wakes its dependent through an event, with a fresh gate and durable cancellation", async (t) => {
  const runtime = await setup(t);
  const create = (goal, options = {}) => runtime.callAction(missions, "actions.create", [{ goal, steps: [check], ...options }]);
  const parent = await create("Controlla le liste");
  const first = await ticket(runtime, await waitFor(runtime, parent.id, "approval"), check.capabilityId);
  const after = {
    dependsOn: [parent.id],
    waitFor: { type: "mission.verified", source: missions, correlationId: parent.id },
  };
  const child = await create("Ripeti il controllo dopo la verifica", after);
  const cancelled = await create("Controllo da annullare", after);
  assert.equal((await waitFor(runtime, child.id, "waiting")).eventReceivedAt, undefined);
  await waitFor(runtime, cancelled.id, "waiting");
  await runtime.callAction(missions, "actions.control", ["cancel", cancelled.id]);
  await runtime.reload();

  await waitFor(runtime, parent.id, "approval");
  await runtime.callAction(approvals, "actions.grant", [first]);
  await waitFor(runtime, parent.id, "verified");
  const waiting = await waitFor(runtime, child.id, "approval");
  assert.ok(waiting.eventReceivedAt);
  const next = await ticket(runtime, waiting, check.capabilityId);
  assert.notEqual(next, first);
  await runtime.callAction(approvals, "actions.deny", [next]);
  assert.equal((await waitFor(runtime, child.id, "failed")).steps[0].attempts, 0);
  const stopped = await waitFor(runtime, cancelled.id, "cancelled");
  assert.equal(stopped.eventReceivedAt, undefined);
  assert.equal(stopped.steps[0].attempts, 0);
  assert.equal(await completedCalls(runtime), 1);
  assert.deepEqual((await runtime.bridgeData(approvals)).pending, []);
});
