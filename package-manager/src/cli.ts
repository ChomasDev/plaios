#!/usr/bin/env node

import { createInterface } from "node:readline/promises";
import { realpathSync } from "node:fs";
import { stdin, stdout } from "node:process";
import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { parseDynamicAppConfig, parseStartArguments, resolveConfigPath, runStart } from "@plaios/app-dynamic";

import { createPlugin } from "./create-plugin.js";
import { ensureLocalRegistry, runOnboarding } from "./onboard.js";
import {
  getPluginKindConfig,
  isPluginKind,
  PLUGIN_KINDS,
  type PluginKind,
} from "./plugin-kinds.js";
import { toKebabCase } from "./naming.js";
import { assertWorkspaceRoot, findWorkspaceRoot } from "./workspace.js";

interface CreateArguments {
  kinds: string[];
  name?: string;
  root?: string;
  yes: boolean;
  help: boolean;
}

function printMainHelp(): void {
  console.log(`PLAIOS package manager

Usage:
  plaios                 Set up on first run, then start
  plaios init            Run the setup again
  plaios create [kinds] [name] [options]
  plaios start [options]

Commands:
  init      Choose the AI, channels and tools; writes plaios.yaml and .env
  create    Scaffold a new plugin package
  start     Install configured packages and start the dynamic control plane

Run \`plaios create --help\` for create options.
Run \`plaios start --help\` for start options.`);
}

function printCreateHelp(): void {
  console.log(`Create a PLAIOS plugin package.

Usage:
  plaios create
  plaios create action browser
  plaios create input,output inbox
  plaios create events,context,approvals safeguards --yes
  plaios create --kind system2 --kind memory --name assistant --yes

Options:
  -k, --kind <kind>   Interface kind; repeat or use commas
  -n, --name <name>   Plugin implementation name
      --root <path>   PLAIOS workspace root
  -y, --yes           Skip confirmation
  -h, --help          Show this help

Kinds:
${PLUGIN_KINDS.map((kind) => {
  const config = getPluginKindConfig(kind);
  return `  ${kind.padEnd(13)} ${config.label} — ${config.description}`;
}).join("\n")}`);
}

function readOptionValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("-")) {
    throw new Error(`Missing value for ${flag}`);
  }
  return value;
}

export function parseCreateArguments(argv: readonly string[]): CreateArguments {
  const parsed: CreateArguments = { kinds: [], yes: false, help: false };
  const positionals: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]!;

    if (argument === "--kind" || argument === "-k") {
      parsed.kinds.push(readOptionValue(argv, index, argument));
      index += 1;
    } else if (argument === "--name" || argument === "-n") {
      parsed.name = readOptionValue(argv, index, argument);
      index += 1;
    } else if (argument === "--root") {
      parsed.root = readOptionValue(argv, index, argument);
      index += 1;
    } else if (argument === "--yes" || argument === "-y") {
      parsed.yes = true;
    } else if (argument === "--help" || argument === "-h") {
      parsed.help = true;
    } else if (argument.startsWith("-")) {
      throw new Error(`Unknown option: ${argument}`);
    } else {
      positionals.push(argument);
    }
  }

  if (parsed.kinds.length === 0 && positionals.length > 0) {
    parsed.kinds.push(positionals.shift()!);
  }

  parsed.name ??= positionals.shift();

  if (positionals.length > 0) {
    throw new Error(`Unexpected argument: ${positionals[0]}`);
  }

  return parsed;
}

export function parsePluginKinds(values: readonly string[]): PluginKind[] {
  const tokens = values
    .flatMap((value) => value.split(","))
    .map((value) => value.trim().toLowerCase())
    .map((kind) => kind === "ai" ? "system2" : kind)
    .filter(Boolean);
  const kinds: PluginKind[] = [];

  for (const token of tokens) {
    const kind = isPluginKind(token)
      ? token
      : /^[1-9]\d*$/.test(token)
        ? PLUGIN_KINDS[Number(token) - 1]
        : undefined;

    if (!kind) {
      throw new Error(
        `Unknown plugin kind \"${token}\". Expected one of: ${PLUGIN_KINDS.join(", ")}`,
      );
    }

    if (!kinds.includes(kind)) {
      kinds.push(kind);
    }
  }

  if (kinds.length === 0) {
    throw new Error("At least one plugin interface kind is required");
  }

  return kinds;
}

async function askForKinds(
  readline: ReturnType<typeof createInterface>,
): Promise<PluginKind[]> {
  console.log("\nChoose one or more interfaces for this plugin:\n");
  for (const [index, kind] of PLUGIN_KINDS.entries()) {
    const config = getPluginKindConfig(kind);
    console.log(`  ${index + 1}. ${kind.padEnd(13)} ${config.label}`);
  }

  const answer = (
    await readline.question("\nKinds, comma-separated [action]: ")
  ).trim();
  if (!answer) {
    return ["action"];
  }

  return parsePluginKinds([answer]);
}

