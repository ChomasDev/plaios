import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import test from "node:test";
import { digest, requiredPackages } from "./archives.mjs";
import { pinnedPackage } from "./pack.mjs";
import { releasePath } from "./pack-files.mjs";
import { checkIndex, checkInstallation, stage, withNewRuntime } from "./stage.mjs";
import {
  checkLock, checkPinnedLock, installOptions, lockName, readRuntimeLock, runtimePackage,
} from "./runtime.mjs";

function scratch(t) {
  const parent = releasePath(".agent-os/main-checks");

  mkdirSync(parent, { recursive: true });

  const dir = mkdtempSync(join(parent, "stage-test-"));

  t.after(() => rmSync(dir, { recursive: true, force: true }));

  return dir;
}

function example(name) {
  return {
    name,
    version: "1.2.3",
    filename: name.replace(/^@/, "").replace("/", "-") + "-1.2.3.tgz",
    files: 1,
    size: 3,
    sha256: createHash("sha256").update("abc").digest("hex"),
  };
}

test("the release index cannot redirect the installer or omit a required runtime", () => {
  const packages = requiredPackages.map(example);
  const extra = example("@plaios/extra");

  checkIndex({ schemaVersion: 1, packages });
  assert.throws(() => checkIndex({ schemaVersion: 1, packages: packages.slice(1) }));

  for (const invalid of [
    { ...extra, filename: "../other.tgz" },
    { ...extra, name: "unrelated" },
    { ...extra, sha256: "wrong" },
    { ...extra, version: "latest" },
    example("@plaios/registry"),
    example("@plaios/character-studio"),
    example("@plaios/action-character-studio"),
    packages[0],
  ]) {
    assert.throws(() => checkIndex({ schemaVersion: 1, packages: [...packages, invalid] }));
  }
});

test("all PLAIOS edges use the same portable tarballs, including transitive overrides", () => {
  const pkg = runtimePackage(requiredPackages.map(example));

  assert.equal(pkg.packageManager, "pnpm@10.28.0");
  assert.equal(pkg.dependencies.react, "19.2.4");
  assert.equal(pkg.dependencies["react-dom"], "19.2.4");

  for (const name of requiredPackages) {
    assert.equal(pkg.dependencies[name], "file:./archives/" + example(name).filename);
    assert.equal(pkg.pnpm.overrides[name], pkg.dependencies[name]);
  }
});

test("install disables lifecycle hooks, selects npmjs and honors strict offline mode", () => {
  const normal = installOptions(false);
  const offline = installOptions(true);

  assert.ok(normal.includes("--prefer-offline"));
  assert.ok(!offline.includes("--prefer-offline"));
  assert.ok(offline.includes("--offline"));

  for (const args of [normal, offline]) {
    assert.ok(args.includes("--ignore-scripts"));
    assert.ok(args.includes("--registry=https://registry.npmjs.org/"));
  }
});

test("a corrupt archive or an existing destination stops before pnpm runs", (t) => {
  const parent = scratch(t);
  const source = join(parent, "release");
  const destination = join(parent, "existing");
  const packages = requiredPackages.map(example);

  mkdirSync(source);
  mkdirSync(destination);
  writeFileSync(join(destination, "keep"), "original");
  writeFileSync(join(source, "release.json"), JSON.stringify({ schemaVersion: 1, packages }));

  for (const pkg of packages) writeFileSync(join(source, pkg.filename), "bad");

  assert.throws(() => stage(source, destination, true), /already exists/);
  assert.equal(readFileSync(join(destination, "keep"), "utf8"), "original");
  assert.throws(() => stage(source, join(source, "new"), true), /separate/);
  assert.throws(() => stage(source, join(parent, "new"), true), /SHA-256/);
});

test("the installed lock resolves each local name exclusively from the verified archives", () => {
  const report = example("@plaios/example");
  const release = new Map([[report.name, { report }]]);
  const tarball = "file:archives/" + report.filename;
  const item = { version: report.version, resolution: { tarball } };
  const key = report.name + "@" + tarball;
  const packages = { [key]: item, "react@19.2.4": { resolution: { integrity: "test" } } };

  checkLock({ packages }, release);
  assert.throws(() => checkLock({ packages: {} }, release));

  for (const extra of [
    { "@plaios/example@1.2.3": item },
    { "@plaios/unrelated@1.2.3": item },
    { [key]: { ...item, version: "2.0.0" } },
    { [key]: { ...item, resolution: { tarball: "file:../../other.tgz" } } },
    { "other@2": { resolution: { tarball: "https://example.test/other.tgz" } } },
  ]) {
    assert.throws(() => checkLock({ packages: { ...packages, ...extra } }, release));
  }
});

