import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { appendFile, readdir, readFile, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { createInterface } from "node:readline";
import test from "node:test";

import { stringify } from "yaml";
import { makeFixture, root } from "./local-runtime.mjs";

function upgrade(url, headers) {
  return new Promise((resolve, reject) => {
    const client = request(url, {
      agent: false,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Protocol": "vite-ping",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
        ...headers,
      },
    });

    client.setTimeout(3_000, () => client.destroy(new Error("Main did not answer the upgrade")));
    client.once("upgrade", (_response, socket) => {
      socket.destroy();
      resolve(true);
    });
    client.once("response", (response) => {
      response.resume();
      resolve(false);
    });
    client.once("error", (error) => {
      if (error.code === "ECONNRESET") resolve(false);
      else reject(error);
    });
    client.end();
  });
}

test("pnpm can link each workspace command before dist exists and run it after the first build", async () => {
  for (const [project, name, help] of [
    ["app-dynamic", "plaios-app", /Start the dynamic PLAIOS control plane/],
    ["package-manager", "plaios", /PLAIOS package manager/],
  ]) {
    const metadata = JSON.parse(await readFile(join(root, project, "package.json"), "utf8"));
    const command = metadata.bin[name];

    assert.ok(command.startsWith("./bin/"));
    const stdout = execFileSync(process.execPath, [join(root, project, command), "--help"], {
      encoding: "utf8",
      env: { NO_COLOR: "1" },
      timeout: 10_000,
    });

    assert.match(stdout, help);
  }
});

async function startHost(t, fixture, token) {
  const child = spawn(process.execPath, [join(root, "app-dynamic/dist/src/cli.js"), "--no-install"], {
    cwd: fixture.folder,
    env: { HOME: fixture.folder, PLAIOS_ADMIN_TOKEN: token, NO_COLOR: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const stopped = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await stopped;
    await fixture.clean();
  });

  let error = "";
  child.stderr.setEncoding("utf8").on("data", (chunk) => { error += chunk; });
  const reader = createInterface({ input: child.stdout });

  const ready = AbortSignal.timeout(15_000);
  ready.addEventListener("abort", () => reader.close(), { once: true });
  for await (const line of reader) {
    if (line.includes("PLAIOS is running")) return { child, stopped };
  }

  throw new Error("Main failed to start. " + error);
}

test("Main authenticates every surface and drains asynchronous plugin cleanup on SIGTERM", {
  timeout: 30_000,
  skip: process.platform === "win32",
}, async (t) => {
  const fixture = await makeFixture();
  const marker = join(fixture.folder, "closed.txt");
  const privateValue = randomBytes(16).toString("hex");
  const settings = fixture.config.components.find(({ interface: id }) => id === "github-guardian.input").config;
  settings.token = privateValue;
  settings.lookup = { source: "fixture", headers: [{ name: "authorization", value: privateValue }] };
  await writeFile(fixture.configPath, stringify(fixture.config));

  await appendFile(join(fixture.runtimeRoot, "node_modules/@plaios/fixture-model/index.js"), `
    import { appendFile } from "node:fs/promises";
    LocalModel.prototype.close = async function () {
      await new Promise((done) => setTimeout(done, 100));
      await appendFile("closed.txt", this.model + "\\n");
    };
  `);

  const token = randomBytes(32).toString("hex");
  const { child, stopped } = await startHost(t, fixture, token);
  const origin = "http://127.0.0.1:" + fixture.config.server.port;
  const headers = { Authorization: "Bearer " + token };
  const get = (path, values = headers) => fetch(origin + path, { headers: values, signal: AbortSignal.timeout(5_000) });

  for (const path of ["/", "/api/health", "/api/main", "/api/canvas", "/api/runtime", "/api/components/input%3Amissions/data"]) {
    assert.equal((await get(path, {})).status, 401, path);
    const response = await get(path);
    assert.equal(response.status, 200, path);
    // The page is only code, so the browser may keep it and ask whether it changed. Data never stays there.
    assert.equal(response.headers.get("cache-control"), path === "/" ? "no-cache" : "no-store");
    const text = await response.text();
    assert.ok(!text.includes(token) && !text.includes(privateValue));
  }

  const post = (path, body, extra) => fetch(origin + path, {
    method: "POST",
    body,
    headers: { ...headers, Origin: origin, "content-type": "application/json", ...extra },
    signal: AbortSignal.timeout(5_000),
  });
  const sample = JSON.stringify({ design: "synthetic" });
  const uploaded = await post("/api/uploads", sample, { "x-file-name": encodeURIComponent("bozza d'autore.json") });
  assert.equal(uploaded.status, 200);
  const reference = await uploaded.json();
  const download = "/api/uploads/file?id=" + reference.id;
  assert.equal((await get(download, {})).status, 401);
  const file = await get(download);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("cache-control"), "no-store");
  assert.match(file.headers.get("content-disposition"), /^attachment; .*bozza%20d%27autore.json/);
  assert.match(file.headers.get("content-security-policy"), /sandbox/);
  assert.equal(await file.text(), sample);

  // Invalid IDs must never silently change which photo the tool receives.
  for (const attachments of [
    [reference.id, "missing"], [reference.id, reference.id], { id: reference.id }, Array.from({ length: 11 }, (_, i) => String(i)),
  ]) {
    const rejected = await post("/api/chat", JSON.stringify({ text: "blocked", sessionId: "test", attachments }));
    assert.equal(rejected.status, 400);
    await rejected.text();
  }

  const summaries = await (await get("/api/main")).json();
  const english = await (await get("/api/main?locale=en")).json();
  const display = (list) => list.find((entry) => entry.instanceId === "output:output-video").summary;
  assert.equal(display(summaries).title, "Schermi");
  assert.notEqual(display(english).title, "Schermi");
  assert.ok(display(summaries).icon);
  const basic = "Basic " + Buffer.from("plaios:" + token).toString("base64");
  assert.equal((await get("/api/health", { Authorization: basic })).status, 200);
  assert.equal((await get("/api/health", { ...headers, Origin: "https://other.invalid" })).status, 403);
  assert.equal(await upgrade(origin, { Origin: origin, ...headers }), true);
  assert.equal(await upgrade(origin, { Origin: origin }), false);
  assert.equal(await upgrade(origin, { Origin: "https://other.invalid", ...headers }), false);

  assert.equal(child.kill("SIGTERM"), true);
  assert.deepEqual(await stopped, [0, null]);

  const cache = join(fixture.runtimeRoot, "node_modules", ".vite");
  const entries = await readdir(cache);

  assert.ok(!entries.some((name) => name.startsWith("deps_temp_")), "Cold shutdown left a partial Vite build");
  assert.deepEqual((await readFile(marker, "utf8")).trim().split("\n").sort(), ["small", "standard"]);

  for (const port of [fixture.config.server.port, fixture.webPort]) {
    await assert.rejects(fetch("http://127.0.0.1:" + port + "/health", { signal: AbortSignal.timeout(1_000) }));
  }
});
