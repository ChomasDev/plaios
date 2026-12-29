import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";
import { ESLint } from "eslint";
import { getPluginKindConfig, PLUGIN_KINDS } from "../../../package-manager/src/plugin-kinds.ts";
import config from "../../../eslint.config.mjs";
import { describePlugin } from "../workspace.mjs";

async function loadTemplates() {
  // Run the CLI's actual sources even before the package manager has been built.
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith("/package-manager/src/templates.ts") && specifier === "./plugin-kinds.js") {
        return next("./plugin-kinds.ts", context);
      }

      return next(specifier, context);
    },
  });

  try {
    return await import("../../../package-manager/src/templates.ts");
  } finally {
    hook.deregister();
  }
}

test("all CLI plugin templates lint together under packages before build", async (t) => {
  const templates = await loadTemplates();
  const cwd = resolve(import.meta.dirname, "../fixtures");
  const directory = mkdtempSync(join(cwd, "packages/cli-"));

  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const roles = PLUGIN_KINDS.map((kind) => ({
    kind,
    className: "Example" + getPluginKindConfig(kind).classSuffix,
    name: "example",
    pascalName: "Example",
    snakeName: "example",
    packageName: "@plaios/example",
  }));
  const manifest = templates.renderManifest(roles);
  const metadata = templates.renderPackageJson(roles[0], PLUGIN_KINDS);

  mkdirSync(join(directory, "src"));
  writeFileSync(join(directory, "src/index.ts"), templates.renderIndex(PLUGIN_KINDS));

  for (const role of roles) {
    const web = join(directory, "web", role.kind);

    mkdirSync(web, { recursive: true });
    writeFileSync(join(web, "index.tsx"), templates.renderWeb(role));
    writeFileSync(join(directory, "src", role.kind + ".ts"), templates.renderSource(role));
  }

  const project = join(directory, "tsconfig.json");
  const plugin = describePlugin(directory, metadata, manifest);

  writeFileSync(project, JSON.stringify({
    extends: "../../tsconfig.json",
    include: ["../../../../../core/src", "src", "web"],
  }));

  const eslint = new ESLint({
    cwd,
    overrideConfigFile: true,
    overrideConfig: [
      ...config,
      {
        settings: { plaios: [plugin] },
        languageOptions: { parserOptions: { project } },
      },
    ],
  });

  const results = [
    ...await eslint.lintFiles([join(directory, "src"), join(directory, "web")]),
    ...await eslint.lintText(metadata, { filePath: join(directory, "package.json") }),
    ...await eslint.lintText(manifest, { filePath: join(directory, "agent-os.package.yaml") }),
  ];

  assert.equal(plugin.interfaces.length, PLUGIN_KINDS.length);
  assert.equal(results.length, PLUGIN_KINDS.length * 2 + 3);
  assert.deepEqual(results.flatMap(({ messages }) => messages), []);
});
