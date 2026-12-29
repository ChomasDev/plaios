import { relative, sep } from "node:path";
import parser from "@typescript-eslint/parser";
import plaios, { runtimeRules } from "./tooling/eslint-plaios/index.mjs";
import { manifestParser } from "./tooling/eslint-plaios/manifest.mjs";
import { ignoredDirectories, readPlugins } from "./tooling/eslint-plaios/workspace.mjs";

const plugins = readPlugins(import.meta.dirname);
const topLevel = plugins
  .map(({ directory }) => relative(import.meta.dirname, directory))
  .filter((name) => !name.includes(sep));
const roots = ["packages/*", "packages/*/*", ...topLevel];
const sources = roots.map((root) => `${root}/{src,web,receiver}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`);
const shared = {
  linterOptions: { noInlineConfig: true },
  settings: { plaios: plugins },
  plugins: { plaios },
};

export default [
  {
    ignores: [
      "**/*.{js,mjs,cjs}",
      ...sources.map((pattern) => "!" + pattern),
      `**/{${ignoredDirectories.join(",")}}/**`,
      "**/*.{test,spec}.*",
      "**/*.d.{ts,mts,cts}",
    ],
  },
  {
    ...shared,
    files: roots.map((root) => `${root}/agent-os.package.yaml`),
    languageOptions: { parser: manifestParser },
    rules: { "plaios/valid-manifest": "error" },
  },
  {
    ...shared,
    files: roots.map((root) => `${root}/package.json`),
    processor: "plaios/package-json",
    rules: {
      "plaios/no-plugin-dependencies": "error",
      "plaios/require-contract": "error",
    },
  },
  {
    ...shared,
    files: ["microfrontend/src/**/*.{ts,tsx}"],
    languageOptions: { parser },
    rules: { "plaios/host-bridge": "error" },
  },
  {
    ...shared,
    files: sources,
    languageOptions: {
      parser,
      globals: { setTimeout: "readonly", setInterval: "readonly" },
      parserOptions: {
        project: "./tooling/eslint-plaios/tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      ...runtimeRules,
      "plaios/require-contract": "error",
      "plaios/no-plugin-lookups": "error",
      "plaios/service-contracts": "error",
    },
  },
];
