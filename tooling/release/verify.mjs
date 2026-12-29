import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { Linter } from "eslint";
import ts from "typescript";
import { parse } from "yaml";
import manifestRule, { manifestParser } from "../eslint-plaios/manifest.mjs";
import { packageTarget } from "../eslint-plaios/workspace.mjs";
import { pluginChecks } from "./plugin-checks.mjs";
import { vendorFiles, vendorName, verifyVendorFile } from "./vendor-files.mjs";

export function checkDependencies(pkg, versions) {
  for (const section of ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies"]) {
    for (const [name, spec] of Object.entries(pkg[section] ?? {})) {
      assert.doesNotMatch(spec, /^(?:workspace:|link:|file:|catalog:|[./])/, section + " has local " + name);
      assert.doesNotMatch(spec, /[:/\\]/, section + " has a non-registry dependency " + name);

      if (!name.startsWith("@plaios/") && !versions.has(name)) continue;

      assert.equal(spec, versions.get(name), section + " must pin the packed version of " + name);
    }
  }
}

function targets(value) {
  if (typeof value === "string") return [value];

  return Object.values(value ?? {}).flatMap(targets);
}

function pathOf(target) {
  assert.ok(target?.startsWith("./"), "Invalid export target " + target);

  return target.slice(2);
}