async function runCreate(argv: readonly string[], currentDirectory: string): Promise<void> {
  const args = parseCreateArguments(argv);
  if (args.help) {
    printCreateHelp();
    return;
  }

  if ((args.kinds.length === 0 || !args.name) && (!stdin.isTTY || !stdout.isTTY)) {
    throw new Error(
      "Interactive creation needs a terminal. Pass at least one --kind and --name.",
    );
  }

  const readline = createInterface({ input: stdin, output: stdout });
  try {
    const kinds =
      args.kinds.length > 0
        ? parsePluginKinds(args.kinds)
        : await askForKinds(readline);

    const name =
      args.name?.trim() ||
      (await readline.question("Plugin implementation name [example]: ")).trim() ||
      "example";
    const normalizedName = toKebabCase(name);
    if (!normalizedName) {
      throw new Error("Plugin name is required");
    }

    const workspaceRoot = args.root
      ? assertWorkspaceRoot(resolve(currentDirectory, args.root))
      : findWorkspaceRoot(currentDirectory);
    const pluginPath = `packages/${normalizedName}`;
    const renderedInterfaces = kinds
      .map(
        (kind) => `    - ${kind} (${getPluginKindConfig(kind).label})`,
      )
      .join("\n");

    console.log(`\nAbout to create:
  interfaces:
${renderedInterfaces}
  workspace: ${workspaceRoot}
  path:      ${pluginPath}
`);

    if (!args.yes) {
      const confirmation = (
        await readline.question("Create this plugin? [y/N]: ")
      )
        .trim()
        .toLowerCase();

      if (confirmation !== "y" && confirmation !== "yes") {
        console.log("Cancelled.");
        return;
      }
    }

    const created = await createPlugin({ workspaceRoot, kinds, name });
    const createdPath = relative(workspaceRoot, created.packageDirectory);
    const exports = created.interfaces
      .map((item) => `    - ${item.className} (${item.kind})`)
      .join("\n");

    console.log(`\nCreated ${createdPath}
  package: ${created.packageName}
  exports:
${exports}

Next:
  1. Run pnpm install
  2. Review the runtime defaults in ${createdPath}/src/*.ts
  3. Customize each interface screen in ${createdPath}/web/*/index.tsx
  4. Run pnpm --filter ${created.packageName} lint
  5. Run pnpm --filter ${created.packageName} build`);
  } finally {
    readline.close();
  }
}

/** Starts the host, first bringing up the local registry if plaios.yaml (or --registry) points at one that is down. */
async function startWithRegistry(argv: readonly string[], currentDirectory: string, configPath: string): Promise<void> {
  const override = parseStartArguments(argv).registry;
  const registry = override ?? (existsSync(configPath) ? parseDynamicAppConfig(await readFile(configPath, "utf8")).registry : undefined);
  if (registry) await ensureLocalRegistry(registry, dirname(configPath));
  await runStart(argv, currentDirectory);
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  currentDirectory = process.cwd(),
): Promise<void> {
  const [command, ...commandArguments] = argv;

  if (command === "--help" || command === "-h") {
    printMainHelp();
    return;
  }

  if (command === "init") {
    if (!stdin.isTTY || !stdout.isTTY) throw new Error("plaios init needs a terminal.");
    const configPath = resolveConfigPath(currentDirectory, parseStartArguments(commandArguments).configPath);
    if ((await runOnboarding(configPath)) === "start") await startWithRegistry(commandArguments, currentDirectory, configPath);
    return;
  }

  if (command === "create") {
    await runCreate(commandArguments, currentDirectory);
    return;
  }

  if (!command || command === "start" || command.startsWith("-")) {
    const startArguments = command === "start" ? commandArguments : argv;
    const options = parseStartArguments(startArguments);
    const configPath = resolveConfigPath(currentDirectory, options.configPath);
    // Without a terminal, start falls back to app-dynamic's starter config.
    if (!options.help && !existsSync(configPath) && stdin.isTTY && stdout.isTTY) {
      if ((await runOnboarding(configPath)) !== "start") return;
    }
    if (options.help) return runStart(startArguments, currentDirectory);
    await startWithRegistry(startArguments, currentDirectory, configPath);
    return;
  }

  if (command === "publish") {
    throw new Error(
      "The publish command is not available yet; it requires the registry backend.",
    );
  }

  throw new Error(`Unknown command: ${command}`);
}

export async function runCli(): Promise<void> {
  try {
    await main();
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void runCli();
}
