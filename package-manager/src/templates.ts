import type { SetupStep } from "./onboard.js";
import { getPluginKindConfig, type PluginKind } from "./plugin-kinds.js";

export interface TemplateValues {
  readonly kind: PluginKind;
  readonly name: string;
  readonly pascalName: string;
  readonly snakeName: string;
  readonly className: string;
  readonly packageName: string;
}

export function renderPackageJson(values: TemplateValues, kinds: readonly PluginKind[] = [values.kind]): string {
  return `${JSON.stringify(
    {
      name: values.packageName,
      version: "0.1.0",
      // The Store lists registry packages found by the "plaios" keyword and groups them by kind.
      keywords: ["plaios", "capability", ...kinds],
      // `plaios init` reads the same declarations in the workspace and the registry.
      plaios: { setup: renderSetupEntries(values, kinds) },
      private: true,
      type: "module",
      sideEffects: ["**/*.css"],
      files: ["dist", "web", "agent-os.package.yaml"],
      main: "./dist/src/index.js",
      types: "./dist/src/index.d.ts",
      exports: {
        ".": {
          types: "./dist/src/index.d.ts",
          import: "./dist/src/index.js",
        },
        "./web/*": {
          types: "./dist/web/*/index.d.ts",
          import: "./dist/web/*/index.js",
        },
        "./web/styles.css": "./web/styles.css",
      },
      scripts: {
        build: "tsc -p tsconfig.json",
        lint: "eslint package.json agent-os.package.yaml src web",
        typecheck: "tsc --noEmit -p tsconfig.json",
      },
      dependencies: {
        "@plaios/core": "workspace:*",
        "@plaios/microfrontend": "workspace:*",
      },
      peerDependencies: {
        react: ">=19.0.0",
      },
      devDependencies: {
        "@types/node": "24.13.3",
        "@types/react": "^19.0.0",
        react: "19.2.4",
        typescript: "7.0.2",
      },
    },
    null,
    2,
  )}\n`;
}

const SETUP_STEPS: Partial<Record<PluginKind, SetupStep>> = {
  system2: "ai",
  env: "environment",
  database: "database",
  input: "channel",
  output: "channel",
  action: "tool",
  events: "tool",
  context: "tool",
  approvals: "tool",
};

function renderSetupEntries(values: TemplateValues, kinds: readonly PluginKind[]) {
  const steps = new Map<SetupStep, { interface: string; instanceId: string }[]>();

  for (const kind of kinds) {
    const step = SETUP_STEPS[kind];

    if (!step) continue;

    const singleton = kind === "database" || kind === "events" || kind === "approvals";
    const instanceId = singleton
      ? `${kind}:main`
      : `${kind === "system2" ? "ai" : kind}:${values.name}`;

    const components = steps.get(step) ?? [];
    components.push({ interface: `${values.name}.${kind}`, instanceId });
    steps.set(step, components);
  }

  return [...steps].map(([step, components]) => ({
    step,
    label: values.pascalName,
    hint: step === "tool" && kinds.includes("approvals")
      ? "Includes an approval gate that denies calls by default"
      : components.map((item) => item.interface).join(", "),
    components,
    secrets: [],
  }));
}

export function renderTsConfig(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        lib: ["ES2022", "DOM"],
        types: ["node"],
        strict: true,
        rootDir: ".",
        outDir: "dist",
        jsx: "react-jsx",
        declaration: true,
        declarationMap: true,
        sourceMap: true,
        verbatimModuleSyntax: true,
        isolatedModules: true,
        skipLibCheck: true,
      },
      include: ["src/**/*.ts", "src/**/*.tsx", "web/**/*.ts", "web/**/*.tsx"],
    },
    null,
    2,
  )}\n`;
}

export function renderManifest(interfaces: readonly TemplateValues[]): string {
  const plugin = interfaces[0]!;
  const renderedInterfaces = interfaces
    .map(
      (item) => `  - id: ${item.name}.${item.kind}
    kind: ${item.kind}
    name: ${item.className}
    entry: .
    export: .
    className: ${item.className}
    description: ${getPluginKindConfig(item.kind).description}
    permissions: []
    required: []
    optional: []
    # Page microfrontend (required): ./web/${item.kind} by default, default export; add \`web: { entry: ... }\` to move it.`,
    )
    .join("\n");

  return `schemaVersion: 1
id: "${plugin.name}"
name: "${plugin.pascalName}"
version: 0.1.0
description: ${plugin.pascalName} plugin for PLAIOS
interfaces:
${renderedInterfaces}
`;
}

