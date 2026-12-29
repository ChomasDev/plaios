import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

import { GUIDE } from "../dist/src/index.js";

const examples = GUIDE.flatMap(({ id, markdown }) =>
  [...markdown.matchAll(/^```(\w+) (.+)\n([\s\S]*?)\n```$/gm)].map(([, language, title, source]) =>
    ({ id, language, title, source }),
  ),
);

function sample(id, language) {
  return examples.find((example) => example.id === id && example.language === language).source;
}

// Compile both directions so an added optional method or a missing option fails the guide build.
function domainExamples() {
  const snippets = examples.filter(({ title }) => title === "@plaios/core/domain");
  const source = snippets.map(({ source }) => source).join("\n");
  const names = [...source.matchAll(/^export (?:type|interface) (\w+)/gm)].map(([, name]) => name);
  const checks = names.map((name) =>
    `type Check${name} = Assert<Matches<${name}, Domain.${name}>>;`,
  );

  for (const name of ["CapabilityCatalog", "MainDirectory", "CanvasContributor", "CanvasDirectory", "MemoryAssociation", "MemoryIndex",
    "AttachmentReader", "AssetLibrary", "AssetLibraryProvider", "AssetJobs", "ArtifactPublisher"]) {
    assert.ok(names.includes(name), name);
  }

  return `import type * as Domain from "@plaios/core/domain";
import type {
  AdditionalOrchestrationOutput, AgentLoopEventHandler, AIProvider, CapabilityManifest,
  Database, InputAttachment, InputChannel, MemoryEntry, MemoryProposal,
  OrchestratorOptions, OutputChannel, SystemAnswers, SystemAskOptions, SystemQuestions,
  UIComponentSpec,
} from "@plaios/core/domain";

${source}

const exampleSuggestion: Domain.CanvasSuggestion = ${sample("canvas", "json")};

type Assert<T extends true> = T;
type Matches<A, B> = [A, keyof A] extends [B, keyof B]
  ? [B, keyof B] extends [A, keyof A] ? true : false
  : false;
${checks.join("\n")}
`;
}

test("all JSON and YAML examples parse, including the fixed mission input", () => {
  for (const { language, source } of examples) {
    if (language === "json") JSON.parse(source);

    if (language === "yaml") parse(source);
  }

  const [step] = JSON.parse(sample("missions", "json")).steps;
  assert.equal(step.capabilityId, "lists.manage");
  assert.deepEqual(JSON.parse(step.inputJson), { action: "show", listName: "Shopping", items: null });
  assert.equal(step.path, "open.length");
  assert.equal(step.equals, 0);
});

test("the machine checklist agrees with the manifest, chapter ids and release commands", () => {
  const plan = JSON.parse(sample("generator", "json"));
  const manifest = parse(sample("anatomy", "yaml"));

  assert.equal(plan.publish, false);
  assert.equal(plan.package, "@plaios/" + manifest.id);

  for (const id of plan.read) {
    assert.ok(GUIDE.some((chapter) => chapter.id === id), id);
  }

  for (const { implements: contract, ...role } of plan.interfaces) {
    const item = manifest.interfaces.find(({ id }) => id === role.id);
    assert.equal(contract, "Capability");

    for (const [key, value] of Object.entries(role)) {
      assert.deepEqual(item[key], value, key);
    }
  }

  assert.deepEqual(plan.checks, sample("ship", "bash").split("\n"));

  for (const command of plan.checks) {
    assert.doesNotMatch(command, /--if-present|--no-|--ignore|--skip|[;&|]/);
  }

  for (const command of ["lint", "test:lint", "typecheck", "build", "test", "pack"]) {
    assert.ok(plan.checks.some((line) => line.split(" ").includes(command)), command);
  }
});

test("domain contracts match, complete examples compile and the quickstart passes its public entry test", (t) => {
  const cwd = mkdtempSync(join(import.meta.dirname, "guide-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));

  for (const name of ["src", "test", "web/action"]) {
    mkdirSync(join(cwd, name), { recursive: true });
  }

  for (const { title, source } of examples) {
    if (!/^(src|web\/action)\/[a-z-]+\.tsx?$/.test(title)) continue;

    writeFileSync(join(cwd, title), source, { flag: "wx" });
  }

  writeFileSync(join(cwd, "package.json"), sample("anatomy", "json"));
  writeFileSync(join(cwd, "src/domain.ts"), domainExamples(), { flag: "wx" });
  writeFileSync(join(cwd, "src/index.ts"), 'export * from "./action.js";');
  writeFileSync(join(cwd, "test/action.test.mjs"), sample("quickstart", "js"));
  writeFileSync(join(cwd, "tsconfig.json"), JSON.stringify({
    extends: "../../tsconfig.json",
    compilerOptions: { rootDir: ".", outDir: "dist" },
    include: ["src", "web"],
  }));

  const typescript = dirname(fileURLToPath(import.meta.resolve("typescript/package.json")));
  execFileSync(process.execPath, [join(typescript, "bin/tsc"), "-p", "tsconfig.json"], { cwd, stdio: "inherit" });

  // Node skips nested test runners that inherit the parent test context.
  const report = execFileSync(process.execPath, ["--test", "--test-reporter=tap", "test/action.test.mjs"], {
    cwd,
    env: {},
    encoding: "utf8",
  });

  assert.match(report, /^ok 1 - converts a reading/m);
  assert.match(report, /^# pass 1$/m);
});
