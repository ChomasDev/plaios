---
id: missions
part: Superpowers
title: Missions and verification
tagline: Keep working after a turn with fixed inputs, durable checkpoints and evidence of completion.
---
“Tell me when the Shopping list is empty” calls for a background check. Use `@plaios/missions` when the user explicitly requests continuing work. The interface `missions.input` serves an input worker, the `missions.manage` capability (`manage_missions`) and a Main summary. It requires `database` and `discovery` and optionally uses `events`.

## A verifiable goal

Install Personal Lists, configure one worker with a private destination and allow exactly `lists.manage:show` in `allowedCalls`. First verify that the list exists and the successful result contains an `open` array. Use the actual tool's schema.

```json manage_missions arguments
{
  "action": "create",
  "id": null,
  "goal": "Tell me when the Shopping list is empty",
  "deadline": null,
  "dependsOn": null,
  "waitFor": null,
  "steps": [
    {
      "title": "No items left to buy",
      "capabilityId": "lists.manage",
      "inputJson": "{\"action\":\"show\",\"listName\":\"Shopping\",\"items\":null}",
      "path": "open.length",
      "equals": 0
    }
  ]
}
```

A successful tool call alone proves nothing about the goal. Compare the dotted path **inside the returned data** with the exact typed value. Numeric `0` differs from the string `"0"`. Never evaluate code or take new arguments from the response. A queued mission is still pending. Read it with `list` and `get`, then use `pause`, `resume` or `cancel` on its returned id.

## Plan, wait and recover

- Define one to eight fixed steps. Pin the operation and validate its manifest, version and retry policy again before dispatch. Reject credentials, identity overrides, wildcards, recursion and instructions embedded in emails, tool results or event payloads.
- `dependsOn` names existing missions for the same user. A `waitFor` such as `{"type":"research.changed","source":"input:research","correlationId":"watch-id"}` requires the event bus, those exact fields and the same owner. A stored match survives restart. Live events while stopped can be missed.
- Only allowlisted targets declaring `idempotent`, the exact `idempotentActions` value or `requiresApproval` qualify. Call through the catalog as the original user. A pending [approval](#approvals) pauses work. A matching grant event can wake a worker to retry the same input through the gate. Without the bus, resume after approval. Denial ends the operation.
- Persist the running state before dispatch and advance a checkpoint only after verification. Bound attempts, backoff, per-call time and the overall deadline. Retry only safe idempotent work. An interrupted non-idempotent step may be `uncertain`. Inspect the external outcome before any new attempt.
- Stop timers and request cancellation during shutdown. Use a single live writer per namespace. Send only a small private notification after saving the result. A failed alert cannot reverse a verified checkpoint.

## Test with a clock

Return one open item, restart the worker and return none. Assert one verified result. Then try the wrong type, a missing path, a foreign dependency, a mismatched event, a timeout and an interrupted write. Confirm no step can grant its own approval, exceed its budget or run after cancellation.
