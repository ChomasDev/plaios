---
id: input
part: The components
title: Inputs and guest turns
tagline: Establish the sender and session before giving the host a message.
kinds: input
---
Telegram, voice, the HTTP adapter and cron all implement `InputInterface`. A background worker can use the same lifecycle for scheduled checks. Declare the services it uses on that interface.

```ts @plaios/core/domain
export interface InputInterface {
  readonly channel: InputChannel;
  start(listener: InputListener): Promise<void>;
  stop(): Promise<void>;
}

export type InputListener = (message: InputMessage) => void | Promise<void>;

export interface GuestPolicy {
  instructions: string;
  capabilityIds?: readonly string[];
}

export interface InputMessage {
  id: string;
  channel: InputChannel;
  sessionId: string;
  userId?: string;
  text: string;
  attachments?: readonly InputAttachment[];
  createdAt: Date;
  metadata?: Readonly<Record<string, unknown>>;
  guest?: GuestPolicy;
}
```

## From transport to identity

Verify the sender before constructing a message. Bound the body, authenticate the transport, validate text and attachments and map the external sender to a stable internal identity. Generate a unique message id. Separate sessions by channel, sender and thread. Do not copy identity, guest instructions, tool lists, device, room, forwarding flags or arbitrary metadata from a request body.

For a public help desk, use this adapter function **after** verifying the sender and validating the text. The adapter supplies a fixed policy and no tools.

```ts src/input.ts
import type { InputMessage } from "@plaios/core/domain";

export function guestQuestion(verifiedSender: string, thread: string, text: string): InputMessage {
  return {
    id: crypto.randomUUID(),
    channel: "helpdesk",
    sessionId: JSON.stringify(["helpdesk", "guest", verifiedSender, thread]),
    text,
    createdAt: new Date(),
    guest: {
      instructions: "Answer public opening-hours questions. Take a message for anything else.",
      capabilityIds: [],
    },
  };
}
```

Leaving out `userId` alone never activates guest mode. Set `guest` for every non-owner you accept. If identity cannot be established, reject the message or use an isolated guest policy. Never reuse an owner session. A guest sees its own working history, receives no owner context or automatic tools and needs an [output](#output) on the same channel. Every nested call must stay within the allowlist. Test two guest conversations and the owner's with similar text.

## Run and release

- The supervisor calls `start(listener)`. It can resolve after installing a listener or wait for a polling loop. A failed start triggers cleanup and a retry after one second. Handle errors in later callbacks yourself.
- Await the listener when ordering replies matters. Telegram queues bursts by conversation, keeps topics separate and rotates a session on `/new`. Several reply bubbles still form one answer in history.
- Make `stop()` idempotent. Cancel outstanding polls and timers, unsubscribe, close sockets and settle pending work before a restart. Avoid two workers, listeners or live writers for one source.
- For a finished private alert such as a changed [briefing](#main-directory), supply the owner's trusted `userId` and `metadata` with `proactive: true`, `notificationOnly: true` and an explicit `preferredOutputChannel`. Verify direct delivery support and refuse a missing destination. An ordinary scheduled prompt can require model work.
- Supply observed device and room metadata only from the trusted adapter for [display routing](#output-video). A channel name alone does not authenticate a user. [Live Voice and Echo](#voice) run their own voice sessions and pass the current utterance to the protected catalog. Keep recognition and guest restrictions in the input.

## One linked device with three roles

The [WhatsApp example](#plugins) has an input, an output and a separately enabled send action. A single class explicitly implements `InputInterface`, `OutputInterface` and `Capability`. Declare constructor services and linked account settings on the input. Pair each consumer with the same class and entry using `required: [input]`. See [injection](#injection) for selecting the right input when several devices use the same class.

Key deduplication and pending replies by conversation and message. Invalidate previous callbacks and timers when stopping or reconnecting. Never re-send a message with an uncertain outcome. A paired output replies to the active chat. Enabling the action permits an owner request to send to a different recipient, subject to the gate. Disabling the action removes the tool from discovery. Test this without a real socket.

WhatsApp defaults to guests off. If guests are enabled, give them a distinct session and only verified public, idempotent search capabilities from the [catalog](#discovery). An absent catalog, unknown permission or approval policy must leave the tool unavailable. Neither a phone number in the text nor a model argument establishes ownership.

> **Careful** Guest safety rests on the model having no tools of its own. A System 2 with built-in tools (Codex, even in its read-only sandbox, can read files) can still be talked into using them. Use a model without built-in tools for inputs that accept guests.
