import type { JsonSchema } from "../capabilities/capability-manifest.js";

export type AIProviderName = "openai" | (string & {});

export interface AIModelSettings {
  maxOutputTokens?: number;
  temperature?: number;
  topP?: number;
  maxRetries?: number;
  timeoutMs?: number;
}

export interface ModelUsage {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  /** What the provider says these tokens cost at list price, cache discounts included. Omit it when unknown. */
  costUsd?: number;
  estimated: boolean;
  calls: number;
}

export interface AIProcessOptions {
  stream?: boolean;
  onUsage?: (usage: ModelUsage) => void;
  instructions?: string;
  settings?: AIModelSettings;
  signal?: AbortSignal;
  /** The model's reasoning as it streams, for providers that expose it; others never call it. */
  onReasoning?: (delta: string) => void;
}

export interface AIImageInput {
  path: string;
  mediaType?: string;
}

export type AIInput =
  | string
  | {
      text: string;
      images: readonly AIImageInput[];
    };

export type AIProcessResult =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "stream";
      stream: AsyncIterable<string>;
    };

export interface AIFunctionDefinition<TArguments = unknown> {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  strict?: boolean;
}

export interface AIFunctionCallResult<TArguments = unknown> {
  type: "function-call";
  name: string;
  callId: string;
  arguments: TArguments;
}

export interface AIFunctionExecutionContext {
  callId: string;
  signal?: AbortSignal;
}

export interface AIExecutableFunctionDefinition<
  TArguments = unknown,
  TOutput = unknown,
> extends AIFunctionDefinition<TArguments> {
  execute(
    arguments_: TArguments,
    context: AIFunctionExecutionContext,
  ): TOutput | Promise<TOutput>;
}

export interface AIFunctionProcessOptions extends AIProcessOptions {
  maxSteps?: number;
}

/** Provider-neutral model contract implemented by provider packages. */
export interface AIProvider {
  readonly provider: AIProviderName;
  readonly model: string;
  readonly settings: Readonly<AIModelSettings>;

  processInput(
    input: AIInput,
    options?: AIProcessOptions,
  ): Promise<AIProcessResult>;

  functionCall<TArguments>(
    input: string,
    definition: AIFunctionDefinition<TArguments>,
    options?: Omit<AIProcessOptions, "stream">,
  ): Promise<AIFunctionCallResult<TArguments>>;

  processWithFunctions(
    input: AIInput,
    definitions: readonly AIExecutableFunctionDefinition[],
    options?: AIFunctionProcessOptions,
  ): Promise<AIProcessResult>;
}
