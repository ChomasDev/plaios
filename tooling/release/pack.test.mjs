import assert from "node:assert/strict";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { allowedFile, copyPackage, releasePath } from "./pack-files.mjs";
import { pluginChecks } from "./plugin-checks.mjs";
import { checkDependencies, checkExports, verifyRelease } from "./verify.mjs";

function temporaryDirectory(t) {
  const parent = releasePath(".agent-os/main-checks");

  mkdirSync(parent, { recursive: true });

  const scratch = mkdtempSync(join(parent, "pack-test-"));

  t.after(() => rmSync(scratch, { recursive: true, force: true }));

  return scratch;
}

test("staging must be below an ignored directory in this checkout", () => {
  for (const path of [".agent-os/main-checks/example", "artifacts/release"]) {
    assert.ok(releasePath(path).endsWith(path));
  }

  for (const path of [undefined, ".", ".agent-os", "packages", "artifacts/../packages", "/"]) {
    assert.throws(() => releasePath(path));
  }
});

test("the scratch copy rejects key material and never follows a symlink", (t) => {
  const path = temporaryDirectory(t);
  const project = { name: "@plaios/example", path, metadata: { files: ["dist"] } };
  const output = join(path, "copy");
  const source = join(path, "dist/index.js");

  mkdirSync(join(path, "dist"));
  writeFileSync(source, 'export const marker = /-----BEGIN [\\w ]*PRIVATE KEY-----/;');
  symlinkSync(join(path, "dist"), join(path, "linked"), "dir");
  symlinkSync(source, join(path, "dist/link.js"));

  assert.throws(() => releasePath(join(path, "linked", "target")), /symbolic links/);

  copyPackage(project, output);
  assert.equal(existsSync(join(output, "dist/link.js")), false);
  assert.equal(existsSync(join(output, "dist/index.js")), true);

  writeFileSync(source, "-----BEGIN EXAMPLE PRIVATE KEY-----\nsynthetic\n");
  assert.throws(() => copyPackage(project, join(path, "bad")), /private key marker/);
});

test("only runtime assets, source and public guide files can enter the pack copy", () => {
  for (const file of [
    "src/index.ts",
    "dist/src/cli.js",
    "web/input/index.tsx",
    "web/styles.css",
    "guide/getting-started.md",
    "agent-os.package.yaml",
  ]) {
    assert.ok(allowedFile("@plaios/example", file), file);
  }

  for (const file of [
    ".env",
    "web/.env.production",
    "web/.env.example",
    "web/private.jpg",
    "web/private.png",
    "web/photo.webp",
    "web/receiver/icon-192.png",
    "web/data.sqlite-wal",
    "web/data.db",
    "web/tokens.json",
    "web/session.log",
    "web/uploads/report.md",
    "web/node_modules/unrelated/index.js",
    "dist/test/integration.js",
    "dist/src/debug.spec.d.ts",
    "dist/src/example.test.js.map",
    "dist/landing/index.js",
    "src/__fixtures__/message.ts",
    "src/../../private.ts",
    "vendor/gods-eye-view/scripts/fixtures/voice/example.wav",
    "vendor/gods-eye-view/src/data/fixtures/private.csv",
    "vendor/gods-eye-view/src/tooling/fixtureRoot.mjs",
  ]) {
    assert.equal(allowedFile("@plaios/action-gods-eye-view", file), false, file);
  }
});

test("binary exceptions are tied to the named product and exact runtime location", () => {
  const receiver = "receiver/icon-192.png";
  const map = "vendor/gods-eye-view/public/events/bhote-koshi-2026/pre.webp";

  assert.ok(allowedFile("@plaios/output-video", receiver));
  assert.ok(allowedFile("@plaios/action-gods-eye-view", map));
  assert.equal(allowedFile("@plaios/other", receiver), false);
  assert.equal(allowedFile("@plaios/other", map), false);
  assert.equal(allowedFile("@plaios/output-video", "receiver/profile.png"), false);
});

test("Voce ships only its named orb assets and font license in the host package", () => {
  const host = "@plaios/app-dynamic";
  const directory = "web/src/features/voice/orb/";

  for (const asset of ["manrope.woff2", "outfit.woff2", "orb.webp", "OFL.txt"]) {
    assert.ok(allowedFile(host, directory + asset), asset);
    assert.equal(allowedFile("@plaios/other", directory + asset), false, asset);
    assert.equal(allowedFile(host, "web/public/" + asset), false, asset);
  }

  for (const file of ["other.woff2", "photo.webp", "notes.txt", "nested/orb.webp"]) {
    assert.equal(allowedFile(host, directory + file), false, file);
  }
});

