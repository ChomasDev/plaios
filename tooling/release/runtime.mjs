import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { devNull } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";

import { digestBytes } from "./archives.mjs";

export const lockName = "runtime-lock.yaml";
const pnpmVersion = "10.28.0";
export const reactVersion = "19.2.4";

export function runtimePackage(packages) {
  const overrides = Object.fromEntries(packages.map(({ name, filename }) => [
    name,
    "file:./archives/" + filename,
  ]));

  return {
    name: "plaios-local-runtime",
    private: true,
    type: "module",
    packageManager: "pnpm@" + pnpmVersion,
    dependencies: { ...overrides, react: reactVersion, "react-dom": reactVersion },
    pnpm: { overrides },
  };
}

export function installOptions(offline, frozen = false) {
  return [
    "install",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    frozen ? "--frozen-lockfile" : "--no-frozen-lockfile",
    "--registry=https://registry.npmjs.org/",
    "--reporter=append-only",
    offline ? "--offline" : "--prefer-offline",
  ];
}

export function configureRuntime(runtime, packages) {
  const metadata = runtimePackage(packages);

  writeFileSync(join(runtime, "package.json"), JSON.stringify(metadata, null, 2) + "\n", { flag: "wx" });
  writeFileSync(join(runtime, "pnpm-workspace.yaml"), "packages: []\n", { flag: "wx" });
}

export function install(runtime, { offline, frozen, lockOnly = false }) {
  const keys = ["PATH", "HOME", "USERPROFILE", "COREPACK_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "TMPDIR"];
  const env = {
    ...Object.fromEntries(keys.map((key) => [key, process.env[key]])),
    COREPACK_ENABLE_NETWORK: "0",
    npm_config_userconfig: devNull,
    npm_config_globalconfig: devNull,
  };
  const options = { cwd: runtime, env };
  const version = execFileSync("pnpm", ["--version"], { ...options, encoding: "utf8" }).trim();

  assert.equal(version, pnpmVersion, "Install the pinned pnpm version before staging");

  const args = installOptions(offline, frozen);

  if (lockOnly) args.push("--lockfile-only");

  execFileSync("pnpm", args, { ...options, stdio: "inherit" });
}

export function checkLock(lock, release) {
  const expected = new Set(release.keys());

  for (const [id, { resolution, version }] of Object.entries(lock.packages)) {
    const name = /^(plaios|@plaios\/[^@]+)@/.exec(id)?.[1];

    if (!name) {
      assert.ok(!resolution.type, "Unexpected third-party source for " + id);

      if (resolution.tarball) {
        const url = new URL(resolution.tarball);

        assert.equal(url.origin, "https://registry.npmjs.org");
        assert.ok(!url.username && !url.password, "Unexpected registry credentials");
      }

      continue;
    }

    assert.ok(expected.delete(name), "Unexpected or duplicate local resolution for " + name);

    const { report } = release.get(name);
    const tarball = "file:archives/" + report.filename;

    assert.equal(id, name + "@" + tarball);
    assert.equal(resolution.tarball, tarball);
    assert.equal(version, report.version);
  }

  assert.equal(expected.size, 0, "Missing local packages in the staged lockfile");
}

// Validate a lock before asking pnpm to use any of its sources.
export function checkPinnedLock(lock, release, archives) {
  checkLock(lock, release);
  assert.deepEqual(Object.keys(lock.importers), ["."]);

  const packages = [...release.values()].map(({ report }) => report);

  assert.deepEqual(lock.overrides, runtimePackage(packages).pnpm.overrides);

  for (const [id, { resolution }] of Object.entries(lock.packages)) {
    assert.match(resolution.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/, id + " needs a SHA-512 digest");

    if (!resolution.tarball?.startsWith("file:")) continue;

    const archive = join(archives, resolution.tarball.slice("file:archives/".length));
    const hash = createHash("sha512").update(readFileSync(archive)).digest("base64");

    assert.equal(resolution.integrity, "sha512-" + hash, id + " has stale archive bytes");
  }
}

export function readRuntimeLock(source, index, release, archives) {
  const file = join(source, lockName);
  const stat = lstatSync(file, { throwIfNoEntry: false });

  if (index.schemaVersion === 1) {
    assert.ok(!stat, "Unexpected lockfile in an unlocked release");
    return;
  }

  assert.ok(stat?.isFile(), "Missing runtime lockfile");

  const bytes = readFileSync(file);

  assert.deepEqual(digestBytes(bytes), index.lock, "Runtime lockfile digest mismatch");

  checkPinnedLock(parse(bytes.toString("utf8")), release, archives);
  return bytes;
}

export function createRuntimeLock(runtime, packages, release) {
  configureRuntime(runtime, packages);
  install(runtime, { lockOnly: true });

  const path = join(runtime, "pnpm-lock.yaml");

  checkPinnedLock(parse(readFileSync(path, "utf8")), release, join(runtime, "archives"));

  return path;
}
