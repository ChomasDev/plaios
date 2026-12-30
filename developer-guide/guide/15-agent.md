---
id: agent
part: The components
title: The agent loop
tagline: Execute a bounded plan, preserve the caller and report model usage.
kinds: agent
---
The shipped `agent-loop.agent` declares `required: [system2, discovery]`. A custom loop must declare what it uses too. The model receives function definitions only for the capabilities selected for this turn.

```ts @plaios/core/domain
export interface AgentLoop {
  run(message: InputMessage, options: AgentLoopOptions): Promise<AIProcessResult>;
}

export interface AgentLoopOptions {
  capabilityIds: readonly string[];
  stream: boolean;
  modelTier?: "economy" | "standard";
  onUsage?: (usage: ModelUsage) => void;
  signal?: AbortSignal;
  onEvent?: AgentLoopEventHandler;
  bypassModel?: boolean;
}

export type AIProcessResult =
  | { type: "text"; text: string }
  | { type: "stream"; stream: AsyncIterable<string> };
```

## Run the plan

1. Deduplicate ids, apply a finite budget and resolve them through `capabilityDiscovery.get(id)`. Skip unavailable tools. Never enumerate extra tools to work around a failed lookup. The default loop caps loaded capabilities at 50 and model steps at 100 unless configured otherwise.
2. On ordinary model turns the default loop also requests `memory.retrieval` and `agent-os.docs`. A guest gets only the host-supplied list and guest instructions. Do not add owner tools, retrieval, docs, planning or subagents to guest turns.
3. Build strict functions from each manifest. Use a fresh run and call id, preserve trusted session and user, and forward cancellation. Execute through the [scoped catalog](#discovery), including nested calls. Never forward a model-supplied owner or bypass flag.
4. Append the destination's formatting instructions from `metadata.instructions`. Pass validated image attachments as `{ text, images }` to a capable model. Keep `onEvent` telemetry separate from the [domain event bus](#events). Tool arguments, raw results and reasoning belong outside domain events.
5. Return the final text or stream. Finish or close streams so accounting and cleanup run. Surface failures accurately, including a partial or unconfirmed delivery.

## Direct calls and retries

`directText` is a completed router answer. `bypassModel` instead asks the loop to run selected tools with `{ text, history? }` and use their summaries. The default loop can fall back to generation if **every** direct tool reports an explicit pre-execution miss such as `NO_DEVICE_MATCH`. A visual report may also require a model to describe returned images.

A pending or denied approval, an exception or an uncertain change blocks a second attempt in the same run. If the failure has `details.onlyThisCall`, the gate judged that exact call and the other calls of the tool can go on. Respect `retryable: false`. For ordinary retryable failures, allow repetition only for declared idempotent operations, including exact `idempotentActions`. A fresh approval still needs the [same authorization check](#approvals).

## Usage and budgets

With `modelTier: "economy"`, use the configured `economyModel` if present, otherwise the standard model. An invalid configured instance is a setup error. Never submit the request twice merely because generation failed. Forward [ModelUsage](#models) reports once. If a provider reports nothing, the default loop estimates from observed text. Label that estimate. Local answers without model work incur no model call.

Agent Budget consumes `turn.completed`, `capability.completed` and `capability.failed`. Call `read_agent_budget` with `{"period":"month"}`. Missing rates or token counts leave cost coverage incomplete. Thresholds issue alerts. They do not enforce a hard spending cap. Test additive reports, no-report fallback, a fully direct read, stream completion, cancellation and repeated failed writes.

## Attachments

Pass the input's typed images to a model capable of reading them. Keep host paths out of prompts and capability metadata. Only the host grants [AttachmentReader](#assets) to the direct tool on a permitted owner request. A nested tool cannot redeclare attachment metadata to acquire those bytes. Never put a reader into history or an event.
