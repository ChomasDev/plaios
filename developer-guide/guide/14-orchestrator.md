---
id: orchestrator
part: The components
title: Orchestrators and efficient routing
tagline: Route the current request with a bounded tool list, the right channel and the least work needed.
kinds: orchestrator
---
The orchestrator returns a decision. It sees [OutputTarget](#output) descriptors and [capability manifests](#discovery). It has no reason to hold a transport or execute a tool. Declare `required: [discovery, system2]` for a model-backed router. Jev also declares `optional: [system1, memory]`.

```ts @plaios/core/domain
export interface Orchestrator {
  orchestrate(
    message: InputMessage,
    outputs: readonly OutputTarget[],
    options?: OrchestratorOptions,
  ): Promise<OrchestrationDecision>;
  proposeMemory?(message: InputMessage, options?: OrchestratorOptions): Promise<readonly MemoryProposal[]>;
}

export interface OrchestrationDecision {
  capabilityIds: readonly string[];
  outputChannel: OutputChannel;
  additionalOutputs?: readonly AdditionalOrchestrationOutput[];
  memoryProposals?: readonly MemoryProposal[];
  deferMemoryProposal?: boolean;
  bypassModel?: boolean;
  directText?: string;
  modelTier?: "economy" | "standard";
  reason?: string;
}
```

## Choose a path

| Example | Decision |
|---|---|
| “Che ore sono?” in the configured time zone | Jev can return `directText` with an empty capability list. No tool or generative model is needed. |
| One exact, supported device state read | Select just the matching capability with `bypassModel: true`. The [agent](#agent) still invokes it through the authorized catalog. |
| “Summarize: …” followed by a short inline passage | Jev can request `modelTier: "economy"` for a simple same-channel summary of at most 2,000 characters with no tools or memory proposal. |
| “Check the lights, then send the shopping list” | Use normal routing and generation. Validate both capability ids and recipients. |

A local read requires exactly one match, both `direct` and `direct-read` tags, a pure `canHandleReadOnly(text)` and no `execution.requiresApproval`. Stay on the normal route for ambiguity, attachments, forwarding, proactive work, protocol expansions or a different destination. Guests follow their own [closed path](#input). The host verifies the exact text at execution. A shortcut never grants permission.

## Keep selection cheap

Route on the current request in `metadata.originalText` when available. `message.text` may include supporting history. The default router uses a System 2 function call named `route_agent_message`. Jev tries typed System 1 questions first and can fall back to System 2. Respect cancellation before any fallback.

With at least 24 tools, Jev asks discovery for a shortlist. `routingCandidateLimit` defaults to 8 and accepts 1–24. A short follow-up can use the preceding user message to fill spare slots. A compact list of remaining ids and tool names can recover one missed tool without sending every schema. Validate all ids against the catalog and honor `maxCapabilities`. Leave recovered tools on the normal path.

## A minimal same-channel router

This example declares only `required: [discovery]`. The host handles guest restrictions and delivery. Keep routing and execution separate.

```ts src/orchestrator.ts
import type {
  CapabilityCatalog,
  InputMessage,
  Orchestrator,
  OrchestratorOptions,
  OutputTarget,
} from "@plaios/core/domain";

export class KeywordOrchestrator implements Orchestrator {
  constructor(private readonly options: { capabilityDiscovery: CapabilityCatalog }) {}

  async orchestrate(message: InputMessage, outputs: readonly OutputTarget[], options?: OrchestratorOptions) {
    const reply = outputs.find((output) => output.channel === message.channel);
    if (!reply) {
      throw new Error("No matching output");
    }

    options?.signal?.throwIfAborted();
    const text = String(message.metadata?.originalText ?? message.text);
    const found = await this.options.capabilityDiscovery.discover({ text, limit: 8 });
    options?.signal?.throwIfAborted();

    return { capabilityIds: found.map((tool) => tool.id), outputChannel: reply.channel };
  }
}
```

Use `additionalOutputs` for a requested copy (`content: "response"`) or a fixed acknowledgement (`content: "text"` and `text`). Validate each channel. Keep [companion displays](#output-video) separate. For durable facts, `deferMemoryProposal` lets the host call `proposeMemory` after delivery. Test no match, duplicate matches, an absent model, a cancelled call and an unavailable output.
