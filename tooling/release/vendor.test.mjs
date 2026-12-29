import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import { allowedFile, copyPackage, root } from "./pack-files.mjs";
import { vendorFiles, vendorName, verifyVendorFile } from "./vendor-files.mjs";

const source = join(root, "packages/action-gods-eye-view");
const vendor = "vendor/gods-eye-view";

test("the viewer inventory contains regular, complete distribution files in both source formats", () => {
  for (const [file] of vendorFiles) {
    assert.ok(allowedFile(vendorName, file), file);
    const path = join(source, file);

    assert.equal(realpathSync(path), path);
    verifyVendorFile(file, path);
  }

  for (const extra of [
    "public/extra.geojson", "public/models/new.glb", "src/layers/unreviewed.js",
    "config/tokens.json", "public/events/bhote-koshi-2026/private.webp",
  ]) {
    assert.equal(allowedFile(vendorName, vendor + "/" + extra), false, extra);
  }
});

test("in a checkout every vendor release path is also a tracked product file", (t) => {
  if (!existsSync(join(root, "packages/.git"))) return t.skip("Source archive without Git metadata");

  const result = spawnSync("git", ["ls-files", "-z", "--", vendor], { cwd: source, encoding: "utf8" });
  if (result.error?.code === "ENOENT") return t.skip("Git is optional");

  assert.equal(result.status, 0, result.stderr);
  const tracked = new Set(result.stdout.split("\0"));

  for (const [file] of vendorFiles) assert.ok(tracked.has(file), file);
});

test("a ZIP source without Git cannot add a dataset or replace a reviewed image", (t) => {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "plaios-viewer-")));
  t.after(() => rmSync(path, { recursive: true, force: true }));

  const project = { path, name: vendorName, metadata: { files: [vendor] } };
  const output = join(path, "output");
  const code = vendor + "/build/vite.js";
  const picture = vendor + "/public/events/bhote-koshi-2026/pre.webp";
  const extra = vendor + "/public/operator.json";

  for (const file of [code, picture]) {
    mkdirSync(dirname(join(path, file)), { recursive: true });
    writeFileSync(join(path, file), readFileSync(join(source, file)));
  }

  writeFileSync(join(path, extra), "{}");
  assert.ok(!existsSync(join(path, ".git")));
  copyPackage(project, output);

  assert.ok(existsSync(join(output, code)));
  assert.ok(existsSync(join(output, picture)));
  assert.ok(!existsSync(join(output, extra)));

  writeFileSync(join(path, code), "export const replacement = true");
  assert.throws(() => copyPackage(project, join(path, "changed-code")), /vendor digest/);
  assert.throws(() => verifyVendorFile(code, join(path, code)), /vendor digest/);
  writeFileSync(join(path, code), readFileSync(join(source, code)));

  writeFileSync(join(path, picture), "a different file");
  assert.throws(() => copyPackage(project, join(path, "changed")), /vendor digest/);
  assert.throws(() => verifyVendorFile(picture, join(path, picture)), /vendor digest/);
});