test("packed dependency declarations must resolve inside the release", () => {
  const versions = new Map([["@plaios/core", "1.2.3"]]);

  checkDependencies({ dependencies: { "@plaios/core": "1.2.3", react: "^19" } }, versions);

  for (const spec of ["workspace:*", "link:../core", "file:../core", "1.2.2"]) {
    assert.throws(() => checkDependencies({ dependencies: { "@plaios/core": spec } }, versions));
  }

  assert.throws(() => checkDependencies({ optionalDependencies: { "@plaios/missing": "1.0.0" } }, versions));
  assert.throws(() => checkDependencies({ devDependencies: { "@plaios/core": "workspace:*" } }, versions));
});

test("the archive cannot select another plugin through a dependency or a package map", (t) => {
  const root = temporaryDirectory(t);
  const files = new Set(["dist/index.js"]);
  const pkg = { name: "@plaios/adapter", exports: { ".": "./dist/index.js" } };
  const check = (entries) => pluginChecks({ root, pkg: { ...pkg, ...entries }, files });

  check({
    dependencies: { "@plaios/core": "1.0.0" },
    devDependencies: { "@plaios/sqlite": "1.0.0" },
    imports: { "#local": "./dist/index.js" },
  });

  for (const entries of [
    { dependencies: { "@plaios/sqlite": "1.0.0" } },
    { optionalDependencies: { "@plaios/other": "1.0.0" } },
    { peerDependencies: { "@plaios/app-dynamic": "1.0.0" } },
    { bundleDependencies: ["@plaios/other"] },
    { imports: { "#other": { browser: "@plaios/other" } } },
  ]) {
    assert.throws(() => check(entries), /plaios\/no-plugin-dependencies/);
  }
});

test("release lint checks every shipped script against the extracted file inventory", (t) => {
  const root = temporaryDirectory(t);
  const pkg = { name: "@plaios/adapter" };
  const files = new Set(["dist/index.mjs", "dist/lib.js", "dist/part.cjs", "receiver/receiver.js"]);
  const check = pluginChecks({ root, pkg, files });

  check("dist/index.mjs", 'import "./lib.js"; import "@plaios/core/domain";');
  check("dist/part.cjs", 'const api = require("./lib.js");');
  check("receiver/receiver.js", 'fetch("/screens/next");');
  assert.throws(() => check("dist/part.cjs", 'require("@plaios/other");'), /no-plugin-imports/);
  assert.throws(() => check("dist/index.mjs", 'import "./unlisted.js";'), /no-plugin-imports/);
  assert.throws(() => check("dist/lib.js", 'import(pluginName);'), /no-plugin-imports/);
  assert.throws(() => check("dist/lib.js", 'const env = process.env;'), /explicit-environment/);
  assert.throws(() => check("dist/lib.js", 'const path = ".agent-os/uploads";'), /no-host-storage/);
  assert.throws(() => check("receiver/receiver.js", 'fetch("/api/runtime");'), /host-bridge/);
  assert.throws(() => check("dist/lib.js", 'const address = "https://192.168.3.2";'), /no-private-endpoints/);
  assert.throws(() => check("dist/lib.js", '/* eslint-disable */\nimport("@plaios/other");'), /no-plugin-imports/);
});

test("after a re-export only the declared environment class can access process variables", (t) => {
  const root = temporaryDirectory(t);
  const pkg = {
    name: "@plaios/config-example",
    version: "1.0.0",
    exports: { ".": "./dist/index.js", "./web/env": "./dist/page.js" },
  };
  const manifest = {
    schemaVersion: 1,
    name: "Example",
    id: "example",
    version: pkg.version,
    interfaces: [{ id: "example.env", kind: "env", className: "Provider" }],
  };
  const files = new Set(["agent-os.package.yaml", "dist/index.js", "dist/env.js", "dist/page.js"]);
  const item = { root, pkg, files, plugin: true, report: {} };
  const verify = () => verifyRelease(new Map([[pkg.name, item]]), new Map([[pkg.name, pkg.version]]));
  const provider = 'export class Env { read() { return process.env.LOCAL; } }';

  mkdirSync(join(root, "dist"));
  writeFileSync(join(root, "agent-os.package.yaml"), JSON.stringify(manifest));
  writeFileSync(join(root, "dist/index.js"), 'export { Env as Provider } from "./env.js";');
  writeFileSync(join(root, "dist/page.js"), "export default function Page() {}");
  writeFileSync(join(root, "dist/env.js"), provider);
  verify();

  writeFileSync(join(root, "dist/env.js"), provider + " class Helper { read() { return process.env.LOCAL; } }");
  assert.throws(verify, /explicit-environment/);

  writeFileSync(join(root, "dist/env.js"), provider);
  writeFileSync(join(root, "dist/page.js"), "export default function Page() { return process.env.LOCAL; }");
  assert.throws(verify, /explicit-environment/);
});

