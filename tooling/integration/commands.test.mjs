import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

import { DynamicRuntime } from "../../app-dynamic/dist/src/runtime.js";
import { makeCommandFixture } from "./commands.mjs";

const approvals = "approvals:approval-center";

test("A command waits for the owner, runs by itself once allowed, and «Sempre» lasts until the script changes", async (t) => {
  const fixture = await makeCommandFixture();
  const runtime = new DynamicRuntime(fixture.folder, fixture.runtimeRoot, fixture.configPath, fixture.config);
  t.after(async () => {
    await runtime.close();
    await fixture.clean();
  });
  await runtime.load();
  assert.deepEqual(runtime.snapshot().components.filter((item) => item.runtimeError), []);

  const continued = [];
  runtime.onContinued = async (_sessionId, question, work) => continued.push({ question, text: (await work()).text });
  const ask = async (...command) => (await runtime.chat("Esegui: " + JSON.stringify(command), "qa-commands")).text;
  const ran = () => readFile(join(fixture.folder, "ran.txt"), "utf8").catch(() => "");
  const answer = async (choice) => {
    const [item] = (await runtime.homeItems()).filter(({ instanceId }) => instanceId === approvals);
    const count = continued.length;
    assert.equal(await runtime.settleHomeItem({ instanceId: approvals, id: item.id, choice }), true);

    for (let attempt = 0; choice !== "denied" && continued.length === count && attempt < 200; attempt++) await delay(20);

    return { item, last: continued.at(-1) };
  };

  // A plain read needs nobody. Another call of the tool goes on while the first one waits.
  assert.match(await ask("ls", "job.py"), /^Eseguito: .*job\.py/);
  assert.match(await ask("python3", "job.py", "lunedì"), /^Aspetto il tuo permesso \(APPROVAL_REQUIRED\)\. Intanto ho guardato la cartella: job\.py\./);
  assert.equal(await ran(), "");

  const once = await answer("granted");
  assert.equal(once.item.code, "python3 job.py 'lunedì'");
  assert.equal(once.last.question, "Approvato: `python3 job.py 'lunedì'`");
  assert.match(once.last.text, /^Fatto\..*"exitCode":0,"stdout":"aggiunto lunedì"/);
  assert.equal(await ran(), "lunedì\n");

  // Once means once.
  assert.match(await ask("python3", "job.py", "lunedì"), /^Aspetto/);
  const always = await answer("always");
  assert.match(always.item.detail, /«Sempre» vale per python3 .*job\.py con qualsiasi argomento/);
  assert.match(await ask("python3", "job.py", "martedì"), /^Eseguito: .*aggiunto martedì/);
  assert.equal(await ran(), "lunedì\nlunedì\nmartedì\n");

  // Other code, or a changed script, is a different permission.
  assert.match(await ask("python3", "-c", "open('ran.txt', 'a').write('inline')"), /^Aspetto/);
  await answer("denied");
  await writeFile(join(fixture.folder, "job.py"), "open('ran.txt', 'a').write('changed')");
  assert.match(await ask("python3", "job.py", "mercoledì"), /^Aspetto/);
  await answer("denied");
  assert.equal(await ran(), "lunedì\nlunedì\nmartedì\n");

  // A command that fails is an answer, not a dead tool.
  assert.match(await ask("sh", "-c", "exit 3"), /^Aspetto/);
  assert.match((await answer("granted")).last.text, /"exitCode":3/);
});