test("post-install verification detects changed runtime bytes, archive and package identities", (t) => {
  const root = scratch(t);
  const runtime = join(root, "runtime");
  const report = example("@plaios/example");
  const installed = join(runtime, "node_modules", report.name);
  const pkg = JSON.stringify({ name: report.name, version: report.version });
  const files = new Set(["package.json", "index.js"]);
  const item = { report, root, files };

  mkdirSync(installed, { recursive: true });
  mkdirSync(join(runtime, "archives"));
  writeFileSync(join(runtime, "archives", report.filename), "abc");

  for (const path of [root, installed]) {
    writeFileSync(join(path, "package.json"), pkg);
    writeFileSync(join(path, "index.js"), "export {};");
  }

  checkInstallation(runtime, item);

  for (const target of [
    join(installed, "index.js"),
    join(installed, "package.json"),
    join(runtime, "archives", report.filename),
  ]) {
    const bytes = readFileSync(target);

    writeFileSync(target, "123");
    assert.throws(() => checkInstallation(runtime, item));
    writeFileSync(target, bytes);
  }
});

test("workspace pins keep the source order identical across packs without touching the actual package", () => {
  const versions = new Map([["@plaios/core", "1.1.0"], ["@plaios/microfrontend", "2.0.0"]]);
  const metadata = {
    dependencies: { "@plaios/microfrontend": "workspace:*", yaml: "^2.9.0", "@plaios/core": "workspace:*" },
    devDependencies: { "@plaios/core": "workspace:*" },
  };

  const pinned = pinnedPackage(metadata, versions);

  assert.deepEqual(Object.keys(pinned.dependencies), Object.keys(metadata.dependencies));
  assert.equal(pinned.dependencies["@plaios/microfrontend"], "2.0.0");
  assert.equal(pinned.dependencies.yaml, "^2.9.0");
  assert.equal(pinned.devDependencies["@plaios/core"], "1.1.0");
  assert.equal(metadata.devDependencies["@plaios/core"], "workspace:*");
  assert.throws(() => pinnedPackage(metadata, new Map()), /Missing workspace dependency/);
  assert.throws(() => pinnedPackage({ dependencies: { db: "workspace:^" } }, versions), /exact workspace/);
});

function lockedFixture(t) {
  const root = scratch(t);
  const report = example("@plaios/example");
  const release = new Map([[report.name, { report }]]);
  const tarball = "file:archives/" + report.filename;
  const integrity = "sha512-" + createHash("sha512").update("abc").digest("base64");
  const lock = {
    importers: { ".": {} },
    overrides: runtimePackage([report]).pnpm.overrides,
    packages: {
      [report.name + "@" + tarball]: { version: report.version, resolution: { tarball, integrity } },
      "react@19.2.4": { resolution: { integrity } },
    },
  };

  writeFileSync(join(root, report.filename), "abc");
  return { root, release, report, lock };
}

test("a pinned install refuses altered tarballs, unverified remote bytes and foreign workspaces", (t) => {
  const { root, release, report, lock } = lockedFixture(t);
  const check = (value) => checkPinnedLock(value, release, root);

  check(lock);
  assert.throws(() => check({ ...lock, overrides: {} }));
  assert.throws(() => check({ ...lock, importers: { ".": {}, extra: {} } }));

  const unsigned = structuredClone(lock);
  delete unsigned.packages["react@19.2.4"].resolution.integrity;
  assert.throws(() => check(unsigned), /needs a SHA-512/);

  const otherHost = structuredClone(lock);
  otherHost.packages["react@19.2.4"].resolution.tarball = "https://example.test/other.tgz";
  assert.throws(() => check(otherHost));

  writeFileSync(join(root, report.filename), "new");
  assert.throws(() => check(lock), /stale archive bytes/);
});

test("a locked release requires the matching index, bytes and frozen pnpm install mode", (t) => {
  const { root, release, lock } = lockedFixture(t);
  const filename = join(root, lockName);
  const packages = requiredPackages.map(example);
  const legacy = { schemaVersion: 1, packages };

  assert.equal(readRuntimeLock(root, legacy, release, root), undefined);
  assert.throws(() => checkIndex({ schemaVersion: 2, packages }));
  assert.throws(() => readRuntimeLock(root, { schemaVersion: 2 }, release, root), /Missing runtime/);

  writeFileSync(filename, JSON.stringify(lock));
  const index = { schemaVersion: 2, packages, lock: digest(filename) };

  checkIndex(index);
  assert.deepEqual(readRuntimeLock(root, index, release, root), readFileSync(filename));
  assert.throws(() => checkIndex({ ...index, schemaVersion: 1 }), /Unexpected lockfile/);
  assert.throws(() => readRuntimeLock(root, legacy, release, root), /Unexpected lockfile/);

  writeFileSync(filename, "{}");
  assert.throws(() => readRuntimeLock(root, index, release, root), /digest mismatch/);

  for (const offline of [true, false]) {
    const args = installOptions(offline, true);

    assert.ok(args.includes("--frozen-lockfile"));
    assert.ok(!args.includes("--no-frozen-lockfile"));
    assert.equal(args.includes("--offline"), offline);
  }
});

