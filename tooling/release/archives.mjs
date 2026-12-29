import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { allowedFile } from "./pack-files.mjs";

export const requiredPackages = [
  "@plaios/core", "@plaios/app-dynamic", "@plaios/microfrontend",
  "@plaios/developer-guide", "@plaios/package-manager", "plaios",
];

export function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Public workspace and staging indexes must never include a private integration. */
export function checkIdentity(project) {
  assert.notEqual(project.name, "@plaios/registry");
  assert.notEqual(project.name, "@plaios/character-studio");
  assert.notEqual(project.name, "@plaios/action-character-studio");
  checkArchiveName(project);
}

function checkArchiveName({ name, version, filename }) {
  assert.match(name, /^(?:plaios|@plaios\/[\w-]+)$/);
  assert.match(version, /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/);

  if (filename !== undefined) {
    assert.equal(filename, name.replace(/^@/, "").replace("/", "-") + "-" + version + ".tgz");
  }
}

export function digest(file) {
  return digestBytes(readFileSync(file));
}

export function digestBytes(bytes) {
  return {
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function inspectArchive(archive, scratch, { name, version, sha256 }) {
  const filename = basename(archive);
  const report = { name, version, filename, ...digest(archive) };

  // The same file checks also apply when inspecting a private package on its own.
  checkArchiveName(report);

  if (sha256) assert.equal(report.sha256, sha256, name + " SHA-256 mismatch");

  const options = { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 };
  const listing = execFileSync("tar", ["-tzf", archive], options).trimEnd().split("\n");
  const modes = execFileSync("tar", ["-tvzf", archive], options).trimEnd().split("\n");
  const files = new Set();

  for (const entry of listing) {
    const file = entry.slice("package/".length);

    assert.ok(entry.startsWith("package/") && allowedFile(name, file), name + " contains a non-release file");
    assert.ok(!files.has(file), name + " contains a duplicate path");
    files.add(file);
  }

  assert.ok(modes.every((line) => line.startsWith("-")), name + " contains a link or special file");
  report.files = files.size;

  const unpacked = mkdtempSync(join(scratch, "inspect-"));

  execFileSync("tar", ["-xzf", archive, "-C", unpacked]);

  const root = join(unpacked, "package");
  const pkg = readJson(join(root, "package.json"));

  return { root, pkg, files, plugin: files.has("agent-os.package.yaml"), report };
}
