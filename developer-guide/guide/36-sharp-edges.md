---
id: sharp-edges
part: Superpowers
title: Sharp edges and recovery
tagline: Check these failure modes before calling a plugin ready.
---
Use these symptoms to find the smallest fix. Preserve the failing case as a test.

| Symptom | Check |
|---|---|
| The constructor has no service | Check [required and optional](#injection), the actual option name, provider availability and load order. A missing required service prevents activation. |
| A paired output or action lost its session | Pair the same package, entry and class with `required: [input]`. Choose `inputInstance` for several matching inputs. An identical class name alone is insufficient. |
| A disabled action is still visible | Give one [linked adapter](#input) matching declarations on all roles. Verify registration belongs to the action and teardown happens once. |
| A publication fails after the chat completes | Admit the job during the owner request with [AssetJobs](#assets). Await its work, persist the provider handle and honor cancellation. |
| An attachment retry needs another approval | The [gate](#approvals) checks the ordered image bytes. Reattach exactly the approved images. |
| The instance fails before construction | Check the named export, reserved config keys, allowed environment names and normalized [database namespace](#database). |
| Tool lookup works but execution fails | A descriptor from the discovery index is inert. Use the scoped [catalog](#discovery) in an allowed context. A stale component, finished turn or guest policy can reject a call. |
| Approval seems to have disappeared | Confirm the owner, tool, version, exact arguments and deadline. A grant is [single-use](#approvals) even when execution fails. |
| A plugin cannot see remembered data | Verify trusted identity, channel, session, namespace, kind and limits. Never remove filters to make a test pass. |
| A background check repeats a change | Inspect durable checkpoints and idempotency. An uncertain operation needs verification before more work. |
| Two displays look eligible | Narrow the binding. A [companion screen](#output-video) requires exactly one match. Acknowledgement timeout means unconfirmed. |
| Main shows an unavailable summary | Keep [mainSummary](#main-directory) small, owner-scoped and read-only. Check timeout, schema and recursion. |
| The standalone page fails | Check the encoded instance id, Main, `webPort` conflicts and the actual web export. A healthy listener alone cannot establish page health. |
| A chat card is missing | Check the enabled web entry, host [OpenUI declaration](#chat-components), unique names and matching `openui` renderer. Only data-backed cards need a bridge. |
| A Canvas widget is missing | Check the [explicit opt-in](#canvas) and exact named export. `scene` requires `Scene` and `chat` requires `Chat`. |
| An old prediction cannot be opened | Verify the trusted host owner and the instance's persistent owner binding. Preserve the previous database. Use a fresh namespace for a different owner. |
| A voice request cannot show a card | Verify the [voice adapter](#voice), current owner utterance, catalog access, room and receiver binding. A guest or stale utterance must fail. |
| Reload leaves a port or timer active | Make cleanup idempotent and settle pending work. Do not rely on `initialize()` for essential capability setup. Use output `open()` and input `start()` as appropriate. |

Use one active memory, database, discovery, agent and orchestrator. Avoid duplicate gates. A configured approval gate that cannot be resolved safely blocks execution. Check startup diagnostics and [validate the archive](#ship) before release.
