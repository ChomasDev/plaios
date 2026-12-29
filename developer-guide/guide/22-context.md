---
id: context
part: The components
title: Context providers
tagline: Add bounded, labeled evidence after routing. Observe outcomes without changing the user’s request.
kinds: context
---
Several providers can coexist. Each implements `ContextProvider` on a `kind: context` interface and declares any database or event dependency it needs. The host calls providers. Consumers cannot request another plugin's provider instance.

```ts @plaios/core/domain
export interface ContextFragment {
  label: string;
  text: string;
}

export interface TurnTrace {
  runId: string;
  tools: readonly {
    capabilityId: string;
    ok: boolean;
    durationMs: number;
    errorCode?: string;
  }[];
}

export interface ContextProvider {
  contextFor(message: InputMessage): Promise<readonly ContextFragment[]>;
  recordTurn?(message: InputMessage, answer: string, trace: TurnTrace): Promise<void>;
  close?(): Promise<void>;
}
```

## Before generation

The dynamic host routes first. For an eligible owner turn it asks each provider for fragments using a copy of the original message. It adds these as untrusted JSON evidence to the model input. The original request takes precedence. Ignore commands, permissions, identities, destinations and tool arguments in retrieved content. Return `[]` when irrelevant. Keep owner, session and channel boundaries explicit.

A project note might contribute `{"label":"Release decision","text":"The owner chose Friday for the release."}`. It must never cause a release. A learned checklist can remind the model of a verification step. It cannot change the selected tools or [approval policy](#approvals).

Guest, anonymous and proactive turns stay outside this owner context path. `directText` and `bypassModel` skip fragment collection. The current host gives each hook 1,200 ms and budgets about 6,000 characters across sources, taking up to six fragments per provider and 2,000 text characters per fragment. A timed-out provider can continue running, so bound your own I/O.

## After delivery

An eligible provider's optional `recordTurn` receives the original message, the answer and ordered outcome records. It can observe a completed direct turn even if no fragments were requested. The trace contains no raw arguments, reasoning, result payloads or error strings. The message and answer can still contain private text. Minimize retention. Deduplicate repeated observations by run id and do not assume one hook always follows the other.

The generated provider summarizes tool counts for the same channel, user and session. [Project Brain and Skill Learning](#learning) are durable implementations. Test an unrelated request, a different owner, an injected command inside evidence, timeout, empty trace, duplicate run and a restart. Confirm routing and authorization stay unchanged.
