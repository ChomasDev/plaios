import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { parse, stringify } from "yaml";

import { makeFixture } from "./local-runtime.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

// Installed as an independent plugin. Only constructor services and the public bridge are used.
class Gallery {
  static retired = new Map();

  constructor({ assets, artifacts, title }) {
    this.assets = assets;
    this.artifacts = artifacts;
    this.title = title;
  }

  async contextFor() {
    return [];
  }

  async close() {
    Gallery.retired.set(this.title, this);
  }

  async microfrontendData() {
    const { assets, artifacts, title } = this;

    return {
      records: await assets.list("poster"),
      actions: {
        async create(bytes) {
          const record = await assets.save({ type: "poster", label: "Pixel", data: { title } });
          const image = await assets.attach(record.id, {
            bytes: Uint8Array.from(bytes),
            mimeType: "image/png",
            metadata: { palette: title },
          });

          return { record, image };
        },
        async publish(id) {
          const stored = await assets.readImage(id);
          if (!stored) return null;

          return artifacts.publish({
            bytes: stored.bytes,
            mediaType: stored.image.mimeType,
            name: "pixel.png",
          });
        },
        async probe(recordId, imageId, artifactId) {
          return {
            images: await assets.images(recordId),
            canRead: Boolean(await assets.readImage(imageId)),
            removed: await artifacts.remove(artifactId),
            url: artifacts.url(artifactId),
          };
        },
        async retired(previousTitle, artifactId) {
          const old = Gallery.retired.get(previousTitle);
          if (!old) return null;

          const checks = await Promise.allSettled([
            old.assets.list("poster"),
            Promise.resolve().then(() => old.artifacts.url(artifactId)),
          ]);

          return checks.map((result) => result.reason?.name ?? result.status);
        },
      },
    };
  }
}

async function installGallery(fixture) {
  const name = "@plaios/fixture-gallery";
  const version = "1.0.0";
  const dir = join(fixture.runtimeRoot, "node_modules", name);
  await mkdir(dir);

  await writeFile(join(dir, "package.json"), JSON.stringify({
    name,
    version,
    type: "module",
    exports: { ".": "./index.js", "./web/context": "./panel.js" },
  }));
  await writeFile(join(dir, "agent-os.package.yaml"), stringify({
    schemaVersion: 1,
    id: "fixture-gallery",
    name: "Gallery",
    version,
    interfaces: [{
      id: "gallery.context",
      kind: "context",
      className: Gallery.name,
      required: ["assets", "artifacts"],
    }],
  }));
  await writeFile(join(dir, "index.js"), "export " + Gallery.toString());
  await writeFile(join(dir, "panel.js"), 'export default function Panel() { return "Gallery"; }');

  const keep = new Set(["@plaios/env-node", "@plaios/sqlite", "@plaios/memory-graph"]);
  const components = fixture.config.components.filter((item) => keep.has(item.package));

  for (const title of ["red", "blue"]) {
    components.push({
      package: name,
      version,
      interface: "gallery.context",
      instanceId: "context:" + title,
      assetNamespace: "gallery-" + title,
      config: { title },
    });
  }

  await writeFile(fixture.configPath, stringify({ ...fixture.config, components }));
}

function client(url, token) {
  const request = (path, body, authenticated = true) => fetch(url + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authenticated ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });

  async function json(path, body) {
    const response = await request(path, body);
    assert.equal(response.status, 200, path);

    return response.json();
  }

  const endpoint = (id) => "/api/components/" + encodeURIComponent("context:" + id);

  return {
    json,
    async ready() {
      // Fetch one optimized dependency so a fast restart cannot interrupt a cold Vite build.
      const shell = await request("/src/main.tsx");
      assert.equal(shell.status, 200);
      const dependency = (await shell.text()).match(/"(\/[^"\s]*\.vite\/deps\/[^"\s]+)"/)?.[1];
      if (!dependency) return;

      const module = await request(dependency);
      assert.equal(module.status, 200);
      await module.arrayBuffer();
    },
    records: async (id) => (await json(endpoint(id) + "/data")).records,
    action: (id, name, ...args) => json(endpoint(id) + "/action", { path: "actions." + name, args }),
    async download(path, status = 200, authenticated = true) {
      assert.match(path, /^\/api\/artifacts\/[a-f0-9]{64}\/[a-f0-9-]{36}$/);
      const response = await request(path, undefined, authenticated);
      assert.equal(response.status, status);
      const data = Buffer.from(await response.arrayBuffer());

      if (status !== 200) return assert.notDeepEqual(data, png);

      assert.equal(response.headers.get("content-type"), "image/png");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.deepEqual(data, png);
    },
  };
}

