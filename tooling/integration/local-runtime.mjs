import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";

export const root = resolve(import.meta.dirname, "../..");

const plugins = [
  "sqlite", "events-local", "memory-graph", "discovery-memory", "approval-center",
  "project-brain", "skill-learning", "missions", "daily-briefing", "github-guardian",
  "research-watch", "personal-crm", "creator-studio", "agent-budget", "night-reflection",
  "action-lists", "action-memory-retrieval", "output-video", "agent-loop", "jev-orchestrator",
];

export async function reservePort() {
  const socket = createServer();

  return new Promise((resolvePort, reject) => {
    socket.on("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const port = socket.address().port;
      socket.close(() => resolvePort(port));
    });
  });
}

/** Connect the actual built packages. No provider keys, remote channels, registry or external models. */
export async function makeFixture({ model = LocalModel, release } = {}) {
  const base = join(root, ".agent-os");
  await mkdir(base, { recursive: true });

  const scratch = await mkdtemp(join(base, "integration-"));
  const folder = release ? join(scratch, "profile") : scratch;
  const clean = () => rm(scratch, { recursive: true, force: true });

  try {
    if (release) {
      const { stage } = await import("../release/stage.mjs");
      stage(resolve(release), folder, true);
    }

    return { ...await prepareFixture(folder, model, Boolean(release)), clean };
  } catch (error) {
    await clean();
    throw error;
  }
}

async function prepareFixture(folder, Model, staged) {
  const runtimeRoot = join(folder, ".agent-os/runtime");
  const scope = join(runtimeRoot, "node_modules/@plaios");
  const configPath = join(folder, "plaios.yaml");
  const [port, webPort] = await Promise.all([reservePort(), reservePort()]);
  const components = [];
  const config = {
    schemaVersion: 1,
    registry: "http://127.0.0.1:1",
    server: { host: "127.0.0.1", port },
    components,
  };

  const settings = {
    sqlite: { databasePath: join(folder, "synthetic.sqlite") },
    "output-video": { host: "127.0.0.1", port: 0 },
    "approval-center": { protectedCapabilityIds: "lists.manage" },
    "github-guardian": { token: "synthetic" },
    "agent-loop": { economyModelInstance: "system2:small" },
  };

  await mkdir(scope, { recursive: true });

  for (const name of ["env-node", ...plugins, "developer-guide"]) {
    const workspace = name === "developer-guide" ? join(root, name) : join(root, "packages", name);
    const source = staged ? join(scope, name) : workspace;
    const manifest = parse(await readFile(join(source, "agent-os.package.yaml"), "utf8"));
    const pkg = JSON.parse(await readFile(join(source, "package.json"), "utf8"));

    if (!staged) await symlink(source, join(scope, pkg.name.split("/")[1]), "dir");

    const entry = name === "env-node"
      ? manifest.interfaces.find((entry) => entry.id === "env-node.map")
      : manifest.interfaces[0];

    components.push({
      package: pkg.name,
      version: pkg.version,
      interface: entry.id,
      instanceId: entry.kind + ":" + manifest.id,
      ...(name === "missions" ? { webPort } : {}),
      config: settings[name] ?? (name === "env-node" ? { values: { AGENT_OS_USER_ID: "qa-owner" } } : {}),
    });
  }

  await installModel(scope, Model);
  for (const model of ["standard", "small"]) {
    components.push({
      package: "@plaios/fixture-model",
      interface: "fixture.model",
      instanceId: "system2:" + model,
      config: { model },
    });
  }

  await writeFile(configPath, stringify(config));

  return {
    config,
    folder,
    configPath,
    runtimeRoot,
    webPort,
  };
}

async function installModel(scope, Model) {
  const folder = join(scope, "fixture-model");
  await mkdir(folder, { recursive: true });

  await writeFile(join(folder, "package.json"), JSON.stringify({
    name: "@plaios/fixture-model",
    type: "module",
    main: "./index.js",
    exports: { ".": "./index.js", "./web/system2": "./panel.js" },
    version: "1.0.0",
  }));
  await writeFile(join(folder, "agent-os.package.yaml"), stringify({
    schemaVersion: 1,
    id: "fixture",
    name: "Fixture model",
    version: "1.0.0",
    interfaces: [{ id: "fixture.model", kind: "system2", className: Model.name }],
  }));
  const base = Model === LocalModel ? "" : LocalModel.toString() + "\n";
  await writeFile(join(folder, "index.js"), base + "export " + Model.toString());
  await writeFile(join(folder, "panel.js"), 'export default function Model(){ return "Offline model"; }');
}

/** Deterministic service double used only in the isolated composition test. */
export class LocalModel {
  provider = "synthetic";
  settings = {};

  constructor(options) {
    this.model = options.model;
  }

  async ask(state, questions) {
    const answers = {};
    for (const [key, question] of Object.entries(questions)) {
      const selected = key.startsWith("cap:") && (
        key === "cap:lists.manage" && state.text.includes("Spesa")
        || key === "cap:video.present" && state.text.includes("schermo")
      );

      answers[key] = question.type === "choice"
        ? { type: "choice", choice: key === "output" ? "web" : "none" }
        : { type: "noul", noul: selected ? 1 : 0 };
    }

    return answers;
  }

  async processInput(input, options) {
    return this.processWithFunctions(input, [], options);
  }

  async processWithFunctions(input, tools, options) {
    const prompt = typeof input === "string" ? input : input.text;
    const tool = tools.find((item) => item.name === "show_on_screen")
      ?? tools.find((item) => item.name === "manage_lists");
    let text = this.model + " · risposta locale";
    if (prompt.includes("<approved_action_1>")) {
      text = /"error"/.test(prompt) ? "Non riuscito" : "Confermato dopo il permesso";
    } else if (tool) {
      const args = tool.name === "show_on_screen"
        ? { content: { kind: "list", title: "Da fare", items: ["Uno", "Due"] } }
        : { action: "list", listName: null, items: null };

      const result = await tool.execute(args, { callId: crypto.randomUUID() });
      text = result.success ? "Confermato" : result.error.code;
    }

    options?.onUsage?.({ model: this.model, calls: 1, inputTokens: 17, outputTokens: 3, estimated: false });

    return { type: "text", text: prompt.includes("Historical evidence") ? text + " · con contesto" : text };
  }

  async functionCall() {
    throw new Error("No external functions in fixture");
  }
}