export function renderIndex(kinds: readonly PluginKind[]): string {
  return `${kinds.map((kind) => `export * from "./${kind}.js";`).join("\n")}\n`;
}

export function renderSource(values: TemplateValues): string {
  return SOURCE_RENDERERS[values.kind](values);
}

export function renderWeb(values: TemplateValues): string {
  return `"use client";

import {
  CapabilityMicrofrontend,
  type MicrofrontendProps,
} from "@plaios/microfrontend";

/** The page microfrontend (required): the default export of this entry. */
export default function ${values.className}Microfrontend(
  props: MicrofrontendProps,
) {
  return <CapabilityMicrofrontend {...props} />;
}

/** Renderers for the chat components the capability declares in uiComponents(), matched by name. */
export const openui = [];
`;
}

export function renderWebStyles(): string {
  return `@import "@plaios/microfrontend/styles.css";\n\n@source ".";\n`;
}

function renderInput({ className, name }: TemplateValues): string {
  return `import type {
  InputInterface,
  InputListener,
  InputMessage,
} from "@plaios/core/domain";

export interface ${className}Options {
  sessionId?: string;
}

export class ${className} implements InputInterface {
  readonly channel = "${name}" as const;
  private listening = false;

  constructor(private readonly options: ${className}Options = {}) {}

  async start(listener: InputListener): Promise<void> {
    if (this.listening) {
      throw new Error("${className} is already running");
    }

    this.listening = true;
    // TODO: connect the input source and call listener(message).
    void listener;
    void this.createMessage;
  }

  async stop(): Promise<void> {
    this.listening = false;
  }

  private createMessage(text: string): InputMessage {
    return {
      id: crypto.randomUUID(),
      channel: this.channel,
      sessionId: this.options.sessionId ?? crypto.randomUUID(),
      text,
      createdAt: new Date(),
    };
  }
}
`;
}

function renderOutput({ className, name }: TemplateValues): string {
  return `import type {
  OutputContent,
  OutputInterface,
} from "@plaios/core/domain";

export interface ${className}Options {}

export class ${className} implements OutputInterface {
  readonly channel = "${name}" as const;

  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  async write(content: OutputContent): Promise<void> {
    // TODO: deliver content to the output destination.
    void content;
  }
}
`;
}

function renderAction({ className, name, pascalName, snakeName }: TemplateValues): string {
  return `import type {
  Capability,
  CapabilityExecutionContext,
  CapabilityManifest,
  CapabilityResult,
  UIComponentSpec,
} from "@plaios/core/domain";

export interface ${pascalName}ActionInput {
  // TODO: define capability input.
}

export interface ${pascalName}ActionOutput {
  // TODO: define capability output.
}

export interface ${className}Options {}

const manifest: CapabilityManifest = {
  id: "${name}.run",
  version: "1.0.0",
  name: "${snakeName}",
  description: "TODO: describe what this capability does.",
  inputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {},
    additionalProperties: false,
  },
  tags: ["${name}"],
};

export class ${className}
  implements Capability<${pascalName}ActionInput, ${pascalName}ActionOutput>
{
  readonly manifest = manifest;

  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  /** Chat components the model may write into answers; pair each with a renderer in web/action \`openui\`. */
  uiComponents(): readonly UIComponentSpec[] {
    return [];
  }

  /** Read by the agent through read_capability_docs: when to use this, how the inputs work, limits, examples. */
  docs(): string {
    return "TODO: explain when to use ${snakeName}, how its inputs work, and its limits.";
  }

  async execute(
    input: ${pascalName}ActionInput,
    context: CapabilityExecutionContext,
  ): Promise<CapabilityResult<${pascalName}ActionOutput>> {
    // TODO: implement capability.
    void input;
    void context;

    return {
      success: true,
      data: {} as ${pascalName}ActionOutput,
    };
  }
}
`;
}

