import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { checkIdentity, digest, inspectArchive, readJson, requiredPackages } from "./archives.mjs";
import { copyPackage, releasePath, root } from "./pack-files.mjs";
import { checkSources } from "./plugin-checks.mjs";
import { createRuntimeLock, lockName } from "./runtime.mjs";
import { verifyRelease } from "./verify.mjs";

const options = { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 };
const runtimeRoots = new Set(["core", "app-dynamic", "package-manager", "developer-guide", "microfrontend"]);

function pnpm(cwd, args) {
  const output = execFileSync("pnpm", ["--config.ignore-scripts=true", ...args, "--json"], {
    ...options,
    cwd,
    env: { ...process.env, COREPACK_ENABLE_NETWORK: "0", npm_config_offline: "true" },
  });

  return JSON.parse(output);
}

export function selectPackages(workspace) {
  const available = new Map();
  const selected = new Set(requiredPackages);
  const projects = [];

  for (const project of workspace) {
    const { name, path } = project;
    const directory = relative(root, path).split(sep).join("/");
    const component = /^packages\/[\w-][\w.-]*(?:\/[\w-][\w.-]*)?$/.test(directory);

    if (!component && !runtimeRoots.has(directory)) continue;

    assert.equal(realpathSync(path), path, "Linked workspace package " + name);
    assert.ok(!available.has(name), "Duplicate workspace package " + name);
    available.set(name, project);

    if (!component || project.private) continue;

    const metadata = readJson(join(path, "package.json"));

    if (metadata.private) continue;

    if (metadata.files?.includes("agent-os.package.yaml") || existsSync(join(path, "agent-os.package.yaml"))) {
      selected.add(name);
    }
  }

  // Follow production workspace edges only. Dev dependencies do not expand the release.
  for (const name of selected) {
    const project = available.get(name);

    assert.ok(project && !project.private, "Unexpected package " + name);
    checkIdentity(project);

    const metadata = readJson(join(project.path, "package.json"));
    const plugin = metadata.files?.includes("agent-os.package.yaml") ||
      existsSync(join(project.path, "agent-os.package.yaml"));

    assert.ok(!metadata.private, "Private package " + name);
    assert.equal(metadata.name, name);
    assert.equal(metadata.version, project.version);
    assert.ok(metadata.files?.length, name + " requires an explicit files list");

    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      for (const [dependency, spec] of Object.entries(metadata[field] ?? {})) {
        if (dependency.startsWith("@plaios/") || spec.startsWith("workspace:")) selected.add(dependency);
      }
    }

    projects.push({ ...project, metadata, plugin });
  }

  return projects.sort((a, b) => a.name.localeCompare(b.name));
}

// Resolve in manifest order. pnpm's concurrent workspace lookup can reorder the same dependencies.
export function pinnedPackage(metadata, versions) {
  const pkg = structuredClone(metadata);

  for (const section of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    for (const [name, spec] of Object.entries(pkg[section] ?? {})) {
      if (!spec.startsWith("workspace:")) continue;

      assert.equal(spec, "workspace:*", "Use an exact workspace dependency for " + name);
      assert.ok(versions.has(name), "Missing workspace dependency " + name);
      pkg[section][name] = versions.get(name);
    }
  }

  return pkg;
}

function pack(projects, scratch, destination, versions) {
  writeFileSync(join(scratch, "pnpm-workspace.yaml"), "packages:\n  - 'projects/*'\n");
  writeFileSync(join(scratch, "package.json"), JSON.stringify({ name: "local-pack", private: true }));

  for (const [index, project] of projects.entries()) {
    const directory = join(scratch, "projects", String(index));

    copyPackage(project, directory);
    const metadata = pinnedPackage(project.metadata, versions);

    writeFileSync(join(directory, "package.json"), JSON.stringify(metadata, null, 2) + "\n");
  }

  return pnpm(scratch, [
    "--filter", "./projects/*", "-r", "pack", "--pack-destination", destination,
  ]);
}

function inspect(plan, project, scratch, destination) {
  const { name, version, plugin } = project;
  const filename = basename(plan.filename);
  const archive = join(destination, filename);

  assert.equal(resolve(destination, plan.filename), archive);
  assert.equal(plan.name, name);
  assert.equal(plan.version, version);

  const item = inspectArchive(archive, scratch, project);

  assert.deepEqual(item.files, new Set(plan.files.map((file) => file.path)));
  assert.equal(item.plugin, plugin, name + " is missing its manifest");

  return item;
}

async function main() {
  const [directory, flag, extra] = process.argv.slice(2);

  if (!directory || (flag && flag !== "--lock") || extra) {
    throw new Error("Usage: pnpm pack:main <new-directory> [--lock]");
  }

  const output = releasePath(directory);
  const projects = selectPackages(pnpm(root, ["-r", "list", "--depth", "-1"]));
  const versions = new Map(projects.map(({ name, version }) => [name, version]));

  await checkSources(projects);

  mkdirSync(dirname(output), { recursive: true });
  mkdirSync(output, { mode: 0o700 });

  const scratch = mkdtempSync(join(output, ".pack-"));
  const runtime = join(scratch, "runtime");
  const destination = join(runtime, "archives");

  try {
    mkdirSync(destination, { recursive: true });

    const plans = pack(projects, scratch, destination, versions);
    const index = new Map(plans.map((plan) => [plan.name, plan]));
    const release = new Map();

    assert.equal(plans.length, projects.length, "Unexpected package count");

    for (const project of projects) {
      const plan = index.get(project.name);

      assert.ok(plan, "No tarball for " + project.name);
      release.set(project.name, inspect(plan, project, scratch, destination));
    }

    verifyRelease(release, versions);

    const reports = [...release.values()].map(({ report }) => report);
    const locked = flag === "--lock";
    const summary = { schemaVersion: locked ? 2 : 1, packages: reports };

    if (locked) {
      const path = createRuntimeLock(runtime, reports, release);

      summary.lock = digest(path);
      linkSync(path, join(output, lockName));
    }

    for (const { filename } of reports) linkSync(join(destination, filename), join(output, filename));

    writeFileSync(join(output, "release.json"), JSON.stringify(summary, null, 2) + "\n", { flag: "wx" });
    console.log("Verified", reports.length, "packages including", reports.filter((item) => item.manifest).length, "plugins");
    console.log(join(output, "release.json"));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
