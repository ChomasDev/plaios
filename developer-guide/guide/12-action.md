---
id: action
part: The components
title: Capabilities and actions
tagline: A typed operation with a strict schema, a policy and a result the caller can verify.
kinds: action
---
An `action` implements `Capability`. Another role can implement it too. For example, Mission Control is an input and the `missions.manage` capability. The host registers the capability. No plugin registers itself.

```ts @plaios/core/domain
export interface Capability<TInput = unknown, TOutput = unknown> {
  readonly manifest: CapabilityManifest;
  initialize?(): Promise<void>;
  canHandleReadOnly?(text: string): boolean;
  execute(input: TInput, context: CapabilityExecutionContext): Promise<CapabilityResult<TOutput>>;
  uiComponents(): readonly UIComponentSpec[];
  docs(): string;
}

export interface CapabilityExecutionContext {
  runId: string;
  callId: string;
  sessionId?: string;
  userId?: string;
  startedAt: Date;
  signal?: AbortSignal;
  attachments?: AttachmentReader;
  metadata?: Readonly<Record<string, unknown>>;
}

export type CapabilityResult<T = unknown> =
  | { success: true; data: T }
  | { success: false; error: { code: string; message: string; retryable?: boolean; details?: unknown } };
```

## Write a runtime manifest

The [complete example](#quickstart) shows the required fields. Choose a stable `id`, a unique provider-safe function `name`, a precise `description` and a strict object `inputSchema`. Require every property, use nullable values where needed and set `additionalProperties: false`, including nested objects. Validate again at execution. Keep `version` stable until the tool contract changes. The manifest also supports `outputSchema`, `permissions`, `tags`, `examples` and `execution`.

| Field | How to use it |
|---|---|
| `tags`, `examples` | Give [discovery](#discovery) useful search terms and realistic arguments. |
| `execution.timeoutMs` | State a bound. Enforce timeouts in your I/O and pass `context.signal`. |
| `execution.idempotent` | Set true only when every operation can be safely repeated. |
| `execution.idempotentActions` | List exact safe values of `input.action` for mixed tools. Personal Lists uses `["list","show"]`. Adding or removing an item stays outside that list. |
| `execution.ownerOnly` | Require the configured owner's authenticated identity for every operation, including reads. |
| `execution.approvalUnless` | Require approval except for exact named read operations. Set the `field` and `values` on the runtime manifest. |
| `permissions: ["attachments.read"]` | Read the calling owner's [current images](#assets) through `context.attachments`. |
| `execution.requiresApproval` | Set true for protected changes. Require the [host gate](#approvals) even on nested calls or retries. |

A capability that runs commands can also [describe each call](#approvals) with `approvalSubject`, so the owner reads the exact action and plain reads start at once.

Permissions and descriptions cannot authorize an operation. Never accept a caller identity, approval flag or target override as proof. Check the trusted context and resource ownership before reading or changing private data. A sensitive operation can require approval even if an earlier read was allowed.

## Return a verifiable result

- Use small, cloneable data with stable fields. `lists.manage` returns `open` so [a mission](#missions) can compare `open.length` with zero. A concise `summary` helps a direct reply.
- Return a stable error code and a safe message for expected failures. Mark a failure retryable only when another attempt is safe. Propagate pending or denied approvals without further work. Never return credentials, provider stacks or raw command logs.
- Provide [docs()](#ai-docs) and [uiComponents()](#chat-components). Return `[]` when you have no chat components. Make essential setup safe on first use and release resources on close.

## Startup and shared transports

The host awaits `initialize()` on the enabled capability before it starts listening. Use it to prepare private storage or resume confirmed work. Clean up after partial startup. A [paired action](#injection) shares the transport instance with the input but owns tool registration separately. Disabling the action must remove the tool from discovery and keep ordinary replies working.

## Direct execution

A tool tagged `direct` must understand `{ text, history? }` from the agent loop. Only opt into `direct-read` as well if a pure, conservative `canHandleReadOnly(text)` identifies a single unambiguous read. Recheck the request inside execution and refuse a change on the read path. Never treat a tag, a predicate or `metadata.bypassModel` as permission. See [efficient routing](#orchestrator) for the selection rules.
