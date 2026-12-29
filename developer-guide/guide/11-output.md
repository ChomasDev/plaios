---
id: output
part: The components
title: Outputs
tagline: Route by description, then let the host deliver through the selected transport.
kinds: output
---
The [orchestrator](#orchestrator) sees only `OutputTarget`, a channel and optional description. The host retains the live output, its formatting guidance and the methods that can send a message.

```ts @plaios/core/domain
export type OutputContent = string | AsyncIterable<string>;

export interface OutputTarget {
  readonly channel: OutputChannel;
  readonly description?: string;
}

export interface OutputInterface extends OutputTarget {
  readonly companion?: boolean;
  open?(): Promise<void>;
  close?(): Promise<void>;
  readonly instructions?: string;
  notifyActivity?(link: ActivityLink): Promise<void>;
  write(content: OutputContent): Promise<void>;
}

export interface ActivityLink {
  readonly url: string;
  readonly inputMessageId: string;
  readonly userId: string;
  readonly sessionId?: string;
  readonly agentCount: number;
}
```

## Streaming and delivery

Support both content shapes. A text result is already complete. When a single destination receives a stream, drain it fully. For several response destinations, the host can collect the stream once and write the resulting string to each. A fixed `additionalOutputs` acknowledgement is a separate message.

```ts src/output.ts
import type { OutputContent, OutputInterface } from "@plaios/core/domain";

export class TerminalOutput implements OutputInterface {
  readonly channel = "terminal";
  readonly description = "Reply to the local terminal session.";
  readonly instructions = "Use plain text suitable for a terminal.";

  async write(content: OutputContent): Promise<void> {
    const chunks = typeof content === "string" ? [content] : content;

    for await (const chunk of chunks) {
      process.stdout.write(chunk);
    }

    process.stdout.write("\\n");
  }
}
```

Use a private local terminal for this example. In a network adapter, bind the destination to the authenticated session, handle backpressure and propagate failures. Do not retry an uncertain send blindly. `open()` is the hook for allocating a transport before input starts. Release it in `close()`, including after a partial startup.

## Routing and formatting

- `description` explains when the router should choose the channel. A destination must exist and be appropriate for this caller. Never silently send private data to another channel when the intended destination is unavailable.
- The host adds the selected channel to `metadata.deliveryOutputChannel` and its formatting guidance to `metadata.instructions`. Keep chat cards out of plain-text outputs. Telegram can split one answer into several bubbles while preserving one history turn.
- `notifyActivity` is an optional silent shortcut to the live work of the conversation that started it. The host issues the link. Send it only to `userId` in that same conversation, and never take a destination from a model.
- `companion: true` marks a separate visual aid. Keep it out of primary and additional text destinations. [Output Video](#output-video) implements `DisplayOutput` and exposes `video.present`. Its ordinary `write` rejects delivery.

Test a plain string, a multi-chunk stream, a failed write, a wrong recipient, duplicate delivery and clean shutdown. For combined transports, verify input and output share the right session after reload.

A paired output uses the [same input instance](#injection) throughout its lifetime. Give a separately controllable send action its own manifest role with `required: [input]`. Verify that disabling that role removes tool access while keeping replies and reconnection available. Never initialize another socket in a paired role.
