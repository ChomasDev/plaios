import { globSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { isSeq, parseDocument } from "yaml";

const testDirectories = ["test", "tests", "__tests__", "fixture", "fixtures", "__fixtures__"];
export const ignoredDirectories = ["node_modules", "dist", "vendor", ...testDirectories];

export function serviceName(kind) {
  return kind === "ai" ? "system2" : kind;
}

function strings(items) {
  return Array.isArray(items) ? items.filter((item) => typeof item === "string") : [];
}

function runtimeRole(directory, metadata, item) {
  const { kind, className, entry, export: name } = item;
  const config = Array.isArray(item.config) ? item.config : [];

  return {
    id: String(item.id ?? "").trim(),
    kind: String(kind).trim(),
    name: String(className ?? name ?? ".").trim(),
    file: sourceEntry(directory, metadata, String(entry ?? ".").trim()),
    required: strings(item.required).map(serviceName),
    optional: strings(item.optional).map(serviceName),
    environmentKeys: [...strings(item.environmentKeys), ...strings(config.map((field) => field?.env))],
    configKeys: strings(config.map((field) => field?.key)),
  };
}

export function isTestPath(path) {
  return path.split(sep).some((part) => testDirectories.includes(part)) ||
    /\.(test|spec)\./.test(basename(path));
}

export function describePlugin(directory, packageJson, source) {
  const metadata = JSON.parse(packageJson);
  const manifest = parseDocument(source);
  const roles = manifest.get("interfaces", true);

  if (!metadata.name) {
    throw new Error(`Expected a named package in ${directory}`);
  }

  // Keep malformed manifests in the workspace so ESLint can report their YAML locations.
  const interfaces = isSeq(roles) && !manifest.errors.length
    ? roles.toJSON().filter(Boolean).map((item) => runtimeRole(directory, metadata, item))
    : [];

  return {
    directory,
    id: String(manifest.get("id") ?? "").trim(),
    name: metadata.name,
    interfaces,
    imports: metadata.imports,
    devDependencies: metadata.devDependencies,
  };
}

export function readPlugins(root) {
  const manifests = globSync("{*,packages/*,packages/*/*}/agent-os.package.yaml", {
    cwd: root,
    exclude: (path) => ignoredDirectories.includes(basename(path)),
  });

  return manifests.map((path) => {
    const directory = resolve(root, dirname(path));

    return describePlugin(
      directory,
      readFileSync(join(directory, "package.json"), "utf8"),
      readFileSync(join(root, path), "utf8"),
    );
  }).sort((a, b) => b.directory.length - a.directory.length);
}

function conditionalTarget(value) {
  if (typeof value === "string") return value;

  if (!value || typeof value !== "object") return;

  return conditionalTarget(value.import) ?? conditionalTarget(value.browser) ??
    conditionalTarget(value.default);
}

export function packageTarget(mappings, key) {
  const direct = conditionalTarget(mappings?.[key]);

  if (direct) return direct;

  for (const [pattern, target] of Object.entries(mappings ?? {})) {
    const [prefix, suffix] = pattern.split("*");

    if (suffix === undefined || !key.startsWith(prefix) || !key.endsWith(suffix)) continue;

    const wildcard = key.slice(prefix.length, key.length - suffix.length);

    return conditionalTarget(target)?.replaceAll("*", wildcard);
  }

  if (key === ".") return conditionalTarget(mappings);
}

function sourceEntry(directory, metadata, entry) {
  const key = entry === "." ? "." : `./${entry.replace(/^\.\//, "")}`;
  const target = packageTarget(metadata.exports, key);
  const main = target ?? (key === "." ? metadata.main ?? "./src/index.js" : key);

  if (!main.startsWith("./") || !resolve(directory, main).startsWith(directory + sep)) return;

  // The workspace compiles src/foo.ts to dist/src/foo.js. Resolve against source before build.
  const source = sourceFile(main.replace(/^\.\/dist\//, "./"), join(directory, "package.json"));

  if (!source || /\.d\.[cm]?ts$/.test(source)) return;

  const file = realpathSync(source);
  const [folder, ...rest] = relative(directory, file).split(sep);

  if (rest.some((part) => ignoredDirectories.includes(part)) || isTestPath(basename(file))) return;

  if (folder === "src" || folder === "web") return file;
}

export function sourceFile(specifier, file) {
  return ts.resolveModuleName(
    specifier,
    file,
    { allowJs: true, moduleResolution: ts.ModuleResolutionKind.Node10 },
    ts.sys,
  ).resolvedModule?.resolvedFileName;
}

export function owner(plugins, file) {
  return plugins.find(({ directory }) => file === directory || file.startsWith(directory + sep));
}
