import { readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse, stringify } from "yaml";

import { LocalModel, makeFixture, root } from "./local-runtime.mjs";

/** Runs the words after "Esegui:" as one command, then looks at the folder with a second one. */
export class CommandModel extends LocalModel {
  async processWithFunctions(input, tools, options) {
    const prompt = typeof input === "string" ? input : input.text;
    options?.onUsage?.({ model: this.model, calls: 1, inputTokens: 17, outputTokens: 3, estimated: false });

    const done = prompt.match(/→ (.*)\n<\/approved_action_/);
    if (done) return { type: "text", text: "Fatto. Ecco che cosa ha risposto: " + done[1] };

    const request = prompt.slice(prompt.lastIndexOf("Esegui: ")).split("\n")[0].slice(8);
    const tool = tools.find(({ name }) => name === "run_cli_command");
    const run = (command, ...args) => tool.execute({ command, args }, { callId: crypto.randomUUID() });
    const [command, ...args] = JSON.parse(request);
    const result = await run(command, ...args);
    const files = await run("ls", "job.py");

    return {
      type: "text",
      text: (result.success ? "Eseguito: " + JSON.stringify(result.data) : "Aspetto il tuo permesso (" + result.error.code + ").")
        + " Intanto ho guardato la cartella: " + (files.success ? files.data.stdout : files.error.code) + ".",
    };
  }
}

/** The composition fixture with the real command tool in full mode, always offered to the agent. */
export async function makeCommandFixture() {
  const fixture = await makeFixture({ model: CommandModel });
  const source = join(root, "packages/action-cli");
  const { version } = parse(await readFile(join(source, "agent-os.package.yaml"), "utf8"));

  // Commands start in the project folder.
  await writeFile(join(fixture.folder, "job.py"), "import sys\nopen('ran.txt', 'a').write(sys.argv[1] + '\\n')\nprint('aggiunto', sys.argv[1])\n");
  await symlink(source, join(fixture.runtimeRoot, "node_modules/@plaios/action-cli"), "dir");

  const { components } = fixture.config;
  components.find(({ package: name }) => name === "@plaios/env-node").config.values.PATH = process.env.PATH;
  components.find(({ package: name }) => name === "@plaios/agent-loop").config.alwaysCapabilityIds = "cli.run-command";
  components.push({
    package: "@plaios/action-cli",
    version,
    interface: "action-cli.action",
    instanceId: "action:cli",
    config: { mode: "full" },
  });
  await writeFile(fixture.configPath, stringify(fixture.config));

  return fixture;
}