test("exports include types, bare entrypoints, bins and matching wildcard targets", () => {
  const pkg = {
    bin: { cli: "./dist/cli.js" },
    exports: {
      ".": "./dist/index.js",
      "./web/*": { import: "./dist/web/*/index.js", types: "./dist/web/*/index.d.ts" },
    },
  };
  const files = ["dist/index.js", "dist/cli.js", "dist/web/input/index.js", "dist/web/input/index.d.ts"];

  checkExports(pkg, new Set(files));

  for (const missing of files) {
    assert.throws(() => checkExports(pkg, new Set(files.filter((file) => file !== missing))), missing);
  }

  assert.throws(() => checkExports(pkg, new Set([...files, "dist/web/other/index.js"])));
});

test("checks actual JS, including local and workspace re-exports, without starting the plugin", (t) => {
  const scratch = temporaryDirectory(t);
  const release = new Map();
  const versions = new Map();

  function add(name, plugin, contents) {
    const root = join(scratch, name);

    mkdirSync(join(root, "dist"), { recursive: true });

    for (const [file, text] of Object.entries(contents)) writeFileSync(join(root, file), text);

    const pkg = { name, version: "1.0.0", exports: { ".": "./dist/index.js" } };
    const item = { root, pkg, plugin, files: new Set(Object.keys(contents)), report: {} };

    release.set(name, item);
    versions.set(name, pkg.version);

    return item;
  }

  add("@plaios/microfrontend", false, { "dist/index.js": "export function Page() {}" });

  const manifest = JSON.stringify({
    schemaVersion: 1,
    name: "Example",
    id: "example",
    version: "1.0.0",
    interfaces: [{ id: "example.action", kind: "action", className: "Example" }],
  });
  const example = add("@plaios/example", true, {
    "agent-os.package.yaml": manifest,
    "dist/index.js": 'export * from "./impl.js";',
    "dist/impl.js": 'throw new Error("never execute"); export class Example {}',
    "dist/impl.d.ts": "export class Wrong {}",
    "dist/ui.js": 'export { Page as default } from "@plaios/microfrontend";',
  });

  example.pkg.exports["./web/action"] = "./dist/ui.js";
  example.pkg.dependencies = { "@plaios/microfrontend": "1.0.0" };

  const verify = () => verifyRelease(release, versions);

  verify();
  assert.deepEqual(example.report.manifest.interfaces, ["example.action"]);

  for (const [file, change, error] of [
    ["agent-os.package.yaml", manifest.replace("1.0.0", "1.0.1"), /version mismatch/],
    ["agent-os.package.yaml", manifest.replace('"Example"}', '"Wrong"}'), /must export Wrong/],
    ["dist/impl.js", "export class Missing {}", /must export Example/],
    ["dist/impl.js", "export class Example {}\nimport(target);", /plaios\/no-plugin-imports/],
    ["dist/ui.js", 'export default function Page(){ fetch("/api/runtime"); }', /plaios\/host-bridge/],
    ["dist/ui.js", 'export { Missing as default } from "@plaios/microfrontend";', /must export default/],
    ["dist/ui.js", 'export default function Page() {} export * from "./missing.js";', /cannot resolve/],
  ]) {
    const path = join(example.root, file);
    const original = readFileSync(path);

    writeFileSync(path, change);
    assert.throws(verify, error);
    writeFileSync(path, original);
  }

  delete example.pkg.dependencies;
  assert.throws(verify, /needs a runtime dependency/);
});

test("receiver assets are required even when package exports do not list them", () => {
  const pkg = { name: "@plaios/output-video", version: "1.0.0" };
  const release = new Map([[pkg.name, { pkg, files: new Set() }]]);

  assert.throws(() => verifyRelease(release, new Map([[pkg.name, pkg.version]])), /receiver\/index.html/);
});
