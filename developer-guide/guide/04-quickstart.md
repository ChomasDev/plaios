---
id: quickstart
part: Start here
title: Your first plugin
tagline: Build and test a local weather tool with no credentials or external calls.
---
A forecast says 20 °C. What is that in Fahrenheit? This example gives the model exactly that operation.

## 1. Scaffold a package

```bash workspace root
pnpm plaios create action weather --yes
pnpm install
```

The creator writes `packages/weather`. Keep the generated TypeScript settings, `src/index.ts` re-export, page and styles. Use the [weather manifest](#anatomy). For a different project, the same CLI accepts `pnpm plaios create input,output inbox --yes` or `pnpm plaios create events,context,approvals safeguards --yes`. Review the declarations for each role. A scaffold is only a starting point.

## 2. Replace the action

```ts src/action.ts
import type {
  Capability,
  CapabilityExecutionContext,
  CapabilityManifest,
  CapabilityResult,
  UIComponentSpec,
} from "@plaios/core/domain";

type Reading = { celsius: number };
type Forecast = { fahrenheit: number; summary: string };

export class WeatherCapability implements Capability<Reading, Forecast> {
  readonly manifest: CapabilityManifest = {
    id: "weather.convert",
    name: "convert_temperature",
    version: "1.0.0",
    description: "Convert a known outdoor Celsius temperature to Fahrenheit.",
    tags: ["temperature", "weather", "celsius", "fahrenheit"],
    inputSchema: {
      type: "object",
      properties: { celsius: { type: "number", minimum: -100, maximum: 100 } },
      required: ["celsius"],
      additionalProperties: false,
    },
    execution: { idempotent: true, timeoutMs: 1000 },
    examples: [{ request: "What is 20 °C in °F?", arguments: { celsius: 20 } }],
  };

  uiComponents(): readonly UIComponentSpec[] {
    return [];
  }

  docs(): string {
    return "Convert a known reading from -100 to 100 °C. Ask for the value if missing. This tool cannot fetch forecasts.";
  }

  async execute(
    input: Reading,
    context: CapabilityExecutionContext,
  ): Promise<CapabilityResult<Forecast>> {
    context.signal?.throwIfAborted();

    if (!input || !Object.hasOwn(input, "celsius") || Object.keys(input).length !== 1 ||
        !Number.isFinite(input.celsius) || Math.abs(input.celsius) > 100) {
      return {
        success: false,
        error: {
          code: "INVALID_READING",
          message: "Supply just celsius, a number from -100 to 100.",
          retryable: false,
        },
      };
    }

    const fahrenheit = Number((input.celsius * 1.8 + 32).toFixed(1));

    return { success: true, data: { fahrenheit, summary: `${fahrenheit} °F` } };
  }
}
```

The model sees the schema. Your code checks the value again because a caller can supply invalid data. This pure calculation needs no injected service. For a real provider, add a [secret field](#config), cap responses and timeouts, validate the response and forward cancellation.

## 3. Test the public entry

Add `"test": "node --test test/*.test.mjs"` to the generated scripts. Run the build before this test.

```js test/action.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { WeatherCapability } from "../dist/src/index.js";

test("converts a reading and rejects invalid or extra input", async () => {
  const tool = new WeatherCapability();
  const context = { runId: "run", callId: "call", startedAt: new Date() };
  const result = await tool.execute({ celsius: 20 }, context);

  assert.deepEqual(result, { success: true, data: { fahrenheit: 68, summary: "68 °F" } });

  for (const input of [null, {}, { celsius: "20" }, { celsius: 101 }, { celsius: 0, userId: "other" }]) {
    const failure = await tool.execute(input, context);
    assert.equal(failure.success, false);
    assert.equal(failure.error.code, "INVALID_READING");
  }

  const signal = AbortSignal.abort();
  await assert.rejects(tool.execute({ celsius: 0 }, { ...context, signal }), { name: "AbortError" });
});
```

## 4. Check the package

Run every command in the [generator checklist](#generator) and verify the [archive](#ship). The generated package starts private. Local setup can select a linked package before publication. A successful test means the conversion works. Check discovery, the page and the installed host separately before reporting end-to-end success.
