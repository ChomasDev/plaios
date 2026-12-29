import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { parseDynamicAppConfig } from "@plaios/app-dynamic";
import {
  AI_CHOICES,
  BUILT_IN,
  CHANNELS,
  DATABASES,
  ENVIRONMENTS,
  TOOLS,
  addEnvPlaceholders,
  buildOnboardingConfig,
  declaredFeatures,
  discoverCatalog,
  discoverWorkspaceFeatures,
  mergeCatalog,
  mergeEnv,
  registryPackages,
} from "../src/onboard.js";

test("builds a config with the base graph plus the picked features", () => {
  const config = buildOnboardingConfig("http://localhost:4873", [AI_CHOICES[0]!, ENVIRONMENTS[0]!, DATABASES[0]!, TOOLS[0]!]);
  const ids = config.components.map((component) => component.instanceId);
  assert.ok(ids.includes("agent:agent-loop"));
  assert.ok(ids.includes("ai:codex"));
  assert.ok(ids.includes("action:perplexity-search"));
  assert.ok(ids.includes("database:main"));
  assert.ok(ids.includes("env:env-node:3"));
  assert.equal(new Set(ids).size, ids.length);
});

test("merges env values in place and appends new ones", () => {
  assert.equal(
    mergeEnv("# keys\nA=old\nB=keep\n\n", { A: "new", C: "with space" }),
    '# keys\nA=new\nB=keep\nC="with space"\n',
  );
  assert.equal(mergeEnv("", { A: "1" }), "A=1\n");
});

test("adds commented placeholders only for keys the .env does not mention", () => {
  assert.equal(
    addEnvPlaceholders("A=1\n# B=\n", ["A", "B", "C"]),
    "A=1\n# B=\n# Set up later:\n# C=\n",
  );
  assert.equal(addEnvPlaceholders("A=1", []), "A=1");
  assert.equal(addEnvPlaceholders("", ["C"]), "# Set up later:\n# C=\n");
});

test("every feature instance id is unique", () => {
  const ids = [...AI_CHOICES.slice(0, 1), ...ENVIRONMENTS, ...DATABASES, ...CHANNELS, ...TOOLS].flatMap((feature) => feature.components.map((c) => c.instanceId));
  assert.equal(new Set(ids).size, ids.length);
});

test("reads setup entries a package declares and skips malformed ones", () => {
  const features = declaredFeatures("@acme/mail", {
    plaios: { setup: [
      { step: "channel", label: "Email", components: [{ interface: "mail.input", instanceId: "input:mail" }], secrets: [{ env: "MAIL_PASSWORD", question: "Password", secret: true }] },
      { step: "channel", label: "Bad env", components: [{ interface: "mail.input", instanceId: "input:mail" }], secrets: [{ env: "X=1\nY", question: "?" }] },
      { step: "nope", label: "Bad step", components: [{ interface: "a", instanceId: "b" }] },
      { step: "tool", label: "No components", components: [] },
    ] },
  });
  assert.equal(features?.length, 1);
  assert.equal(features![0]!.components[0]!.package, "@acme/mail");
  assert.equal(features![0]!.secrets![0]!.secret, true);
  assert.equal(declaredFeatures("@acme/mail", { name: "@acme/mail" }), undefined);
});

test("a package's own entries replace its built-in ones and new packages are added", () => {
  const claude = declaredFeatures("@plaios/claude-code", { plaios: { setup: [{ step: "ai", label: "Claude", components: [{ interface: "claude-code.ai", instanceId: "ai:claude-code" }] }] } })!;
  const mail = declaredFeatures("@acme/mail", { plaios: { setup: [{ step: "channel", label: "Email", components: [{ interface: "mail.input", instanceId: "input:mail" }] }] } })!;
  const catalog = mergeCatalog(new Map([["@plaios/claude-code", claude], ["@acme/mail", mail]]));
  assert.deepEqual(catalog.ai.map((feature) => feature.label), [AI_CHOICES[0]!.label, AI_CHOICES[1]!.label, "Claude"]);
  assert.equal(catalog.channel.length, CHANNELS.length + 1);
  assert.deepEqual(mergeCatalog(new Map()), BUILT_IN);
});