function renderAgent({ className }: TemplateValues): string {
  return `import type {
  AgentLoop,
  AgentLoopOptions,
  AIProcessResult,
  InputMessage,
} from "@plaios/core/domain";

export interface ${className}Options {}

export class ${className} implements AgentLoop {
  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  async run(
    message: InputMessage,
    options: AgentLoopOptions,
  ): Promise<AIProcessResult> {
    // TODO: implement the agent loop.
    void options;
    return { type: "text", text: message.text };
  }
}
`;
}

function renderOrchestrator({ className }: TemplateValues): string {
  return `import type {
  InputMessage,
  OrchestrationDecision,
  Orchestrator,
  OrchestratorOptions,
  OutputInterface,
} from "@plaios/core/domain";

export interface ${className}Options {}

export class ${className} implements Orchestrator {
  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  async orchestrate(
    message: InputMessage,
    outputs: readonly OutputInterface[],
    options: OrchestratorOptions = {},
  ): Promise<OrchestrationDecision> {
    // TODO: choose capabilities and outputs for this message.
    void options;

    const output =
      outputs.find((candidate) => candidate.channel === message.channel) ??
      outputs[0];

    if (!output) {
      throw new Error("${className} requires at least one output");
    }

    return {
      capabilityIds: [],
      outputChannel: output.channel,
      additionalOutputs: [],
    };
  }
}
`;
}

function renderDiscovery({ className }: TemplateValues): string {
  return `import type {
  Capability,
  CapabilityDiscovery,
  CapabilityDiscoveryQuery,
  CapabilityManifest,
} from "@plaios/core/domain";

export class ${className} implements CapabilityDiscovery {
  private readonly capabilities = new Map<string, Capability[]>();

  async register(capability: Capability): Promise<void> {
    const registered = this.capabilities.get(capability.manifest.id) ?? [];
    registered.push(capability);
    this.capabilities.set(capability.manifest.id, registered);
  }

  async get(id: string, version?: string): Promise<Capability | undefined> {
    const registered = this.capabilities.get(id);
    if (version) {
      return registered?.find((item) => item.manifest.version === version);
    }
    return registered?.at(-1);
  }

  async discover(
    query: CapabilityDiscoveryQuery = {},
  ): Promise<readonly CapabilityManifest[]> {
    // TODO: filter by query text, tags, and limit.
    void query;
    return [...this.capabilities.values()]
      .flat()
      .map((capability) => capability.manifest);
  }
}
`;
}

function renderDatabase({ className }: TemplateValues): string {
  return `import type {
  Database,
  DatabaseProvider,
} from "@plaios/core/domain";

export interface ${className}Options {}

export class ${className} implements DatabaseProvider {
  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  scope(namespace: string): Database {
    // TODO: return a database view isolated to this namespace.
    void namespace;
    throw new Error("${className}.scope is not implemented");
  }

  async close(): Promise<void> {
    // TODO: close database resources when applicable.
  }
}
`;
}

function renderMemory({ className }: TemplateValues): string {
  return `import type {
  Memory,
  MemoryEntry,
  MemoryQuery,
} from "@plaios/core/domain";

export interface ${className}Options {}

export class ${className} implements Memory {
  constructor(private readonly options: ${className}Options = {}) {
    void this.options;
  }

  async remember(entry: MemoryEntry): Promise<void> {
    void entry;
    throw new Error("${className}.remember is not implemented");
  }

  async get(id: string): Promise<MemoryEntry | undefined> {
    void id;
    throw new Error("${className}.get is not implemented");
  }

  async recall(query: MemoryQuery = {}): Promise<readonly MemoryEntry[]> {
    void query;
    throw new Error("${className}.recall is not implemented");
  }

  async forget(id: string): Promise<boolean> {
    void id;
    throw new Error("${className}.forget is not implemented");
  }

  async clear(query: MemoryQuery = {}): Promise<number> {
    void query;
    throw new Error("${className}.clear is not implemented");
  }

  async close(): Promise<void> {
    // TODO: close memory resources when applicable.
  }
}
`;
}

function renderSystem1({ className }: TemplateValues): string {
  return `import type { System1, SystemAnswers, SystemAskOptions, SystemQuestions } from "@plaios/core/domain";

export class ${className} implements System1 {
  readonly model = "default";

  async ask(
    state: Record<string, unknown>,
    questions: SystemQuestions,
    options: SystemAskOptions = {},
  ): Promise<SystemAnswers> {
    // TODO: answer every question about \`state\`.
    void state;
    void questions;
    void options;
    throw new Error("${className}.ask is not implemented");
  }
}
`;
}

