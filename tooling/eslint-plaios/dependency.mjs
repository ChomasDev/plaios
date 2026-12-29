import { existsSync, realpathSync } from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { reservedDependency } from "../../app-dynamic/src/plugin-boundary/package-policy.ts";
import { vendor, vendorFiles, vendorName } from "../release/vendor-files.mjs";
import { ignoredDirectories, isTestPath, owner, packageTarget, sourceFile } from "./workspace.mjs";

export const dependencyMessages = {
  concrete: "Do not depend on {{target}} from {{plugin}}. Use a shared contract and let the host supply the implementation.",
  unchecked: "Keep executable imports in checked sources. Do not import build scripts or ignored code.",
  outside: "Use a local path inside {{plugin}} or import a shared library by package name.",
};

// A source import may refer to a .js file that only exists after compilation.
function physicalPath(path) {
  let existing = path;

  while (!existsSync(existing) && existing !== dirname(existing)) {
    existing = dirname(existing);
  }

  return realpathSync(existing) + path.slice(existing.length);
}

function installedPlugin(name, directory) {
  for (let base = directory; base !== dirname(base); base = dirname(base)) {
    const installed = join(base, "node_modules", name);

    if (existsSync(installed)) {
      return existsSync(join(installed, "agent-os.package.yaml"));
    }
  }

  return false;
}

export function dependencyTarget(version) {
  if (typeof version !== "string") return;

  if (/^(link|file|workspace):[./]/.test(version)) {
    return version.replace(/^[^:]+:/, "");
  }

  if (version.startsWith(".") || version.startsWith("/")) return version;

  return /^(?:workspace|npm):((?:@[^/]+\/)?[\w.-]+)(?:@|$)/.exec(version)?.[1];
}

function checkedPath(plugin, local, metadata) {
  const [folder, ...parts] = local.split(sep);

  if (folder === "vendor") {
    const path = [folder, ...parts].join("/");

    return plugin.name === vendorName && (vendorFiles.has(path) || (metadata && path === vendor + "*"));
  }

  if (parts.some((part) => ignoredDirectories.includes(part))) return false;

  // Only release verification has an inventory of extracted files. Source may never import dist.
  if (folder === "dist") return metadata || plugin.releaseFiles?.has(local.split(sep).join("/")) === true;

  if (local === "package.json") return true;

  return ["src", "web", "receiver"].includes(folder);
}

export function checkDependency(context, plugin, node, request) {
  const plugins = context.settings.plaios;
  const report = (messageId, target) => context.report({
    node,
    messageId,
    data: { plugin: plugin.name, target },
  });

  const mapped = request.startsWith("#");
  const value = mapped ? packageTarget(plugin.imports, request) : request;

  if (mapped && request.split("/").includes("..")) return report("outside");

  if (!value || value.startsWith("#") || /[%\\]|^(?!node:)[a-z][a-z0-9+.-]*:|^\//i.test(value)) {
    return report("outside");
  }

  const specifier = value.split(/[?#]/, 1)[0];

  if (specifier.startsWith(".")) {
    const base = mapped ? join(plugin.directory, "package.json") : context.filename;
    const path = resolve(dirname(base), specifier);
    const target = owner(plugins, path);

    if (target && target !== plugin) return report("concrete", target.name);

    if (target !== plugin) return report("outside");

    const source = sourceFile(specifier, base);

    for (const candidate of source && source !== path ? [source, path] : [path]) {
      const actual = physicalPath(candidate);
      const original = owner(plugins, actual);
      const local = relative(plugin.directory, actual);

      if (original && original !== plugin) return report("concrete", original.name);

      if (!original || local.split(sep).includes("node_modules") || isTestPath(local)) {
        return report("outside");
      }

      if (!checkedPath(plugin, local, context.filename === join(plugin.directory, "package.json"))) {
        return report("unchecked");
      }
    }

    return;
  }

  if (specifier.split("/").some((segment) => segment === ".." || segment === ".")) {
    return report("outside");
  }

  const name = specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");

  if (!name || isBuiltin(specifier) || name === plugin.name) return;

  const alias = dependencyTarget(plugin.devDependencies?.[name] ?? "");
  const localAlias = alias?.startsWith(".") && resolve(plugin.directory, alias);

  if (localAlias && owner(plugins, physicalPath(localAlias)) !== plugin) return report("outside");

  if (reservedDependency(name)) return report("concrete", name);

  if (alias && reservedDependency(alias)) return report("concrete", alias);

  const target = plugins.find((other) => other.name === name || other.name === alias);

  if (target || installedPlugin(name, plugin.directory)) {
    report("concrete", target?.name ?? name);
  }
}
