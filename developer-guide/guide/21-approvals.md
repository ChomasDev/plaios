---
id: approvals
part: The components
title: Approvals and protected calls
tagline: Stop before a side effect. Only the authenticated owner can allow it, once or permanently.
kinds: approvals
---
Mark a protected capability with `execution: { requiresApproval: true, idempotent: false }` on the **runtime** manifest. Use the actual idempotency of the operation. The host owns the gate and checks each execution through the catalog, including direct and nested calls. A plugin cannot grant approval. Never add `approvals` to a consumer's constructor dependencies.

```ts @plaios/core/domain
export interface ApprovalRequest {
  manifest: CapabilityManifest;
  context: CapabilityExecutionContext;
  input: unknown;
  attachmentDigest?: string;
  verifiedRead?: boolean;
  subject?: ApprovalSubject;
}

export interface ApprovalSubject {
  readOnly?: boolean;
  preview?: string;
  scope?: { key: string; label: string };
}

export type ApprovalDecision =
  | { status: "allowed" }
  | { status: "pending"; approvalId: string }
  | { status: "denied"; reason: string };

export interface ApprovalGate {
  authorize(request: ApprovalRequest): Promise<ApprovalDecision>;
  close?(): Promise<void>;
}
```

## One owner, one operation, one use

1. An owner requests a protected change. The host prepares a copy of the input and trusted context. A missing required gate, failed configured gate or failed authorization must deny execution.
2. `@plaios/approval-center` returns `pending`. The catalog returns `APPROVAL_REQUIRED` with `error.details.approvalId`. Stop before execution. Direct the owner to Main, where the request shows on the home, in the chat and in Approval Center. A denial returns `APPROVAL_DENIED`.
3. Only the authenticated owner controls **Only this time**, **Always** or **Deny** through the gate's protected management page. A tool, chat card, event subscriber or other plugin cannot call a grant API. Never interpret a chat “yes”, id, `approved` argument, flag or remembered procedure as a grant.
4. When the call came from the agent, the host holds it. After the owner allows it, the host submits that same call to the gate, runs it and lets the agent go on with the same request on the same channel. A held call runs at most once and is dropped when denied. Calls from voice and calls with images are not held: submit them again. A [mission](#missions) wakes on the matching event and submits its own call. Only `allowed` may execute. The grant is consumed before execution and stays spent even if the operation fails or is cancelled.

Approval Center binds a grant to the owner, capability id, function name, version and canonical JSON input. Object key order can differ. Value types, string contents and array order must match. The original expiry does not move on retry or approval. The default window is 600 seconds. A denial blocks identical retries until expiry. Guest, anonymous, missing or different owners cannot obtain or use a protected grant.

When a tool receives [images from the message](#assets), the host adds `attachmentDigest` to the approval request. The gate receives the digest without the reader, bytes or file paths. Changing the images, their order or their presence requires a new approval.

## Describe the exact call

A capability that runs commands or other open-ended actions can implement `approvalSubject(input)`. The host asks the capability itself, never the model, and passes the answer to the gate as `subject`.

```ts approval subject of a command
approvalSubject({ command, args }: Input): ApprovalSubject {
  const line = [command, ...args].join(" ");

  return {
    readOnly: onlyReads(command, args),
    preview: line,
    scope: { key: JSON.stringify([command, ...args]), label: line },
  };
}
```

- `readOnly` lets a gate start the call at once. Return true only for a known command with known arguments. Everything you do not recognize is a change.
- `preview` is what the owner reads before answering. Show the whole action. It is stored, so leave out credentials.
- `scope` is what a permanent permission covers. Calls with the same `key` count as the same action. `label` says it in words. Keep it narrow: `@plaios/action-cli` covers a script with any arguments only while the contents of the script stay the same.

The method must have no effect and no network access. If it throws, the owner is asked without a preview. An explicit `requiresApproval` and `protectedCapabilityIds` still win over `readOnly`.

## Mixed operations

```ts runtime policy for owner-only media
execution: {
  ownerOnly: true,
  approvalUnless: { field: "operation", values: ["list", "get", "job_status"] },
  idempotent: false,
}
```

The host compares the selected own field (`action` or `operation`) on the detached arguments before calling the gate. The value must match exactly. Unknown, malformed or missing operations require approval. An explicit `requiresApproval: true` wins. The gate receives the resolved boolean and can impose additional rules. Avoid side effects in every listed read. Test a new operation with no existing exception.

## Policy and verification

The installed gate can protect more operations than the tool requested. For example, Approval Center protects the SSH family, with narrow structured read exceptions such as `ssh.control` status. `protectedCapabilityIds` can add exact ids. Only the host can supply `verifiedRead` for the exact original request on a trusted direct-read path. The current gate's natural-language exception is specific to `home-assistant.jev`.

The CLI's generated approval provider has a different starting policy. It denies unless `execution.requiresApproval` is explicitly false and has no granting mechanism. Choose one gate and verify the actual policy installed. Never weaken a protected tool to accommodate a scaffold.

Test pending with zero side effects, denial, expiry, altered input, version change, a foreign user, a missing gate, a nested call and two concurrent attempts to spend one grant. At most one may reach the operation. Keep previews redacted and grant state durable.