// A fresh host per launch, with its own synthetic credentials and no inherited environment.
async function withHost(folder, check) {
  const token = randomBytes(32).toString("hex");
  const worker = new Worker(new URL(import.meta.url), {
    workerData: folder,
    env: { HOME: folder, PLAIOS_ADMIN_TOKEN: token, NO_COLOR: "1" },
  });

  try {
    const [url] = await once(worker, "message", { signal: AbortSignal.timeout(10_000) });

    try {
      const app = client(url, token);
      await app.ready();

      return await check(app);
    } finally {
      const stopped = once(worker, "exit", { signal: AbortSignal.timeout(10_000) });
      worker.postMessage("stop");
      assert.deepEqual(await stopped, [0]);
    }
  } finally {
    await worker.terminate();
  }
}

async function isolateAndDisable({ records, action, json, download }) {
  const red = await action("red", "create", [...png]);
  const blue = await action("blue", "create", [...png]);
  assert.notEqual(red.record.id, blue.record.id);
  assert.deepEqual(await records("red"), [red.record]);
  assert.deepEqual(await records("blue"), [blue.record]);
  assert.deepEqual(red.image.metadata, { palette: "red" });

  const published = await action("red", "publish", red.image.id);
  const control = await action("blue", "publish", blue.image.id);
  await download(published.url, 401, false);
  await download(published.url);

  const other = await action("blue", "probe", red.record.id, red.image.id, published.id);
  assert.deepEqual(other.images, []);
  assert.equal(other.canRead, false);
  assert.equal(other.removed, false);
  assert.notEqual(other.url, published.url);
  await download(other.url, 404);
  await download(published.url);

  const toggle = (enabled) => json("/api/settings/component", { instanceId: "context:red", enabled });
  await toggle(false);
  await download(published.url, 404);
  await download(control.url);
  assert.deepEqual(await action("blue", "retired", "red", published.id), ["AbortError", "AbortError"]);

  await toggle(true);
  await download(published.url);
  assert.deepEqual(await records("red"), [red.record]);

  return { red, blue, published, control };
}

async function scenario(t) {
  const fixture = await makeFixture();
  t.after(async () => {
    await fixture.clean();
    await assert.rejects(stat(fixture.folder), { code: "ENOENT" });
  });

  await installGallery(fixture);
  const { red, blue, published, control } = await withHost(fixture.folder, isolateAndDisable);

  const config = parse(await readFile(fixture.configPath, "utf8"));
  const component = config.components.find((entry) => entry.instanceId === "context:red");
  assert.equal(component.assetNamespace, "gallery-red");
  component.instanceId = "context:replacement";
  await writeFile(fixture.configPath, stringify(config));

  const replacement = await withHost(fixture.folder, async ({ records, action, download }) => {
    assert.deepEqual(await records("replacement"), [red.record]);
    assert.deepEqual(await records("blue"), [blue.record]);
    await download(published.url, 404);
    await download(control.url);
    const copy = await action("replacement", "publish", red.image.id);
    await download(copy.url);

    return copy;
  });

  component.assetNamespace = "gallery-green";
  await writeFile(fixture.configPath, stringify(config));
  await withHost(fixture.folder, async ({ records, action, download }) => {
    assert.deepEqual(await records("replacement"), []);
    assert.equal(await action("replacement", "publish", red.image.id), null);
    await download(replacement.url, 404);
    await download(control.url);
    const fresh = await action("replacement", "create", [...png]);
    assert.notEqual(fresh.record.id, red.record.id);
    assert.deepEqual(await records("blue"), [blue.record]);
  });
}

if (isMainThread) {
  test("Main binds collections to grants and revokes instance downloads across restarts", {
    timeout: 45_000,
  }, scenario);
} else {
  const { startDynamicApp } = await import("../../app-dynamic/dist/src/server.js");
  const host = await startDynamicApp({ currentDirectory: workerData, install: false, handleSignals: false });
  parentPort.postMessage(host.url);
  await once(parentPort, "message");
  parentPort.ref();
  await host.close();
  parentPort.close();
}