export function checkExports(pkg, files) {
  const entries = [pkg.main, pkg.types, ...Object.values(pkg.bin ?? {})].filter(Boolean);

  for (const entry of entries) {
    assert.ok(files.has(entry.replace(/^\.\//, "")), "Missing entry " + entry);
  }

  for (const [key, conditions] of Object.entries(pkg.exports ?? {})) {
    let matches;

    for (const target of targets(conditions)) {
      const path = pathOf(target);

      if (!path.includes("*")) {
        assert.ok(files.has(path), "Missing export " + target);

        continue;
      }

      const [prefix, suffix] = path.split("*");
      const names = [...files]
        .filter((name) => name.startsWith(prefix) && name.endsWith(suffix))
        .map((name) => name.slice(prefix.length, name.length - suffix.length))
        .sort();

      assert.ok(names.length, "Empty wildcard export " + target);
      assert.deepEqual(names, matches ?? names, "Inconsistent type/runtime targets for " + key);
      matches = names;
    }
  }
}

function packageEntry({ pkg, files }, entry) {
  const key = entry === "." ? "." : "./" + entry.replace(/^\.\//, "");
  const target = packageTarget(pkg.exports, key) ?? (key === "." ? pkg.main : undefined);

  assert.ok(target, "Missing " + pkg.name + " export " + key);
  assert.ok(files.has(pathOf(target)), "Missing " + pkg.name + " file " + target);

  return pathOf(target);
}

const shippedScript = /^(?:dist|receiver|src|web)\/.+\.[cm]?js$/;

function checkImports(release, item, check) {
  const { root, pkg, files } = item;
  const dependencies = { ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies };

  for (const file of files) {
    const compiled = shippedScript.test(file);
    const page = pkg.name === "@plaios/app-dynamic" && /^web\/src\/.+\.tsx?$/.test(file);
    const vendor = /^vendor\/gods-eye-view\/.+\.m?js$/.test(file);

    if (!compiled && !page && !vendor) continue;

    const source = readFileSync(join(root, file), "utf8");

    for (const { fileName: spec } of ts.preProcessFile(source, true, true).importedFiles) {
      if (spec.startsWith(".")) {
        const path = posix.join(dirname(file), spec.split(/[?#]/, 1)[0]);
        const source = page && [".ts", ".tsx"].some((extension) => files.has(path.replace(/\.js$/, extension)));

        assert.ok(files.has(path) || source, file + " cannot resolve " + spec);
      }

      if (spec.startsWith("#")) {
        const target = packageTarget(pkg.imports, spec);

        assert.ok(target && files.has(pathOf(target)), file + " cannot resolve " + spec);
      }

      if (!spec.startsWith("@plaios/")) continue;

      const [, project, ...path] = spec.split("/");
      const name = "@plaios/" + project;

      assert.ok(name === pkg.name || dependencies[name], file + " needs a runtime dependency on " + name);
      packageEntry(release.get(name), path.join("/") || ".");
    }

    if (compiled) check?.(file, source);
  }
}

// Inspect the shipped JavaScript without importing it or starting a plugin.
function moduleChecker(release) {
  const roots = new Set();
  const paths = {};

  for (const { root, pkg, files } of release.values()) {
    for (const file of files) {
      if (shippedScript.test(file)) roots.add(join(root, file));
    }

    for (const key of Object.keys(pkg.exports ?? {})) {
      const target = packageTarget(pkg.exports, key);

      if (target) paths[pkg.name + key.slice(1)] = [join(root, target)];
    }
  }

  const options = {
    paths,
    allowJs: true,
    noLib: true,
    noResolve: true,
    types: [],
    module: ts.ModuleKind.NodeNext,
  };
  const host = ts.createCompilerHost(options);

  // Resolve re-exports to the runtime files, even when a sibling .d.ts shadows them.
  host.fileExists = (file) => roots.has(file);

  const program = ts.createProgram([...roots], options, host);
  const checker = program.getTypeChecker();

  function checkSymbol(item, entry, name) {
    const file = packageEntry(item, entry);
    const module = checker.getSymbolAtLocation(program.getSourceFile(join(item.root, file)));
    const symbol = module && checker.getExportsOfModule(module).find((candidate) => candidate.name === name);
    const target = symbol?.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;

    assert.ok(target?.declarations?.length, file + " must export " + name);

    return join(item.root, file);
  }

  return { checkSymbol, program };
}

// Enforce the same service and transport contracts before packing and before installation.
export function checkedManifest(source) {
  const errors = new Linter().verify(source, {
    languageOptions: { parser: manifestParser },
    plugins: { plaios: { rules: { manifest: manifestRule } } },
    rules: { "plaios/manifest": "error" },
  });

  if (errors.length) {
    throw new Error(errors.map(({ line, message }) => "Manifest line " + line + " — " + message).join("\n"));
  }

  return parse(source);
}

function checkPlugin(item, checkSymbol) {
  const { root, pkg } = item;
  const manifest = checkedManifest(readFileSync(join(root, "agent-os.package.yaml"), "utf8"));

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.version, pkg.version, "Manifest/package version mismatch");
  assert.ok(manifest.id?.trim() && manifest.name?.trim() && manifest.interfaces?.length, "Incomplete manifest");

  const ids = new Set();
  const interfaces = [];

  for (const role of manifest.interfaces) {
    const id = role.id?.trim();

    assert.ok(id && !ids.has(id), "Missing or duplicate interface id " + id);
    ids.add(id);

    const name = (role.className ?? role.export)?.trim();
    const file = checkSymbol(item, role.entry?.trim() ?? ".", name);
    interfaces.push({ id, name, file, kind: role.kind });
    checkSymbol(item, role.web?.entry ?? "./web/" + role.kind, role.web?.export ?? "default");

    if (role.web?.styles) packageEntry(item, role.web.styles);
  }

  for (const step of pkg.plaios?.setup ?? []) {
    for (const component of step.components ?? []) {
      assert.ok(ids.has(component.interface), "Unknown setup interface " + component.interface);
    }
  }

  return { id: manifest.id, interfaces };
}

const assets = {
  "@plaios/app-dynamic": [
    "openui-spec.json", "web/index.html", "web/public/plaios.svg", "web/src/main.tsx", "web/src/styles.css",
  ],
  "@plaios/voice-live": ["dist/src/worklet.js"],
  "@plaios/output-video": [
    "receiver/index.html", "receiver/manifest.webmanifest", "receiver/receiver.css",
    "receiver/receiver.js", "receiver/icon-192.png", "receiver/icon-512.png",
  ],
  "@plaios/action-ssh": ["macos/agent-os-remote", "macos/pair.sh", "macos/AgentOsRemoteApp.swift"],
};

export function verifyRelease(release, versions) {
  const errors = [];
  const ids = new Set();
  const { checkSymbol, program } = moduleChecker(release);

  for (const [name, item] of release) {
    try {
      const { pkg, root, files } = item;

      assert.equal(pkg.name, name);
      assert.equal(pkg.version, versions.get(name));
      assert.ok(!pkg.private, "Private package " + name);
      checkDependencies(pkg, versions);
      checkExports(pkg, files);

      for (const entry of Object.values(pkg.bin ?? {})) {
        const file = join(root, entry);

        assert.ok(statSync(file).mode & 0o111, "Non-executable bin " + entry);
        assert.ok(readFileSync(file, "utf8").startsWith("#!"), "Missing shebang in " + entry);
      }

      for (const file of assets[name] ?? []) {
        assert.ok(files.has(file) && statSync(join(root, file)).size, "Missing runtime asset " + file);
      }

      if (name === vendorName) {
        for (const [file] of vendorFiles) {
          assert.ok(files.has(file), "Missing vendor file " + file);
          verifyVendorFile(file, join(root, file));
        }
      }

      if (!item.plugin) {
        checkImports(release, item);
        continue;
      }

      const manifest = checkPlugin(item, checkSymbol);
      checkImports(release, item, pluginChecks(item, manifest.interfaces, program));

      assert.ok(!ids.has(manifest.id), "Duplicate manifest id " + manifest.id);
      ids.add(manifest.id);
      item.report.manifest = { id: manifest.id, interfaces: manifest.interfaces.map(({ id }) => id) };
    } catch (error) {
      errors.push(name + " — " + error.message);
    }
  }

  if (errors.length) {
    throw new Error(errors.join("\n"));
  }
}
