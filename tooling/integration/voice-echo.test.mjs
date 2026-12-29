import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";

import { CapabilityAccess } from "../../app-dynamic/dist/src/capability-access.js";
import { componentOptions } from "../../app-dynamic/dist/src/component-options.js";
import { ApprovalCenter } from "../../packages/approval-center/dist/src/index.js";
import { InMemoryCapabilityDiscovery } from "../../packages/discovery-memory/dist/src/index.js";
import { VideoOutput } from "../../packages/output-video/dist/src/index.js";
import { SQLiteDatabaseProvider } from "../../packages/sqlite/dist/src/index.js";
import { VoiceEcho } from "../../packages/voice-echo/dist/src/index.js";
import { root } from "./local-runtime.mjs";

const ownerId = "qa-owner";
const echoRoot = join(root, "packages/voice-echo");
const content = { kind: "text", title: "Lista", body: "Pane" };

function localSystem2(offers, results) {
  return {
    model: "synthetic",
    provider: "local",
    settings: {},
    ask() {},
    processInput() {},
    functionCall() {},
    async processWithFunctions(_input, tools) {
      offers.push(tools.map(({ name }) => name));

      async function* answer() {
        if (!tools.length) {
          yield "Solo il proprietario.";
          return;
        }

        const result = await tools[0].execute({ content }, { callId: crypto.randomUUID() });
        results.push(result.success ? result.data.delivered : result.error.code);

        // Even a model claiming success while approval is pending must not speak a false confirmation.
        yield "Ricevuto.";
      }

      return { type: "stream", stream: answer() };
    },
  };
}

function mockLive(t) {
  const original = globalThis.WebSocket;
  const replies = new EventEmitter();
  let socket;

  globalThis.WebSocket = class {
    static OPEN = 1;
    readyState = 1;

    constructor() {
      socket = this;
    }

    send(json) {
      const frame = JSON.parse(json);

      if (frame.type === "session.commentary.append") replies.emit("spoken", frame.content);
    }

    emit(type, payload = {}) {
      this.onmessage({ data: JSON.stringify({ type, ...payload }) });
    }

    close() {
      this.readyState = 3;
    }
  };

  t.after(() => {
    globalThis.WebSocket = original;
    socket?.emit("session.closed");
  });

  return {
    replies,
    start(voice) {
      // Only replace the native embedding model. Exercise the real audio, matching and delegation paths.
      voice.embed = (samples) => samples[0] > 0.3 ? new Float32Array([1, 0]) : new Float32Array([0, 1]);
      voice.store.profile = { print: [1, 0], enrolledAt: new Date().toISOString() };
      voice.receive({ type: "run-pipeline", payload: Buffer.alloc(0), data: {} });
      socket.onopen();
      socket.emit("session.started");
    },
    speak(voice, turn, owner = true) {
      const pcm = Buffer.alloc(3 * 32_000, owner ? 100 : 10);
      voice.receive({ type: "audio-chunk", payload: pcm, data: {} });
      socket.emit("session.input_transcript.delta", {
        start_ms: turn * 3000 + 1500,
        end_ms: turn * 3000 + 2800,
        delta: "Mostrami la lista sulla TV",
      });
      socket.emit("session.delegation.created", {
        delegation: { id: String(turn), room: "wrong", userId: "spoof" },
      });
    },
  };
}

async function pair(output) {
  const display = await output.microfrontendData();
  assert.equal(new URL(display.receiverUrl).hostname, "127.0.0.1");

  function api(path, token, body) {
    return fetch(new URL("/api/" + path, display.receiverUrl), {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(4_000),
    });
  }

  const { code } = await display.actions.issueCode({
    name: "TV",
    channel: "voice-echo",
    room: "sala",
    device: "echo-test",
    shared: true,
  });
  const pairing = await api("pair", undefined, { code });
  assert.equal(pairing.status, 200);
  const { token } = await pairing.json();

  return (path, body) => api(path, token, body);
}

test("Echo requires Main approval and a TV acknowledgement, then excludes a guest on the same microphone", async (t) => {
  const live = mockLive(t);
  const projectRoot = await mkdtemp(join(echoRoot, "dist/voice-smoke-"));
  const provider = new SQLiteDatabaseProvider({ databasePath: ":memory:" });
  const gate = new ApprovalCenter({
    ownerId,
    database: provider.scope("approvals"),
    protectedCapabilityIds: ["video.present"],
  });
  const output = new VideoOutput({ ownerId, database: provider.scope("display"), port: 0 });
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const access = new CapabilityAccess(new InMemoryCapabilityDiscovery(), {
    gate: () => gate,
    ownerId: () => ownerId,
    events: () => undefined,
  });
  let voice;

  t.after(async () => {
    await voice?.stop();
    lifetime.abort();
    await output.close();
    await provider.close();
    await rm(projectRoot, { recursive: true, force: true });
  });

  await output.open();
  await access.register(output, signal);

  const discovery = access.forComponent({
    kind: "input",
    instanceId: "input:voice-echo",
    channel: () => voice?.channel,
    signal,
  });
  const manifest = parse(await readFile(join(echoRoot, "agent-os.package.yaml"), "utf8"));
  const definition = {
    instanceId: "input:voice-echo",
    config: { host: "echo.invalid", room: "sala", device: "echo-test", guestCapabilities: "*", userId: "ignored" },
  };
  const offers = [];
  const results = [];
  const services = {
    projectRoot,
    ownerId,
    providers: [],
    discovery,
    env: { get: (key) => key === "OPENAI_API_KEY" ? "synthetic" : "" },
    system2: localSystem2(offers, results),
  };
  voice = new VoiceEcho(componentOptions(manifest.interfaces[0], definition, services, signal));

  const tv = await pair(output);
  const spoken = [];
  live.replies.on("spoken", (text) => spoken.push(text));
  const nextReply = () => once(live.replies, "spoken", { signal: AbortSignal.timeout(4_000) });
  live.start(voice);
  live.speak(voice, 0);
  await nextReply();

  assert.match(spoken[0], /Main/);
  const main = await gate.microfrontendData();
  assert.equal(main.pending.length, 1);
  assert.equal(main.pending[0].capabilityId, "video.present");
  await main.actions.grant(main.pending[0].id);

  live.speak(voice, 1);
  const frame = await (await tv("frame")).json();
  assert.equal(frame.body, content.body);
  assert.equal(spoken.length, 1);

  const accepted = nextReply();
  assert.equal((await tv("ack", { id: frame.id })).status, 204);
  await accepted;
  assert.equal(spoken[1], "Ricevuto.");

  live.speak(voice, 2, false);
  await nextReply();
  assert.equal(spoken[2], "Solo il proprietario.");
  assert.deepEqual(results, ["APPROVAL_REQUIRED", true]);
  assert.deepEqual(offers, [["show_on_screen"], ["show_on_screen"], []]);
  assert.equal((await gate.microfrontendData()).pending.length, 0);
});
