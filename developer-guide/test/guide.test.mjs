import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { parse } from "yaml";

import { DeveloperGuideCapability, GUIDE } from "../dist/src/index.js";
import { EDGES, KIND_INFO, NODES } from "../dist/web/action/diagram-model.js";
import { openSection } from "../dist/web/action/markdown.js";

const guide = new DeveloperGuideCapability();
const root = join(import.meta.dirname, "..");
const workspace = join(root, "..");
const read = (file) => readFileSync(file, "utf8");
const chapter = (id) => GUIDE.find((item) => item.id === id).markdown;

test("the index and reader expose every Markdown chapter and valid link", async () => {
  const contents = await guide.execute({ chapter: null });
  const files = readdirSync(join(root, "guide")).filter((file) => file.endsWith(".md"));
  const ids = new Set(GUIDE.map((chapter) => chapter.id));

  assert.equal(contents.success, true);
  assert.equal(ids.size, files.length);
  assert.equal(ids.size, GUIDE.length);
  assert.deepEqual(contents.data.chapters.map(({ id }) => id), [...ids]);
  assert.equal(contents.data.chapters[0].id, "generator");
  assert.match(guide.docs(), /"chapter":"generator"/);

  for (const chapter of GUIDE) {
    const result = await guide.execute({ chapter: chapter.id });

    assert.equal(result.success, true, chapter.id);
    assert.ok(result.data.summary.endsWith(chapter.markdown), chapter.id);
    assert.ok(chapter.markdown.length > 400, chapter.id);

    for (const [, target] of chapter.markdown.matchAll(/\]\(#([^)]+)\)/g)) {
      assert.ok(ids.has(target) || target === "dg-map-title", `${chapter.id} links to missing #${target}`);
    }
  }
});

test("each UI kind has exactly one connected map node and one readable chapter", async () => {
  const kinds = Object.keys(KIND_INFO).sort();
  const contents = await guide.execute({ chapter: null });

  assert.equal(kinds.length, 14);
  assert.deepEqual(NODES.map(({ kind }) => kind).sort(), kinds);
  assert.deepEqual(GUIDE.flatMap((chapter) => chapter.kinds ?? []).sort(), kinds);

  for (const { from, to } of EDGES) {
    assert.ok(kinds.includes(from) && kinds.includes(to), `${from} to ${to}`);
  }

  for (const kind of kinds) {
    assert.ok(EDGES.some(({ from, to }) => from === kind || to === kind), kind);

    const chapter = contents.data.chapters.find((item) => item.kinds?.includes(kind));
    const byId = await guide.execute({ chapter: chapter.id });
    const byKind = await guide.execute({ chapter: ` ${kind} ` });

    assert.equal(byKind.success, true);
    assert.deepEqual(byKind, byId);
  }
});

test("bad input and unknown chapters produce non-retryable failures", async () => {
  for (const input of [null, {}, { chapter: 42 }, { chapter: "events", ownerId: "other" }]) {
    const result = await guide.execute(input);

    assert.equal(result.error.code, "INVALID_INPUT");
    assert.equal(result.error.retryable, false);
  }

  const missing = await guide.execute({ chapter: "nope" });
  assert.equal(missing.error.code, "UNKNOWN_CHAPTER");
  assert.match(missing.error.message, /generator/);
  assert.deepEqual(guide.uiComponents(), []);
});

test("in-page navigation preserves the host route and honors reduced motion", (t) => {
  const calls = [];
  const section = {
    focus: (options) => calls.push(options),
    scrollIntoView: (options) => calls.push(options),
  };

  globalThis.document = { getElementById: (id) => id === "approvals" && section };
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });

  openSection("unknown");
  openSection("approvals");

  assert.deepEqual(calls, [{ preventScroll: true }, { behavior: "instant", block: "start" }]);
});

