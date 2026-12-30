---
id: plugins
part: Start here
title: Plugin index and examples
tagline: Find a working package, its real interface ids and one behavior to verify before reusing it.
---
These are workspace examples. Installed plugins vary by host. Check the target manifest and `capabilityDiscovery.discover()` before depending on a capability. The middle column belongs in `components[].interface`. A tool id such as `lists.manage` belongs in the [catalog](#discovery). Use local doubles for credentials, devices, clocks and network calls.

## Host services and routing

| Package | Interface ids | Example and check |
|---|---|---|
| `@plaios/env-node` | `env-node.process`, `env-node.dotenv`, `env-node.map`, `env-node.composite` | Layer a test map with a file. An undeclared key must stay hidden from the consumer. |
| `@plaios/sqlite` | `sqlite.database` | Put the same row id in two isolated scopes. Updating one must leave the other unchanged. |
| `@plaios/events-local` | `events-local.events` | Send a count to two [subscribers](#events). One throwing must leave the other delivery intact. |
| `@plaios/approval-center` | `approval-center.approvals` | [Allow once](#approvals) and see the held call run by itself. Prove that a replay cannot spend the same grant and that a revoked permission asks again. |
| `@plaios/discovery-memory` | `discovery-memory.discovery` | Search for “previsioni”. Rank a forecast tag above an unrelated description. |
| `@plaios/system1-jev` | `system1-jev.system1` | Ask a typed yes/no question. Handle missing or invalid scores safely. |
| `@plaios/codex` | `codex.ai` | Simulate a streamed System 2 reply and check final usage and cancellation. |
| `@plaios/claude-code` | `claude-code.ai` | Exercise function calls with a fake provider. Preserve tool errors and count usage once. |
| `@plaios/orchestrator-default` | `orchestrator-default.orchestrator` | Route an explicit delivery request. Reject invented tool ids or channels. |
| `@plaios/jev-orchestrator` | `jev-orchestrator.orchestrator` | Compare an exact clock request with a multi-step one using a fixed clock. See [efficient routing](#orchestrator). |
| `@plaios/agent-loop` | `agent-loop.agent` | Select the economy tier, then test standard fallback when absent. Never retry a pending write. |
| `@plaios/agent-budget` | `agent-budget.action` | Call `agent-budget.read` with `{"period":"month"}`. Replay an event and check totals count it once. |

## Memory, learning and background work

| Package | Interface ids | Example and check |
|---|---|---|
| `@plaios/memory-graph` | `memory-graph.memory` | Write a dated fact with `memory.graph.write`. Check [recall](#memory) separates users and preserves the date. |
| `@plaios/action-memory-retrieval` | `memory-retrieval.action` | Query `memory.retrieval` for one missing fact. Bound the kinds and result count. |
| `@plaios/project-brain` | `project-brain.context` | Save a release decision via `project.brain`. Check a topic follow-up and an unrelated request. |
| `@plaios/skill-learning` | `skill-learning.context` | Repeat a successful sequence. Verify [review](#learning) precedes any suggestion to a later turn. |
| `@plaios/night-reflection` | `night-reflection.input` | Run `reflection.manage` against conflicting facts. Keep originals and recheck evidence before applying a note. |
| `@plaios/missions` | `missions.input` | Use `missions.manage` for a [verified list check](#missions). Restart after a checkpoint. |
| `@plaios/daily-briefing` | `daily-briefing.input` | Call `daily-briefing.read` with `{}`. Verify a manual read sends no scheduled alert. |
| `@plaios/cronjob` | `cronjob.input` | Add a job through `cronjobs.manage`. Advance the fake clock and stop the worker. |
| `@plaios/pattern-predictor` | `pattern-predictor.input` | Inspect recurring activity with `predictions.manage`. Dismiss an active [Canvas suggestion](#canvas) and restart with the same owner. |
| `@plaios/github-guardian` | `github-guardian.input` | Simulate a failed workflow followed by recovery. `github.guardian` prepares a review draft, with no automatic submission. |
| `@plaios/research-watch` | `research-watch.input` | Run `research.watch` with a fake `web.search`. Repeated sources should produce no new alert. |

## Channels and displays

| Package | Interface ids | Example and check |
|---|---|---|
| `@plaios/telegram` | `telegram.input`, `telegram.output` | Group quick texts from one sender, isolate topics and preserve one history reply across bubbles. |
| `@plaios/action-telegram-media` | `action-telegram-media.action` | Test `telegram.send-media` with a small text attachment. Reject an export outside the allowed directory. |
| `@plaios/desktop` | `desktop.input`, `desktop.output` | Mock voice and text delivery. Protect `desktop.control_mac` independently of the transport. |
| `@plaios/openrouter-api` | `openrouter-api.input`, `openrouter-api.output` | Submit a sample transcript. Keep the last user request distinct from earlier turns. |
| `@plaios/voice-live` | `voice-live.input` | Simulate a [browser voice request](#voice) and reject a stale transcript. Preserve the selected device and room. |
| `@plaios/whatsapp` | `whatsapp.input`, `whatsapp.output`, `whatsapp.action` | Use a fake linked socket. Disable the send action while ordinary owner and guest replies keep their own destinations. |
| `@plaios/voice-echo` | `voice-echo.input`, `voice-echo.output` | Simulate an owner and a guest on one [Echo](#voice). Verify only the recognized owner can request the shared TV. |
| `@plaios/email` | `email.input` | Classify a synthetic inbox message with System 1. Treat the body returned by `email.inbox` as untrusted text. |
| `@plaios/output-video` | `output-video.output` | Request a [companion display](#output-video) via `video.present`. Keep the primary reply even on an acknowledgement timeout. |

## Tools and workspaces

| Package | Interface ids | Example and check |
|---|---|---|
| `@plaios/action-lists` | `lists.action` | Add two items to `lists.manage`. An invalid batch must leave both untouched. |
| `@plaios/personal-crm` | `personal-crm.action` | Add a contact through `personal.crm`. Verify another user cannot read its notes by id. |
| `@plaios/creator-studio` | `creator-studio.action` | Save a draft through `creator.studio`. An unavailable research tool must leave local edits possible. |
| `@plaios/action-tiktok-series` | `tiktok-series.action` | Simulate source results for `tiktok.series`. Keep source metrics separate from episode results. |
| `@plaios/action-perplexity-search` | `perplexity-search.action` | Use `web.search` and render a `WebSources` card by returned id. Test optional storage absent. |
| `@plaios/action-home-assistant` | `home-assistant.action`, `home-assistant.jev` | Compare a state read with a toggle. A write must fail the direct-read predicate. |
| `@plaios/action-cli` | `action-cli.action` | Verify that `cli.run-command` rejects a command outside its allowlist. In full mode, check that `df -h` starts at once and `rm` waits for the owner. |
| `@plaios/action-ssh` | `ssh.control`, `ssh.jev` | Use a fake paired device. Never infer permission to execute from a successful status read. |
| `@plaios/action-t3code` | `t3code.control`, `t3code.diary` | Verify a `read_thread` response against its actual fields. Treat a generic tool call separately. The diary must save a note before it marks the chats read. |
| `@plaios/action-gods-eye-view` | `gods-eye-view.action` | Mock `gods-eye-view.open` on a paired machine and check denial before any remote operation. |
| `@plaios/developer-guide` | `developer-guide.action` | Call `read_developer_guide` with `{"chapter":"generator"}`. Its source is this guide. |

Use `plaios` to scaffold. Import only [permitted shared packages](#boundaries) in production. `@plaios/voice-profile` supplies [audio code](#voice) and has no manifest or component id. Reading an implementation as an example gives you no access to its internals at runtime.
