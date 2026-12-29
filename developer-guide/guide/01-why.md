---
id: why
part: Start here
title: Plugins all the way down
tagline: Replace the parts behind a contract while the host keeps control of the wiring.
---
A model, a memory store, a router and a Telegram adapter can all be PLAIOS plugins. Each package describes its interfaces in `agent-os.package.yaml`. The host loads the selected implementations and connects them through public contracts.

Suppose you're building a morning briefing. You need to know about failing checks and pending missions. Do you need to open GitHub Guardian's tables, run Mission Control or load their dashboards? No. Declare `main`, read the owner's compact summaries and compose a private briefing. Both plugins can change their storage tomorrow and your briefing still works.

## Three rules that make this possible

- **Implement the role.** Import the interface from `@plaios/core/domain`. A package can serve several roles. Each registered class declares all the contracts it implements and each interface has a [page](#pages).
- **Ask for the services you use.** Declare them under `required` or `optional` on the consuming interface. The host chooses the implementations. No plugin imports another plugin.
- **Respect the caller.** The host owns identity, routing, capability registration and policy. Your plugin validates its inputs, limits access to the caller's data and reports only what it verified. Install trusted code. These [boundaries](#boundaries) provide no operating-system sandbox.

Start with [one message](#journey), explore [the map](#dg-map-title), or choose a real implementation in the [plugin index](#plugins). If you are generating code, follow the [generator checklist](#generator) before you scaffold.
