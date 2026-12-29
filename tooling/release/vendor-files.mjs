import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";

export const vendorName = "@plaios/action-gods-eye-view";
export const vendor = "vendor/gods-eye-view/";
const inventory = readFileSync(new URL("./vendor-files.txt", import.meta.url), "utf8");

function reviewedFiles() {
  const files = new Map();

  for (const line of inventory.trimEnd().split(/\r?\n/)) {
    const [path, digest, extra] = line.split(" ");
    const file = vendor + path;

    assert.match(path, /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/);
    assert.ok(extra === undefined && !files.has(file), "Malformed vendor inventory entry " + file);

    assert.match(path, /^(?:LICENSE|.+\.(?:json|geojsonl?|png|webp|svg|glb|m?js|md|html|css))$/);
    assert.match(digest, /^[a-f0-9]{64}$/, "Missing vendor digest for " + file);

    files.set(file, digest);
  }

  return files;
}

export const vendorFiles = reviewedFiles();

export function verifyVendorFile(file, path) {
  assert.ok(vendorFiles.has(file), "Unreviewed vendor path");
  const stat = lstatSync(path);

  assert.ok(stat.isFile() && stat.size, "Missing vendor file " + file);

  const actual = createHash("sha256").update(readFileSync(path)).digest("hex");

  assert.equal(actual, vendorFiles.get(file), "Unexpected vendor digest for " + file);
}
