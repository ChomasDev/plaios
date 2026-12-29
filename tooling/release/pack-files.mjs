import {
  constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";

import { vendor, vendorFiles, vendorName, verifyVendorFile } from "./vendor-files.mjs";

export const root = resolve(import.meta.dirname, "../..");

export function releasePath(argument) {
  const path = resolve(root, argument ?? ".");
  const [base, ...parts] = relative(root, path).split(sep);

  if (![".agent-os", "artifacts"].includes(base) || !parts.length) {
    throw new Error("Specify a new directory below .agent-os/ or artifacts/.");
  }

  let existing = path;

  while (!existsSync(existing)) existing = dirname(existing);

  if (realpathSync(existing) !== existing) {
    throw new Error("Staging cannot follow symbolic links.");
  }

  return path;
}

const excluded = /^(?:\.|node_modules$|__?(?:tests?|fixtures?)__?$|tests?$|fixtures?$|testSupport$|private$|uploads?$|logs?$|coverage$|screenshots?$|backups?$|cache$)/i;
const rootFiles = new Set([
  "package.json", "agent-os.package.yaml", "README.md", "LICENSE", "LICENSE.md",
  "ADMIN-ACCESS.md", "COMPATIBILITY.md", "PROTOCOL.md", "components.json", "openui-spec.json",
]);
const voiceAssets = new Set([
  "web/src/features/voice/orb/manrope.woff2",
  "web/src/features/voice/orb/outfit.woff2",
  "web/src/features/voice/orb/orb.webp",
  "web/src/features/voice/orb/OFL.txt",
]);

export function allowedFile(name, file) {
  if (file.split("/").some((part) => !part || excluded.test(part))) return false;

  if (/[\\\x00-\x1f]|\.(?:spec|test)\./i.test(file)) return false;

  if (rootFiles.has(file)) return true;

  if (file === "bin/plaios-app.mjs") return name === "@plaios/app-dynamic";

  if (file === "bin/plaios.mjs") return name === "@plaios/package-manager";

  if (name === "@plaios/app-dynamic" && ["PLUGIN-BOUNDARY.md", "PLUGIN-PORTS.md"].includes(file)) return true;

  if (name === "@plaios/app-dynamic" && voiceAssets.has(file)) return true;

  if (file.startsWith(vendor)) return name === vendorName && vendorFiles.has(file);

  if (name === "@plaios/output-video" && /^receiver\/(?:index\.html|manifest\.webmanifest|receiver\.(?:js|css)|icon-(?:192|512)\.png|README\.md)$/.test(file)) return true;

  if (name === "@plaios/action-ssh" && /^macos\/(?:agent-os-remote|AgentOsRemoteApp\.swift|(?:pair|build)\.sh|README\.md)$/.test(file)) return true;

  if (name === "@plaios/app-dynamic" && file.startsWith("dist/web/")) return false;

  if (file.startsWith("dist/landing/")) return false;

  return /^dist\/.+\.(?:[cm]?js|d\.[cm]?ts)(?:\.map)?$/.test(file) ||
    /^(?:src|web)\/.+\.(?:[cm]?[jt]sx?|css|html|svg)$/.test(file) ||
    /^guide\/.+\.md$/.test(file);
}

export function copyPackage({ name, path, metadata }, destination) {
  function copy(file) {
    const source = join(path, file);
    const stat = lstatSync(source, { throwIfNoEntry: false });

    if (!stat || stat.isSymbolicLink()) return;

    if (stat.isDirectory()) {
      for (const child of readdirSync(source)) {
        if (!excluded.test(child)) copy(file + "/" + child);
      }

      return;
    }

    if (!stat.isFile() || !allowedFile(name, file)) return;

    if (file.startsWith(vendor)) verifyVendorFile(file, source);

    const target = join(destination, file);

    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target, constants.COPYFILE_EXCL);

    const bytes = readFileSync(target);
    const privateKey = bytes.includes("PRIVATE KEY-----") &&
      /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----(?:\r?\n|\\n)/.test(bytes.toString("utf8"));

    if (bytes.includes(root) || bytes.includes(homedir() + sep) || privateKey) {
      throw new Error(name + " contains a local path or private key marker in " + file);
    }
  }

  for (const file of new Set(["package.json", "README.md", "LICENSE", "LICENSE.md", ...metadata.files])) {
    if (!/^[\w.-]+(?:\/[\w.-]+)*$/.test(file) || file.split("/").some((part) => excluded.test(part))) {
      throw new Error(name + " has an unsupported files entry");
    }

    const source = join(path, file);

    if (existsSync(source) && realpathSync(source) !== source) {
      throw new Error(name + " has a symlink in its files declaration");
    }

    copy(file);
  }
}