test("failed installs and verification permit retry at the exact final path", (t) => {
  const parent = scratch(t);
  const destination = join(parent, "profile");
  const runtime = join(destination, ".agent-os", "runtime");
  const binary = join(runtime, "node_modules/.bin/plaios-app");

  for (const reason of ["pnpm failed", "verification failed"]) {
    const failure = new Error(reason);
    assert.throws(() => withNewRuntime(destination, (path) => {
      assert.equal(path, runtime);
      mkdirSync(join(path, "node_modules/.bin"), { recursive: true });
      writeFileSync(join(path, "package.json"), "{}");
      writeFileSync(binary, "partial");

      if (reason === "verification failed") writeFileSync(join(path, "pnpm-lock.yaml"), "{}");

      throw failure;
    }), (error) => error === failure);
    assert.deepEqual(readdirSync(parent), []);
  }

  withNewRuntime(destination, (path) => {
    mkdirSync(join(path, "node_modules/.bin"), { recursive: true });
    writeFileSync(binary, path);
  });

  assert.throws(() => withNewRuntime(destination, () => assert.fail("existing profile")), { code: "EEXIST" });
  assert.equal(readFileSync(binary, "utf8"), runtime);
});

test("a concurrent sibling file survives rollback at either level of the new profile", (t) => {
  const parent = scratch(t);
  const destination = join(parent, "profile");
  const data = join(destination, ".agent-os");
  const failure = new Error("install failed");

  assert.throws(() => withNewRuntime(destination, (runtime) => {
    writeFileSync(join(destination, "plaios.yaml"), "owner configuration");
    writeFileSync(join(data, "note"), "other process");
    mkdirSync(join(runtime, "node_modules"));
    symlinkSync(parent, join(runtime, "node_modules", "link"), "dir");
    throw failure;
  }), (error) => error === failure);

  assert.equal(readFileSync(join(destination, "plaios.yaml"), "utf8"), "owner configuration");
  assert.equal(readFileSync(join(data, "note"), "utf8"), "other process");
  assert.ok(!existsSync(join(data, "runtime")));
});

test("a replaced ancestor, runtime or symlink never transfers ownership during cleanup", (t) => {
  for (const position of ["parent", "profile", ".agent-os", "runtime", "symlink"]) {
    const root = scratch(t);
    const parent = join(root, "parent");
    const destination = join(parent, "profile");
    const data = join(destination, ".agent-os");
    const moved = join(root, "moved");
    const foreign = join(root, "foreign");
    const failure = new Error("verification failed");

    mkdirSync(parent);
    mkdirSync(foreign);

    assert.throws(() => withNewRuntime(destination, (runtime) => {
      const paths = { parent, profile: destination, ".agent-os": data, runtime, symlink: runtime };
      const path = paths[position];
      writeFileSync(join(runtime, "package.json"), "original");
      renameSync(path, moved);

      if (position === "symlink") {
        symlinkSync(foreign, runtime, "dir");
      } else {
        mkdirSync(path);

        // Keep the original child and runtime inodes to exercise each ancestor check independently.
        const child = { parent: destination, profile: data, ".agent-os": runtime }[position];
        if (child) renameSync(join(moved, basename(child)), child);
      }

      writeFileSync(join(runtime, "package.json"), "replacement");
      throw failure;
    }), (error) => error === failure);

    assert.equal(readFileSync(join(data, "runtime/package.json"), "utf8"), "replacement");
    assert.ok(existsSync(moved));
  }
});

test("unexpected runtime contents, links and exclusive-create collisions leave the profile untouched", (t) => {
  for (const reason of ["extra", "link", "collision"]) {
    const root = scratch(t);
    const destination = join(root, "profile");
    const runtime = join(destination, ".agent-os/runtime");

    assert.throws(() => withNewRuntime(destination, (path) => {
      const file = join(path, "package.json");
      writeFileSync(file, "keep");

      if (reason === "collision") writeFileSync(file, "replace", { flag: "wx" });

      if (reason === "extra") writeFileSync(join(path, "unexpected.txt"), "keep");

      if (reason === "link") symlinkSync(root, join(path, "archives"), "dir");

      throw new Error("installation interrupted");
    }), /installation interrupted|EEXIST/);

    assert.equal(readFileSync(join(runtime, "package.json"), "utf8"), "keep");
  }
});