test("malformed declarations cannot redirect installation or downgrade secret prompts", () => {
  const component = { interface: "guard.approvals", instanceId: "approvals:main" };
  const entry = { step: "tool", label: "Guard", components: [component] };
  const metadata = { plaios: { setup: [
    { ...entry, components: [{ ...component, interface: "" }] },
    { ...entry, components: [{ ...component, instanceId: " approvals:main" }] },
    { ...entry, secrets: [{ env: "KEY", question: "Key", secret: "true" }] },
    { ...entry, components: [{ ...component, package: "other", version: "link:../other" }] },
  ] } };

  assert.equal(declaredFeatures("../guard", metadata), undefined);
  const features = declaredFeatures("@acme/guard", metadata)!;

  assert.equal(features.length, 1);
  assert.equal(features[0]!.components[0]!.package, "@acme/guard");
  assert.equal(features[0]!.components[0]!.version, "latest");
});

test("create and setup keep local providers together without requiring a registry copy", async (t) => {
  const root = await mkdtemp(join(import.meta.dirname, "workspace-"));
  t.after(() => rm(root, { recursive: true, force: true }));

  await mkdir(join(root, "core"));
  await writeFile(join(root, "core/package.json"), "{}");
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages: ['packages/*', 'packages/*/*']");

  const cli = resolve(import.meta.dirname, "../src/cli.js");
  execFileSync(process.execPath, [
    cli, "create", "events,context,approvals", "guard", "--yes",
  ], { cwd: root });
  execFileSync(process.execPath, [cli, "create", "-k", "context", "123", "--yes"], { cwd: root });

  await mkdir(join(root, "packages/team"));
  await rename(join(root, "packages/123"), join(root, "packages/team/notes"));
  await mkdir(join(root, "packages/broken"));
  await writeFile(join(root, "packages/broken/agent-os.package.yaml"), "");
  await writeFile(join(root, "packages/broken/package.json"), "{");

  const configRoot = join(root, "configs");
  const workspace = await discoverWorkspaceFeatures(configRoot);
  const offline = mergeCatalog(workspace);
  const guard = offline.tool.find((feature) => feature.label === "Guard")!;
  const notes = offline.tool.find((feature) => feature.label === "Plugin123")!;

  assert.equal(workspace.size, 2);
  assert.deepEqual(guard.components.map((item) => item.interface), [
    "guard.events",
    "guard.context",
    "guard.approvals",
  ]);
  assert.deepEqual(guard.components.map((item) => item.instanceId), [
    "events:main",
    "context:guard",
    "approvals:main",
  ]);
  assert.equal(notes.components[0]?.version, "link:../../../packages/team/notes");

  const registry = "https://registry.example.com";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL) => {
    calls.push(String(url));

    if (calls.length === 1) {
      return Response.json({ objects: [
        { package: { name: "@plaios/guard" } },
        { package: { name: "@other/search" } },
      ] });
    }

    return Response.json({
      "dist-tags": { latest: "1.0.0" },
      versions: {
        "1.0.0": {
          plaios: { setup: [{
            step: "tool",
            label: "Search",
            components: [{ interface: "search.action", instanceId: "action:search" }],
          }] },
        },
      },
    });
  });

  const catalog = await discoverCatalog(registry, workspace);
  const search = catalog.tool.find((feature) => feature.label === "Search")!;
  const config = buildOnboardingConfig(registry, [guard, notes, search]);
  const loaded = parseDynamicAppConfig(JSON.stringify(config));

  assert.equal(calls.length, 2);
  assert.equal(calls[1], `${registry}/@other%2Fsearch`);
  assert.equal(catalog.tool.filter((feature) => feature.label === "Guard").length, 1);
  assert.deepEqual(registryPackages([...guard.components, ...search.components]), ["@other/search"]);

  const linked = loaded.components.filter((item) => item.package === "@plaios/guard");
  assert.equal(linked.length, 3);
  assert.ok(linked.every((component) => component.version === "link:../../../packages/guard"));

  assert.throws(() => buildOnboardingConfig(registry, [guard, guard]), /events:main/);
});