function renderSystem2({ className, name }: TemplateValues): string {
  return `import type {
  AIExecutableFunctionDefinition,
  AIFunctionCallResult,
  AIFunctionDefinition,
  AIFunctionProcessOptions,
  AIInput,
  AIModelSettings,
  AIProcessOptions,
  AIProcessResult,
  System2,
  SystemAnswers,
  SystemAskOptions,
  SystemQuestions,
} from "@plaios/core/domain";

export interface ${className}Options {
  model: string;
  apiKey?: string;
  settings?: AIModelSettings;
}

export class ${className} implements System2 {
  readonly provider = "${name}" as const;
  readonly model: string;
  readonly settings: Readonly<AIModelSettings>;

  constructor(options: ${className}Options) {
    const model = options.model.trim();
    if (!model) {
      throw new Error("${className} model is required");
    }

    this.model = model;
    this.settings = Object.freeze({ ...options.settings });
  }

  async processInput(
    input: AIInput,
    options: AIProcessOptions = {},
  ): Promise<AIProcessResult> {
    // TODO: call the model provider.
    void options;
    return { type: "text", text: typeof input === "string" ? input : input.text };
  }

  async functionCall<TArguments>(
    input: string,
    definition: AIFunctionDefinition<TArguments>,
    options: Omit<AIProcessOptions, "stream"> = {},
  ): Promise<AIFunctionCallResult<TArguments>> {
    void input;
    void definition;
    void options;
    throw new Error("${className}.functionCall is not implemented");
  }

  async ask(
    state: Record<string, unknown>,
    questions: SystemQuestions,
    options: SystemAskOptions = {},
  ): Promise<SystemAnswers> {
    void state;
    void questions;
    void options;
    throw new Error("${className}.ask is not implemented");
  }

  async processWithFunctions(
    input: AIInput,
    definitions: readonly AIExecutableFunctionDefinition[],
    options: AIFunctionProcessOptions = {},
  ): Promise<AIProcessResult> {
    void definitions;
    void options;
    return { type: "text", text: typeof input === "string" ? input : input.text };
  }
}
`;
}

function renderEnvironment({ className }: TemplateValues): string {
  return `import type { Environment } from "@plaios/core/domain";

export interface ${className}Options {
  values?: Readonly<Record<string, string | undefined>>;
}

export class ${className} implements Environment {
  constructor(private readonly options: ${className}Options = {}) {}

  get(key: string): string | undefined {
    // TODO: read from the environment provider.
    return this.options.values?.[key] || undefined;
  }

  getRequired(key: string): string {
    const value = this.get(key);
    if (value === undefined) {
      throw new Error(\`Missing required environment variable: \${key}\`);
    }
    return value;
  }

  getOrDefault(key: string, fallback: string): string {
    return this.get(key) ?? fallback;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  getAll(): Record<string, string> {
    return Object.fromEntries(
      Object.entries(this.options.values ?? {}).filter(
        (entry): entry is [string, string] => entry[1] !== undefined,
      ),
    );
  }
}
`;
}

