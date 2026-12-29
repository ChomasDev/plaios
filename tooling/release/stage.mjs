import assert from "node:assert/strict";
import {
  accessSync, constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmdirSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import { checkIdentity, digest, inspectArchive, readJson, requiredPackages } from "./archives.mjs";
import { verifyRelease } from "./verify.mjs";
import { checkLock, configureRuntime, install, lockName, reactVersion, readRuntimeLock } from "./runtime.mjs";

export function checkIndex(index) {
  assert.ok([1, 2].includes(index.schemaVersion), "Unsupported release index");

  if (index.schemaVersion === 2) {
    assert.match(index.lock?.sha256, /^[0-9a-f]{64}$/);
    assert.ok(Number.isSafeInteger(index.lock.size) && index.lock.size > 0, "Invalid lockfile size");
  } else {
    assert.ok(!("lock" in index), "Unexpected lockfile in a legacy index");
  }

  assert.ok(Array.isArray(index.packages), "Missing packages");

  const names = new Set();

  for (const item of index.packages) {
    checkIdentity(item);
    assert.ok(item.filename && !names.has(item.name), "Missing archive or duplicate package " + item.name);
    assert.match(item.sha256, /^[0-9a-f]{64}$/);
    names.add(item.name);
  }

  for (const name of requiredPackages) assert.ok(names.has(name), "Missing runtime package " + name);
}

function prepare(source, scratch) {
  const manifest = join(source, "release.json");

  assert.ok(lstatSync(manifest).isFile(), "Expected an ordinary release.json");

  const index = readJson(manifest);

  checkIndex(index);

  const archives = join(scratch, "archives");
  const versions = new Map(index.packages.map(({ name, version }) => [name, version]));
  const release = new Map();
  const tarballs = readdirSync(source).filter((file) => file.endsWith(".tgz"));

  assert.deepEqual(tarballs.sort(), index.packages.map(({ filename }) => filename).sort());
  mkdirSync(archives);

  for (const report of index.packages) {
    const file = join(source, report.filename);
    const archive = join(archives, report.filename);

    assert.ok(lstatSync(file).isFile(), "Expected an ordinary tarball for " + report.name);
    copyFileSync(file, archive, constants.COPYFILE_EXCL);
    release.set(report.name, inspectArchive(archive, scratch, report));
  }

  verifyRelease(release, versions);

  for (const report of index.packages) assert.deepEqual(release.get(report.name).report, report);

  writeFileSync(join(archives, "release.json"), JSON.stringify(index, null, 2) + "\n", { flag: "wx" });

  const lock = readRuntimeLock(source, index, release, archives);

  if (lock) writeFileSync(join(archives, lockName), lock, { flag: "wx" });

  return { release, archives, packages: index.packages, lock };
}

export function checkInstallation(runtime, { root, files, report }) {
  const { name, version, filename, sha256 } = report;
  const modules = realpathSync(join(runtime, "node_modules"));
  const installed = realpathSync(join(modules, name));

  assert.ok(installed.startsWith(modules + sep), name + " resolves outside the staged runtime");
  assert.equal(digest(join(runtime, "archives", filename)).sha256, sha256, name + " archive changed");

  const metadata = readJson(join(installed, "package.json"));

  assert.equal(metadata.name, name);
  assert.equal(metadata.version, version);

  // Compare the installed manifest, runtime and assets against the exact preflight bytes.
  for (const file of files) {
    const target = join(installed, file);

    assert.equal(realpathSync(target), target, name + " contains a linked file");
    assert.ok(readFileSync(target).equals(readFileSync(join(root, file))), name + " changed " + file);
  }
}

function runtimeContents(path) {
  return readdirSync(path, { withFileTypes: true }).every((item) => {
    if (item.isDirectory()) return item.name === "archives" || item.name === "node_modules";

    return item.isFile() && ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"].includes(item.name);
  });
}

function directoryGuard(path) {
  const original = lstatSync(path, { bigint: true });
  assert.ok(original.isDirectory(), "Expected an ordinary staging directory");

  return (candidate = path) => {
    const current = lstatSync(candidate, { bigint: true, throwIfNoEntry: false });

    return current?.isDirectory() && original.ino !== 0n && current.dev === original.dev
      && current.ino === original.ino && current.birthtimeNs === original.birthtimeNs;
  };
}

function createDirectory(path) {
  mkdirSync(path, { mode: 0o700 });

  return directoryGuard(path);
}

// A failed cleanup must never replace the pnpm or verification error.
function cleanup(operation) {
  try {
    operation();
  } catch {
    // A concurrent writer, a different directory or insufficient access can leave a partial profile.
  }
}

// Claim only the failed tree in a private directory. Recheck its identity after the rename.
function discardRuntime(parent, sameParent, runtime, owned) {
  const holding = mkdtempSync(join(parent, ".failed-runtime-"));
  const sameHolding = directoryGuard(holding);
  const failed = join(holding, "runtime");

  try {
    if (!sameHolding() || !owned(runtime) || !runtimeContents(runtime)) return;

    renameSync(runtime, failed);

    if (!sameHolding() || !owned(failed) || !runtimeContents(failed)) return;

    rmSync(failed, { recursive: true });

    return true;
  } finally {
    if (sameParent() && sameHolding()) rmdirSync(holding);
  }
}

export function withNewRuntime(destination, operation) {
  const parent = dirname(destination);
  const data = join(destination, ".agent-os");
  const runtime = join(data, "runtime");
  const sameParent = directoryGuard(parent);
  const sameProfile = createDirectory(destination);
  const sameData = createDirectory(data);
  const sameRuntime = createDirectory(runtime);
  const owned = (path) => sameParent() && sameProfile() && sameData() && sameRuntime(path);

  try {
    return operation(runtime);
  } catch (error) {
    cleanup(() => {
      if (!owned(runtime) || ["EEXIST", "ENOTEMPTY"].includes(error?.code)) return;

      if (!discardRuntime(parent, sameParent, runtime, owned)) return;

      // rmdir only succeeds for empty directories. Never remove a sibling created during installation.
      if (sameParent() && sameProfile() && sameData()) rmdirSync(data);

      if (sameParent() && sameProfile()) rmdirSync(destination);
    });

    throw error;
  }
}

export function stage(source, destination, offline) {
  if (lstatSync(destination, { throwIfNoEntry: false })) {
    throw new Error("Destination already exists. Choose a new directory.");
  }

  let parent = dirname(destination);

  while (!lstatSync(parent, { throwIfNoEntry: false })) parent = dirname(parent);

  const target = join(realpathSync(parent), relative(parent, destination));

  if (target.startsWith(realpathSync(source) + sep)) {
    throw new Error("Keep the runtime and release directories separate.");
  }

  mkdirSync(dirname(target), { recursive: true });

  const sameParent = directoryGuard(dirname(target));
  const scratch = mkdtempSync(join(dirname(target), ".verify-release-"));
  const sameScratch = directoryGuard(scratch);

  try {
    const { release, archives, packages, lock } = prepare(source, scratch);
    assert.ok(sameParent() && sameScratch(), "Staging directory changed during preflight");

    const installed = withNewRuntime(target, (runtime) => {
      renameSync(archives, join(runtime, "archives"));
      configureRuntime(runtime, packages);

      const lockPath = join(runtime, "pnpm-lock.yaml");

      if (lock) writeFileSync(lockPath, lock, { flag: "wx" });

      install(runtime, { offline, frozen: Boolean(lock) });

      const installedLock = readFileSync(lockPath);

      if (lock) assert.ok(lock.equals(installedLock), "pnpm changed the frozen runtime lockfile");

      checkLock(parse(installedLock.toString("utf8")), release);

      for (const item of release.values()) checkInstallation(runtime, item);

      for (const name of ["react", "react-dom"]) {
        const pkg = readJson(join(runtime, "node_modules", name, "package.json"));

        assert.equal(pkg.name, name);
        assert.equal(pkg.version, reactVersion);
      }

      accessSync(join(runtime, "node_modules/.bin/plaios-app"), constants.X_OK);

      return runtime;
    });

    console.log("Installed and verified", release.size, "local packages in", installed);
  } finally {
    cleanup(() => {
      if (sameParent() && sameScratch()) rmSync(scratch, { recursive: true });
    });
  }
}

if (import.meta.main) {
  const [source, destination, flag, extra] = process.argv.slice(2);

  if (!source || !destination || (flag && flag !== "--offline") || extra) {
    throw new Error("Usage: pnpm stage:main <release> <new-directory> [--offline]");
  }

  stage(resolve(source), resolve(destination), flag === "--offline");
}
