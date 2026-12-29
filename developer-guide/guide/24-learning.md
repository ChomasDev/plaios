---
id: learning
part: Superpowers
title: Learning and review
tagline: Keep confirmed project facts, proposed skills and reviewed memory changes distinct.
---
Three plugins use different evidence and review paths. None grants authority, generates executable code or installs another plugin. Keep the current user request and normal checks in charge.

## Project Brain

`project-brain.context` requires a database and can publish events. Use `project.brain` for explicitly confirmed facts, decisions, topic branches and keyword reminders. For “Remember that the Atlas release needs two reviewers”, a confirmed decision can look like this.

```json project_brain arguments
{
  "action": "decision",
  "project": "Atlas",
  "text": "Release requires two reviewers.",
  "trigger": null,
  "expiresAt": null,
  "cooldownHours": null,
  "id": null
}
```

A follow-up about Atlas can receive a bounded excerpt. A reminder matches a later message and observes cooldown and expiry. A scheduled alert belongs to a scheduler. Set `historyLimit: 0` to stop automatic excerpts and hide existing ones. This does not erase original chats, project records or [host memory](#memory). Test unrelated topics and a second user.

## Skill Learning

`skill-learning.context` uses a scoped database and optional events. A repeated successful sequence of two to eight tools, or an eligible correction after a multi-step turn, can propose a short checklist. For example, searching sources and then saving a brief twice can suggest a verification order. Only [trace outcomes](#context) and bounded derived evidence should inform a procedure. Exclude guests, anonymous and proactive turns. Keep raw text, answers, commands and arguments out of learned profiles.

Call `skills.manage` with `{"action":"suggestions","id":null,"revision":null}`. The model can list, inspect, pause or dismiss. Activation, reactivation, feedback and rollback belong to the owner page. A new revision stays pending until the owner reviews that exact version. A match can then add a single advisory fragment. An approved checklist cannot approve a tool call.

Check repeated run ids, a failed sequence, a correction in a different session, a stale approval and rollback. Count explicit helpfulness separately from observed tool success. A repeated pattern alone does not prove a preference.

## Night Reflection

`night-reflection.input` requires `database` and `memory` and optionally uses `events`. Its clock is opt-in. The `reflection.manage` tool accepts `{"action":"run"}` or `{"action":"status"}`. It can propose duplicates, contradictions, consolidations or procedures. Only the owner page can schedule reviews, apply a note or dismiss it.

Re-read evidence before applying a change. If an owner, source id, date, kind or text has changed, reject the stale decision. Preserve original memories, save a reviewed note once and show counts in [Main](#main-directory). Test a lost write acknowledgement and verify a second attempt cannot create a duplicate or overwrite a different note.