function renderEvents({ className }: TemplateValues): string {
  return `import { AsyncLocalStorage } from "node:async_hooks";
import type {
  DomainEvent,
  EventBus,
  EventBusProvider,
  EventHandler,
  EventInput,
} from "@plaios/core/domain";

const MAX_CHAIN_EVENTS = 64;

export class ${className} implements EventBusProvider {
  readonly #subscriptions = new Set<{ type: string; handler: EventHandler }>();
  readonly #chain = new AsyncLocalStorage<{ remaining: number }>();
  #closed = false;

  scope(source: string): EventBus {
    this.#assertOpen();

    if (!source.trim()) {
      throw new Error("Missing event source");
    }

    return Object.freeze<EventBus>({
      publish: (input) => this.#publish(source, input),
      subscribe: (type, handler) => this.subscribe(type, handler),
    });
  }

  publish(input: EventInput): Promise<void> {
    return this.#publish("events:main", input);
  }

  subscribe(type: string, handler: EventHandler): () => void {
    this.#assertOpen();

    if (!type.trim() || typeof handler !== "function") {
      throw new Error("Invalid event subscription");
    }

    const subscription = { type, handler };
    this.#subscriptions.add(subscription);

    return () => { this.#subscriptions.delete(subscription); };
  }

  async #publish(source: string, input: EventInput): Promise<void> {
    this.#assertOpen();

    if (!input.type.trim() || input.type === "*") {
      throw new Error("Invalid event type");
    }

    // Bound feedback loops without blocking unrelated publishers.
    const chain = this.#chain.getStore() ?? { remaining: MAX_CHAIN_EVENTS };

    if (chain.remaining-- <= 0) {
      throw new Error("Event chain limit reached");
    }

    const event: DomainEvent = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      source,
      type: input.type,
      userId: input.userId,
      correlationId: input.correlationId,
      data: input.data ?? {},
    };
    const matches = [...this.#subscriptions].filter(
      ({ type }) => type === "*" || type === event.type,
    );

    // Each listener gets its own copy, including nested data.
    const deliveries = await this.#chain.run(chain, () =>
      Promise.allSettled(matches.map(async ({ handler }) => handler(structuredClone(event)))),
    );

    if (deliveries.some((result) => result.status === "rejected")) {
      throw new Error("Event delivery failed");
    }
  }

  async close(): Promise<void> {
    this.#closed = true;
    this.#subscriptions.clear();
    this.#chain.disable();
  }

  #assertOpen(): void {
    if (this.#closed) {
      throw new Error("Event bus is closed");
    }
  }
}
`;
}

function renderContext({ className }: TemplateValues): string {
  return `import type {
  ContextFragment,
  ContextProvider,
  InputMessage,
  TurnTrace,
} from "@plaios/core/domain";

const MAX_SESSIONS = 100;

function sessionKey(message: InputMessage): string | undefined {
  if (message.guest || !message.userId?.trim() || !message.sessionId.trim()) return;

  if (/^(guest|anon|anonymous)$/i.test(message.userId.trim())) return;

  return JSON.stringify([message.channel, message.userId, message.sessionId]);
}

export class ${className} implements ContextProvider {
  readonly #summaries = new Map<string, string>();

  async contextFor(message: InputMessage): Promise<readonly ContextFragment[]> {
    const key = sessionKey(message);
    const text = key && this.#summaries.get(key);

    return text ? [{ label: "Previous turn", text }] : [];
  }

  async recordTurn(message: InputMessage, _answer: string, trace: TurnTrace): Promise<void> {
    const key = sessionKey(message);

    if (!key) return;

    // Retain counts only. Requests, answers and tool payloads stay private.
    this.#summaries.delete(key);

    if (!trace.tools.length) return;

    const successes = trace.tools.filter((tool) => tool.ok).length;
    this.#summaries.set(key, \`\${successes} of \${trace.tools.length} tool calls succeeded.\`);

    if (this.#summaries.size > MAX_SESSIONS) {
      this.#summaries.delete(this.#summaries.keys().next().value!);
    }
  }

  async close(): Promise<void> {
    this.#summaries.clear();
  }
}
`;
}

function renderApprovals({ className }: TemplateValues): string {
  return `import type {
  ApprovalDecision,
  ApprovalGate,
  ApprovalRequest,
} from "@plaios/core/domain";

export class ${className} implements ApprovalGate {
  async authorize({ manifest }: ApprovalRequest): Promise<ApprovalDecision> {
    // Only the trusted manifest can explicitly mark an operation as unprotected.
    if (manifest.execution?.requiresApproval === false) {
      return { status: "allowed" };
    }

    return {
      status: "denied",
      reason: "No owner approval has been verified for this operation.",
    };
  }
}
`;
}

const SOURCE_RENDERERS: Record<PluginKind, (input: TemplateValues) => string> = {
  input: renderInput,
  output: renderOutput,
  action: renderAction,
  agent: renderAgent,
  orchestrator: renderOrchestrator,
  discovery: renderDiscovery,
  database: renderDatabase,
  memory: renderMemory,
  system1: renderSystem1,
  system2: renderSystem2,
  env: renderEnvironment,
  events: renderEvents,
  context: renderContext,
  approvals: renderApprovals,
};
