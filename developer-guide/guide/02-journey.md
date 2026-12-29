---
id: journey
part: Start here
title: One message, start to finish
tagline: Follow “show my shopping list on the TV” through an owner turn, then compare the guest path.
---
An owner asks for a visual answer from a paired device. The shopping list and the screen live in different packages. Here is how they work together through the scoped host contracts.

## 1. Establish who is asking

The [input](#input) authenticates the sender, derives the session and supplies the channel, device or room it actually observed. Preserve the request. A model argument, pasted transcript or remembered instruction cannot select an owner or authorize a shared screen. Turns in one session run in order.

## 2. Add supporting evidence

[Memory](#memory) supplies recent session history and a bounded selection of the user's memories. Keep the current request separate from recalled text. Routing uses the current utterance, typically in `metadata.originalText`. Protocol expansion can affect routing, so keep trusted delivery intent tied to the real origin. Store working history separately from durable facts.

## 3. Choose a route

The [orchestrator](#orchestrator) sees `OutputTarget[]` and capability descriptions. In this example it keeps the original channel and selects `lists.manage` and `video.present`. A local clock question could instead finish with `directText`. An unambiguous single read can take the direct path. This two-tool request needs the normal [agent loop](#agent).

## 4. Check every call

After routing, the host can add labeled evidence from [context providers](#context) to an eligible owner turn. The loop gets the chosen capabilities through the [catalog](#discovery). The host checks caller, turn and [approval policy](#approvals) before each execution, including a nested call. Read the owner's list with `{"action":"show","listName":"Shopping","items":null}`. A failed read must never become an invented list.

## 5. Present and reply

For the requested visual aid, call [show_on_screen](#output-video) with just the content. The companion resolves one authorized screen. Acknowledge receipt only after the receiver accepts the frame. If it is offline or ambiguous, explain that on the original channel. Ordinary [outputs](#output) handle the text or stream.

## 6. Record outcomes

Save the assistant's reply and apply accepted memory proposals. A deferred proposal can run after delivery. A context provider can receive a compact `TurnTrace` for [learning](#learning). [Events](#events) carry bounded outcomes for observers such as Agent Budget. A [Main summary](#main-directory) can show the latest status without opening a management page.

## Closed guest turns

For a guest the input supplies its own instructions and explicit capability allowlist, empty by default. Keep only that guest's session history. Skip owner recall, protocols, context, training, normal routing, implicit tools and durable memory extraction. Reply on the same channel. A guest cannot use nested calls to enlarge the allowlist. Personal plugins must still reject unauthorized users themselves.

## Background work

A [mission](#missions) runs fixed, checked steps independently of the chat. A worker sending a finished notification marks it proactive and notification-only and names a private destination. Verify that the host delivers it directly. Never turn event data or a notification into another model instruction.
