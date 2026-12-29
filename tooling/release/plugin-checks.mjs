import assert from "node:assert/strict";
import { join } from "node:path";
import parser from "@typescript-eslint/parser";
import { ESLint, Linter } from "eslint";

import plaios, { runtimeRules } from "../eslint-plaios/index.mjs";
import { root } from "./pack-files.mjs";

/** Use the workspace config even if a generated plugin ships a config of its own. */
export async function checkSources(projects) {
  const eslint = new ESLint({ cwd: root, overrideConfigFile: join(root, "eslint.config.mjs") });
  const results = await eslint.lintFiles(["."]);
  const failures = results.filter((result) => result.errorCount || result.warningCount);

  if (failures.length) {
    const formatter = await eslint.loadFormatter("stylish");

    throw new Error(await formatter.format(failures));
  }

  const checked = new Set(results.map((result) => result.filePath));

  for (const project of projects.filter((item) => item.plugin)) {
    for (const name of ["package.json", "agent-os.package.yaml"]) {
      assert.ok(checked.has(join(project.path, name)), "ESLint missed " + project.name + "/" + name);
    }
  }
}

/** Check shipped code without executing it or loading a config from the archive. */
export function pluginChecks({ root: directory, pkg, files }, interfaces = [], program) {
  const linter = new Linter({ cwd: directory });
  const plugin = {
    directory,
    name: pkg.name,
    imports: pkg.imports,
    devDependencies: pkg.devDependencies,
    interfaces,
    releaseFiles: files,
  };
  const shared = {
    plugins: { plaios },
    settings: { plaios: [plugin] },
    linterOptions: { noInlineConfig: true },
  };

  function check(filename, source, config) {
    const messages = linter.verify(source, config, { filename: join(directory, filename) });

    if (messages.length) {
      const issues = messages.map(({ line, ruleId, message }) =>
        [filename, line, ruleId, message].filter(Boolean).join(" "),
      );

      throw new Error(issues.join("\n"));
    }
  }

  check("package.json", JSON.stringify(pkg), {
    ...shared,
    files: ["package.json"],
    processor: "plaios/package-json",
    rules: { "plaios/no-plugin-dependencies": "error" },
  });

  const script = {
    ...shared,
    languageOptions: {
      parser,
      globals: { setTimeout: "readonly", setInterval: "readonly" },
      parserOptions: program ? { programs: [program] } : {},
    },
    rules: runtimeRules,
  };

  return (filename, source) => check(filename, source, script);
}
