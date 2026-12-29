import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";

import { checkIdentity, readJson } from "./archives.mjs";
import { selectPackages } from "./pack.mjs";
import { allowedFile, root } from "./pack-files.mjs";
import { checkedManifest } from "./verify.mjs";

test("only public runtime projects can be selected, including WhatsApp and its three panels", () => {
  const manifests = globSync("{packages/*,core,package-manager,app-dynamic,developer-guide,microfrontend}/package.json", {
    cwd: root,
  });
  const projects = manifests.map((file) => {
    const path = join(root, file);
    const { name, version, private: hidden } = readJson(path);

    return { name, path: dirname(path), version, private: hidden };
  });
  const privatePlugin = {
    name: "@plaios/character-studio",
    path: join(root, ".agent-os", "private-fixture"),
    version: "1.0.0",
  };

  const privateCandidate = projects.map((project) =>
    project.name === "@plaios/whatsapp" ? { ...project, private: true } : project
  );
  assert.ok(!selectPackages(privateCandidate).some(({ name }) => name === "@plaios/whatsapp"));

  const release = selectPackages([...projects, privatePlugin]);
  assert.ok(!release.some(({ name }) => name === privatePlugin.name));
  assert.throws(() => checkIdentity(privatePlugin));
  assert.ok(release.some(({ name }) => name === "@plaios/voice-profile"));
  const app = release.find(({ name }) => name === "@plaios/whatsapp");
  assert.ok(app?.plugin);

  for (const entry of [
    "dist/src/index.js", "dist/src/whatsapp-adapter.js", "dist/src/baileys-transport.js",
    "dist/src/phone.js", "dist/src/transcriber.js", "dist/src/types.js", "dist/web/whatsapp-page.js",
    "dist/web/input/index.js", "dist/web/output/index.js", "dist/web/action/index.js", "web/styles.css",
  ]) {
    assert.ok(app.metadata.files.includes(entry.split("/")[0]));
    assert.ok(allowedFile(app.name, entry), entry);
  }

  for (const file of ["web/session/creds.json", "dist/test/fixtures.js", ".agent-os/whatsapp/session.json"]) {
    assert.ok(!allowedFile(app.name, file));
  }

  for (const item of release.filter(({ plugin }) => plugin)) {
    const raw = readFileSync(join(item.path, "agent-os.package.yaml"), "utf8");
    const manifest = checkedManifest(raw);
    assert.equal(manifest.version, item.version);

    if (item === app) {
      assert.deepEqual(manifest.interfaces.map(({ kind }) => kind), ["input", "output", "action"]);
      assert.deepEqual(manifest.interfaces[2].required, ["input"]);
    }
  }
});

test("the archive validator and source lint agree on asset services and paired transports", () => {
  const role = { id: "fixture.input", className: "Adapter", kind: "input" };
  const action = { ...role, kind: "action", id: "fixture.action", required: ["input"] };
  const check = (...interfaces) => checkedManifest(JSON.stringify({ schemaVersion: 1, interfaces }));

  check(role, action);
  check({ ...role, required: ["assets", "artifacts"], optional: ["assetJobs"] });
  check({ ...role, required: ["assetJobs", "artifacts"] });
  assert.throws(() => check({ ...role, required: ["assetJobs"] }), /requires assets or artifacts/);
  assert.throws(() => check(role, { ...action, className: "Different" }), /same implementation/);
  assert.throws(() => check(role, { ...action, entry: "./other" }), /same implementation/);
  assert.throws(() => check({ ...role, config: [{ key: "assetNamespace" }] }), /reserves/);
  assert.throws(() => check({ ...role, web: { entry: "./web/input", canvas: "private" } }), /web.canvas/);
});