test("the plugin index covers the public interface ids of workspace packages", () => {
  const index = GUIDE.find(({ id }) => id === "plugins").markdown.split("\n");
  const manifests = globSync("{packages/*,packages/*/*}/agent-os.package.yaml", {
    cwd: join(root, ".."),
  });

  const rows = index.filter((line) => line.startsWith("| `@plaios/"));
  assert.equal(rows.length, manifests.length + 1);

  for (const path of ["developer-guide/agent-os.package.yaml", ...manifests]) {
    const directory = dirname(join(root, "..", path));
    const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
    const manifest = parse(readFileSync(join(directory, "agent-os.package.yaml"), "utf8"));
    const row = index.find((line) => line.startsWith("| `" + pkg.name + "` |"));

    assert.ok(row, pkg.name);

    const ids = [...row.split("|")[2].matchAll(/`([^`]+)`/g)].map(([, id]) => id);
    assert.deepEqual(ids.sort(), manifest.interfaces.map(({ id }) => id).sort(), pkg.name);
  }

  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const manifest = parse(readFileSync(join(root, "agent-os.package.yaml"), "utf8"));
  assert.equal(pkg.version, manifest.version);
});

test("the authoring skill starts from the generator, links each role and runs its exact checks", () => {
  const skillFile = join(workspace, ".claude/skills/create-plaios-plugin/SKILL.md");
  const skill = read(skillFile);
  const generator = chapter("generator");
  const plan = JSON.parse(generator.match(/```json generator checklist\n([\s\S]*?)\n```/)[1]);
  const commands = skill.match(/```bash\n([\s\S]*?)\n```/)[1].split("\n");

  assert.equal(skill.match(/\]\(([^)]+)\)/)[1], "../../../developer-guide/guide/00-generator.md");
  assert.deepEqual(commands, plan.checks);
  assert.match(skill, /"publish": false/);
  assert.doesNotMatch(skill, /(?:npm|pnpm) (?:adduser|publish)|--no-git-checks|--if-present|minimumReleaseAgeExclude|eslint-disable/);

  for (const file of [skillFile, join(root, "README.md")]) {
    for (const [, target] of read(file).matchAll(/\]\(([^)#]+\.md)\)/g)) {
      const source = read(join(dirname(file), target));
      const id = source.match(/^id: (.+)$/m)?.[1];
      assert.ok(GUIDE.some((item) => item.id === id), target);
    }
  }

  const rows = [...skill.matchAll(/^\| `(\w+)` \| \[(\w+)\]\(([^)]+)\)/gm)];
  assert.deepEqual(rows.map(([, kind]) => kind).sort(), Object.keys(KIND_INFO).sort());

  for (const [, kind, contract, target] of rows) {
    const source = read(join(dirname(skillFile), target));
    const id = source.match(/^id: (.+)$/m)[1];
    assert.ok(GUIDE.find((item) => item.id === id).kinds.includes(kind), target);
    assert.ok(chapter("anatomy").includes(`| [${kind}](#${id}) | \`${contract}\` |`), contract);
  }
});

test("Canvas examples, voice services and public audio imports agree with the workspace manifests", () => {
  const manifest = (name) => parse(read(join(workspace, "packages", name, "agent-os.package.yaml")));
  const metadata = (name) => JSON.parse(read(join(workspace, "packages", name, "package.json")));

  for (const name of ["cronjob", "memory-graph"]) {
    const widget = manifest(name).interfaces.find(({ web }) => web?.canvas);
    const row = chapter("canvas").split("\n").find((line) => line.includes("`" + widget.id + "`"));
    assert.ok(row.includes("canvas: " + widget.web.canvas), widget.id);
  }

  for (const name of ["voice-live", "voice-echo", "output-video"]) {
    for (const item of manifest(name).interfaces) {
      const row = chapter("voice").split("\n").find((line) => line.startsWith("| `" + item.id + "`"));
      assert.ok(row, item.id);
      for (const key of ["required", "optional"]) {
        const label = key === "required" ? "Requires" : "Optional";
        const field = row.split(label + " ")[1].split(".")[0];
        const services = [...field.matchAll(/`(\w+)`/g)].map(([, value]) => value);
        assert.deepEqual(services.sort(), [...item[key]].sort(), item.id);
      }
    }
  }

  const audio = metadata("voice-profile");
  assert.equal(existsSync(join(workspace, "packages/voice-profile/agent-os.package.yaml")), false);
  for (const subpath of Object.keys(audio.exports)) {
    const specifier = audio.name + subpath.slice(1);
    assert.ok(chapter("voice").includes(specifier), specifier);
    assert.ok(chapter("boundaries").includes(specifier), specifier);
  }

  for (const name of ["voice-live", "voice-echo"]) {
    const { dependencies } = metadata(name);
    assert.ok(dependencies[audio.name], name);
    for (const plugin of ["voice-live", "voice-echo", "output-video"]) {
      assert.equal(dependencies["@plaios/" + plugin], undefined, name);
    }
  }
});
