import assert from "node:assert/strict";
import test from "node:test";

import { parseCreateArguments, parsePluginKinds } from "../src/cli.js";

test("parses positional create arguments with multiple kinds", () => {
  assert.deepEqual(parseCreateArguments(["input,output", "telegram", "--yes"]), {
    kinds: ["input,output"],
    name: "telegram",
    yes: true,
    help: false,
  });
});

test("parses repeated named kind arguments", () => {
  assert.deepEqual(
    parseCreateArguments([
      "--kind",
      "system2",
      "--kind",
      "memory",
      "--name",
      "browser",
      "--root",
      "../plaios",
    ]),
    {
      kinds: ["system2", "memory"],
      name: "browser",
      root: "../plaios",
      yes: false,
      help: false,
    },
  );
});

test("normalizes, validates, and deduplicates interface kinds", () => {
  assert.deepEqual(parsePluginKinds(["input, output", "input"]), [
    "input",
    "output",
  ]);
  assert.deepEqual(parsePluginKinds(["1,2"]), ["input", "output"]);
  assert.throws(() => parsePluginKinds(["invalid"]), /Unknown plugin kind/);
});

test("adds provider kinds without renumbering existing choices or losing the ai alias", () => {
  const parsed = parseCreateArguments(["-k", "events,context", "-k", "approvals", "guard", "-y"]);

  assert.equal(parsed.name, "guard");
  assert.deepEqual(parsePluginKinds(parsed.kinds), ["events", "context", "approvals"]);
  assert.deepEqual(parsePluginKinds(["ai,system2,11,12,13,14"]), [
    "system2",
    "env",
    "events",
    "context",
    "approvals",
  ]);
  assert.throws(() => parseCreateArguments(["events", "guard", "extra"]), /Unexpected argument/);
});
