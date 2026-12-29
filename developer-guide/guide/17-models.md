---
id: models
part: The components
title: System 1 and System 2
tagline: Use typed judgments for routing, generation for answers and explicit usage reports for both.
kinds: system1, system2
---
System 1 answers typed questions. System 2 supports the same questions and implements the generative `AIProvider` contract. Declare each one you use. For example, an action can declare `required: [system2]` and `optional: [system1]`.

```ts @plaios/core/domain
export interface System1 {
  readonly model: string;
  ask(state: Record<string, unknown>, questions: SystemQuestions, options?: SystemAskOptions): Promise<SystemAnswers>;
}

export interface System2 extends AIProvider {
  ask(state: Record<string, unknown>, questions: SystemQuestions, options?: SystemAskOptions): Promise<SystemAnswers>;
}

export interface ModelUsage {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  estimated: boolean;
  calls: number;
}
```

## Ask a bounded question

`noul` asks for a yes probability, `choice` selects a named criterion and `score` selects an index from zero to one less than the number of ordered criteria. Treat an absent or invalid answer as uncertainty. A high score gives no authority to perform a change.

```ts src/classify.ts
import type { System1, System2 } from "@plaios/core/domain";

export async function classify(text: string, system2: System2, system1?: System1) {
  const answers = await (system1 ?? system2).ask(
    { request: text },
    {
      topic: {
        type: "choice",
        instructions: "Which topic fits the request?",
        criteria: { weather: "Weather forecast", other: "Anything else" },
      },
    },
  );

  return answers.topic?.choice === "weather" ? "weather" : "other";
}
```

This fallback covers an absent System 1. Jev also handles classification failures. Preserve cancellation and never replay an uncertain side effect on a different model.

## Pick an instance

The host resolves an explicit `system1Instance` or `system2Instance` in component config to that live model. Otherwise it checks the host's active selection, a model with `role: routing`, then the first available instance. A selected id that cannot resolve is an error. For the [agent loop](#agent), `economyModelInstance` can select a second System 2. A route requesting economy uses the standard model when no economy model is configured.

## Write a provider

A System 2 exposes `provider`, `model`, `settings`, `ask`, `processInput`, `functionCall` and `processWithFunctions`. Use the definitions supplied by the loop and stop at `maxSteps`. Stream the final result when requested. Preserve `signal` and separate reasoning callbacks from public text.

Report additive `onUsage` samples once, including final streamed usage. Mark estimates, leave unknown counts absent and avoid combining cumulative totals with step totals. Never include a prompt, key or tool result in a usage report. Test multiple tool steps, cancellation, missing counts and a provider with no native metering.

## Counting a routing judgment

`SystemAskOptions` accepts `onUsage?: (usage: ModelUsage) => void`. Report the actual model returned by the provider, calls, known token counts and the estimated flag. Add `costUsd` only when the provider itself prices the call, with its cache discounts. A price worked out from the token counts would be wrong when most of them are cached. A typed question forwarded through `askWithFunctionCall` carries the same callback. The host counts it once even when the caller supplied a reporter. Jev reports the token usage returned by its SDK. Missing counters or a provider without a report keep the turn incomplete. Inspect the [event rows](#events) when a mixed turn cannot be priced.
