import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "puppeteer-core";

import { makeFixture, reservePort } from "./local-runtime.mjs";

const executablePath = [
  process.env.PLAIOS_CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((path) => path && existsSync(path));

assert.ok(executablePath, "Set PLAIOS_CHROME to an installed Chrome or Chromium executable.");
const errors = [];
const allowed = new Set();
/** The system page asks the registry for newer versions, and the fixture has none. */
const needsRegistry = (url) => url.includes("/api/store/package?");

async function openPage(browser, url, width = 1280) {
  const page = await browser.newPage();
  page.setDefaultTimeout(10_000);
  await page.setViewport({ width, height: 900 });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    const target = new URL(request.url());
    if (allowed.has(target.origin) || ["about:", "blob:", "data:"].includes(target.protocol)) {
      return request.continue();
    }

    errors.push("Unexpected request to " + target.origin);
    return request.abort();
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !needsRegistry(response.url())) {
      errors.push(response.status() + " " + new URL(response.url()).pathname);
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !needsRegistry(message.location().url ?? "")) errors.push(message.text().slice(0, 250));
  });

  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}

async function visiblePanel(page, id) {
  await page.waitForFunction((id) => {
    const surface = document.querySelector(".app-body");
    return surface?.dataset.instanceId === id && surface.innerText.trim()
      && !surface.querySelector('[aria-busy="true"]');
  }, {}, id);

  await page.evaluate(() => document.fonts.ready);
  const issue = await page.$eval(".app-body", (node) => {
    const alert = node.querySelector('[role="alert"]');
    if (alert?.textContent?.trim()) return alert.textContent.slice(0, 120);
    const root = document.querySelector(".app-body").closest("main") ?? document.documentElement;
    if (root.scrollWidth > root.clientWidth + 2) return "content overflows by " + (root.scrollWidth - root.clientWidth);
  });

  if (issue) errors.push(id + " @ " + page.viewport().width + " · " + issue);
}

async function inspectPanels(page, ids) {
  for (const width of [1280, 320]) {
    await page.setViewport({ width, height: 844 });
    for (const id of ids) {
      await page.evaluate((id) => { location.hash = "#main/" + encodeURIComponent(id); }, id);
      await visiblePanel(page, id);
    }
    console.log("Opened", ids.length, "panels at", width, "pixels.");
  }
}

async function clickText(page, selector, text) {
  const found = await page.waitForFunction((selector, text) =>
    [...document.querySelectorAll(selector)].find((node) => node.innerText.trim() === text), {}, selector, text);
  await found.asElement().click();
}

async function openApp(page, search) {
  await page.click('header [aria-haspopup="dialog"]');
  await page.type('[role="dialog"][aria-label="App"] input', search);
  await page.keyboard.press("Enter");
  await page.waitForSelector('[role="dialog"][aria-label="App"]', { hidden: true });
}

async function agents(page) {
  await page.waitForFunction(() => document.querySelector("h1")?.innerText.includes("nessun agente al lavoro"));
  await page.type('[role="combobox"]', "Buongiorno, " + "questa richiesta occupa molte righe ".repeat(60));
  await page.keyboard.press("Enter");

  await page.waitForFunction(() => location.hash.startsWith("#agent/")
    && document.querySelector('[role="tabpanel"]')?.innerText.includes("risposta locale"));
  await clickText(page, "main button", "Mostra tutto");
  await page.setViewport({ width: 1280, height: 420 });
  await page.waitForFunction(() => {
    let node = document.querySelector('[role="tabpanel"]');
    while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
    return node && node.scrollHeight > node.clientHeight + 40 && node.getBoundingClientRect().bottom <= innerHeight;
  });
  await page.setViewport({ width: 1280, height: 900 });
  await clickText(page, '[role="tab"]', "Log");
  await page.waitForSelector('[role="tab"][aria-selected="true"]');
  await clickText(page, "a", "Chiudi");
  await clickText(page, "main summary", "Finiti, 1");
  await page.waitForFunction(() => {
    const row = document.querySelector('main details[open] a[href^="#agent/"]')?.getBoundingClientRect();
    const todo = [...document.querySelectorAll("main h2")].find((node) => node.innerText === "Da fare")?.getBoundingClientRect();
    return row && todo && row.right <= todo.left;
  });
  await page.waitForFunction(() => [...document.querySelectorAll("main h2")].some((node) => /^(Costi|Consumi)$/.test(node.innerText)));
  console.log("A long task became an agent, scrolled, showed its log and stayed in its column with the costs below.");
}

/** On a phone an app takes the page. Pins and theme survive a reload. */
async function navigate(page) {
  await page.evaluate(() => { location.hash = "#main"; });
  await openApp(page, "mission");
  await visiblePanel(page, "input:missions");

  await page.click('[aria-label="Tieni tra i preferiti"]');
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[aria-label="Togli dai preferiti"][aria-pressed="true"]');
  await page.setViewport({ width: 1200, height: 880 });

  await page.click('header [aria-label^="Impostazioni"]');
  await clickText(page, "nav a", "Sistema");
  for (const [theme, isDark] of [["Scuro", true], ["Chiaro", false]]) {
    await clickText(page, "main button", theme);
    await page.waitForFunction((isDark) => document.documentElement.classList.contains("dark") === isDark, {}, isDark);
  }

  await page.evaluate(() => { location.hash = "#main/input%3Amissions"; });
  await page.waitForSelector('a[aria-label="Gestisci"]');
  await page.click('a[aria-label="Gestisci"]');
  console.log("Launcher, mobile app page, favorites and theme controls verified.");
}

/** The browser writes down what is said. Chrome would send the audio to a remote service, so this one invents it. */
function fakeRecognition() {
  window.webkitSpeechRecognition = window.SpeechRecognition = class {
    start() {
      const result = Object.assign([{ transcript: window.sentence }], { isFinal: true });
      setTimeout(() => this.onresult({ results: [result] }));
    }
    stop() {}
    abort() {}
  };
}

async function voice(page) {
  await page.evaluateOnNewDocument(fakeRecognition);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('button[aria-label="Parla con PLAIOS"]');
  await page.click('button[aria-label="Parla con PLAIOS"]');
  const card = 'section[aria-label="PLAIOS"]';
  const say = async (sentence) => {
    await page.evaluate((sentence) => { window.sentence = sentence; }, sentence);
    await clickText(page, card + " button", "Parla");
  };

  await say("Apri Creator Studio");
  const studio = await page.waitForFrame((frame) => frame.url().includes("#plugin/action%3Acreator-studio"));
  const title = '.creator-workspace input[name="title"]';
  await studio.waitForSelector(title);
  await studio.type(title, "Episodio di prova");

  // Dragging starts on the title and leaves the draft inside alone.
  const app = 'section[aria-label="Creator Studio"]';
  const before = await page.$eval(app, (node) => node.getBoundingClientRect().toJSON());
  await page.mouse.move(before.x + 60, before.y + 24);
  await page.mouse.down();
  await page.mouse.move(before.x - 90, before.y + 64, { steps: 4 });
  await page.mouse.up();
  await page.waitForFunction((app, x, y) => {
    const now = document.querySelector(app).getBoundingClientRect();
    return Math.abs(now.x - x) < 2 && Math.abs(now.y - y) < 2;
  }, {}, app, before.x - 150, before.y + 40);

  await say("Ingrandisci");
  await page.waitForFunction((app) => document.querySelector(app).clientWidth > innerWidth - 40, {}, app);
  assert.equal(await studio.$eval(title, (node) => node.value), "Episodio di prova");
  await say("Riduci");

  // The panel moves into a browser window and comes back with what it was showing.
  const opened = new Promise((resolve) => page.once("popup", resolve));
  await page.click(card + ' [aria-label="Apri in una finestra"]');
  const popup = await opened;
  await page.waitForSelector(card, { hidden: true });
  assert.match(await popup.$eval("body", (node) => node.innerText), /Dimmi cosa serve/);
  await popup.close();
  await page.waitForSelector(card, { visible: true });

  await say("Chiudi");
  await page.waitForSelector(app, { hidden: true });
  await page.click('button[aria-label="Chiudi la voce"]');
  console.log("The voice opened a real plugin, moved it with its draft inside and went through a browser window.");
}

async function updatePort(page, value) {
  const field = 'details input[placeholder="Es. 3210"]';
  const selector = 'details:has(input[placeholder="Es. 3210"])';
  await page.waitForSelector(selector);
  if (!await page.$eval(selector, (element) => element.open)) await page.click(selector + " summary");

  await page.focus(field);
  await page.$eval(field, (element) => element.select());
  await page.keyboard.press("Backspace");
  if (value) await page.type(field, String(value));

  await page.waitForSelector(selector + ' button[type="submit"]:enabled');
  console.log("Submitting port", value);

  const response = page.waitForResponse((response) =>
    response.request().method() === "PUT" && response.url().endsWith("/web-port"));
  await page.click(selector + ' button[type="submit"]');
  assert.equal((await response).status(), 200);
  await page.waitForFunction((selector) => document.querySelector(selector)?.innerText.includes("salvata"), {}, selector);
}

async function standalone(page, browser, previous) {
  const port = await reservePort();
  const url = "http://127.0.0.1:" + port;
  allowed.add(url);

  await updatePort(page, port);
  await assert.rejects(fetch("http://127.0.0.1:" + previous + "/health"));
  const portal = await openPage(browser, url);
  const embedded = await portal.waitForFrame((frame) => frame.url().includes("#plugin/input%3Amissions"));
  await embedded.waitForSelector(".app-body form");
  await portal.close();

  await updatePort(page, null);
  await assert.rejects(fetch(url + "/health"));
  console.log("Standalone panel moved, opened in a frame and disabled.");
}

async function present(page, browser, base) {
  await page.evaluate(() => { location.hash = "#main/output%3Aoutput-video"; });
  await visiblePanel(page, "output:output-video");

  const receiverUrl = await page.$eval(".display-address a", (link) => link.href);
  assert.equal(new URL(receiverUrl).hostname, "127.0.0.1");
  allowed.add(new URL(receiverUrl).origin);
  await page.click('.app-body form:has(.display-choices) button[type="submit"]');
  const code = await page.waitForSelector('output[aria-label="Codice di abbinamento"]');
  const receiver = await openPage(browser, receiverUrl, 390);
  await receiver.waitForSelector("#code", { visible: true });
  await receiver.type("#code", await code.evaluate((node) => node.innerText.replace(/\s/g, "")));
  await receiver.click("#pair");
  await receiver.waitForSelector("#waiting", { visible: true });

  const chat = fetch(base + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "X-Plaios-Client": "mac" },
    body: JSON.stringify({ text: "Mostra sullo schermo la lista da fare", sessionId: "ui-check" }),
    signal: AbortSignal.timeout(10_000),
  }).then((response) => response.text());

  const [answer] = await Promise.all([chat, receiver.waitForSelector("#frame", { visible: true })]);
  assert.match(answer, /Confermato/);
  assert.match(await receiver.$eval("#frame", (element) => element.innerText), /Da fare[\s\S]*Uno[\s\S]*Due/);
  await receiver.click("#dismiss");
  await receiver.waitForSelector("#frame", { hidden: true });
  await receiver.close();
  console.log("The paired web receiver presented and acknowledged a list from Mac chat.");
}

async function approve(page, base) {
  const ask = () => fetch(base + "/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text: "Mostra la lista Spesa", sessionId: "ui-approval" }),
    signal: AbortSignal.timeout(10_000),
  }).then((response) => response.text());

  assert.match(await ask(), /APPROVAL_REQUIRED/);

  const deadlines = [];

  await page.setViewport({ width: 390, height: 844 });
  for (const zone of ["Europe/Rome", "America/New_York"]) {
    await page.emulateTimezone(zone);
    await page.goto(base + "/#main");
    await page.reload({ waitUntil: "domcontentloaded" });
    const deadline = await page.waitForFunction(() => /Approvare: lists\.manage[\s\S]*?(Entro .+)/.exec(document.querySelector("main")?.innerText ?? "")?.[1]);
    deadlines.push(await deadline.jsonValue());
  }
  assert.notEqual(deadlines[0], deadlines[1]);

  await page.evaluate(() => { location.hash = "#main/approvals%3Aapproval-center"; });
  await visiblePanel(page, "approvals:approval-center");
  await page.waitForFunction(() => document.querySelector(".app-body")?.innerText.includes("lists.manage"));
  await page.evaluate(() => { location.hash = "#main"; });
  await clickText(page, "main button", "Solo questa volta");
  await page.waitForFunction(() => !document.querySelector("main").innerText.includes("Approvare: lists.manage"));

  // The conversation goes on by itself, and shows what the owner allowed.
  await page.waitForFunction(async () => {
    const response = await fetch("/api/conversations/item?id=ui-approval");
    const { turns } = await response.json();

    return turns.length === 2 && turns[1].question === "Approvato: `manage_lists`" && /Confermato dopo il permesso/.test(turns[1].answer);
  }, { polling: 100 });

  assert.match(await ask(), /APPROVAL_REQUIRED/);
  await page.setViewport({ width: 1200, height: 880 });
  console.log("The same deadline was localized on two screens and an approval from the home worked exactly once.");
}

async function inspectGraph(page, base, folder) {
  const instance = encodeURIComponent("memory:memory-graph");
  const path = "/api/components/" + instance;
  const graph = await (await fetch(base + path + "/data")).json();
  assert.ok(graph.nodes.length > 0, "Graph must contain the test chat");

  const node = encodeURIComponent(graph.nodes[0].id);
  const opened = await page.evaluate((hash) => {
    location.hash = hash;

    return performance.timeOrigin;
  }, "#component/" + instance + "?node=" + node);

  await page.waitForSelector(".graph-stage .graph-explorer-3d canvas", { visible: true });

  for (const [mode, selector] of [["2D", ".graph-container"], ["3D", ".graph-explorer-3d"]]) {
    await page.$$eval(".graph-toolbar button", (buttons, mode) =>
      buttons.find((button) => button.textContent === mode).click(), mode);
    await page.waitForSelector(".graph-stage " + selector + " canvas", { visible: true });
  }

  assert.equal(await page.evaluate(() => performance.timeOrigin), opened, "The first graph visit reloaded Main");
  console.log("Both graph layouts rendered without reloading Main.");

  const panel = ".graph-image-panel";
  await page.waitForSelector(panel + " button", { visible: true });
  await page.click(panel + " button");

  const file = join(folder, "pixel.png");
  const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  await writeFile(file, Buffer.from(pixel, "base64"));

  const input = await page.waitForSelector(panel + ' input[type="file"]');
  await input.uploadFile(file);
  await page.type(panel + ' input[name="caption"]', "Prova locale");
  await page.click(panel + ' form:has(input[type="file"]) button');

  const saved = panel + ' form:not(:has(input[type="file"]))';
  await page.waitForSelector(saved + " button");
  await page.click(saved + " button");
  await page.waitForFunction(() => document.querySelector(".graph-image-panel img")?.naturalWidth === 1);
  assert.equal(await page.$eval(panel + " img", (image) => image.alt), "Prova locale");

  page.once("dialog", async (dialog) => dialog.accept());
  await page.click(saved + " button.text-destructive");
  await page.waitForSelector(saved, { hidden: true });
  assert.equal(await page.$(panel + ' [role="alert"]'), null);
  console.log("Graph image attached, previewed and removed in the private inspector.");
}

const { values } = parseArgs({ options: { release: { type: "string" } } });
const fixture = await makeFixture({ release: values.release });
let app;
let browser;
try {
  delete process.env.PLAIOS_ADMIN_TOKEN;
  delete process.env.PLAIOS_ADMIN_ORIGIN;
  const host = values.release
    ? pathToFileURL(join(fixture.runtimeRoot, "node_modules/@plaios/app-dynamic/dist/src/index.js")).href
    : "../../app-dynamic/dist/src/index.js";

  const { startDynamicApp } = await import(host);
  app = await startDynamicApp({
    currentDirectory: fixture.folder,
    configPath: fixture.configPath,
    install: false,
    handleSignals: false,
  });
  allowed.add(app.url);
  const ids = (await (await fetch(app.url + "/api/main")).json()).map(({ instanceId }) => instanceId);

  assert.equal(new Set(ids).size, 14, "All expected Main summaries should be present");

  browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ["--disable-background-networking", "--no-default-browser-check"],
    userDataDir: join(fixture.folder, "chrome"),
  });

  // On macOS Chrome's updater can inherit stderr and outlive the browser by several minutes.
  const chrome = browser.process();
  chrome?.once("exit", () => {
    chrome.stdout?.destroy();
    chrome.stderr?.destroy();
  });

  const page = await openPage(browser, app.url);
  await agents(page);
  await voice(page);
  await inspectPanels(page, ids);
  await navigate(page);
  await standalone(page, browser, fixture.webPort);
  await present(page, browser, app.url);
  await approve(page, app.url);
  await inspectGraph(page, app.url, fixture.folder);
  assert.deepEqual(errors, []);
} catch (error) {
  if (errors.length) console.error("Page errors", errors);
  for (const page of (await browser?.pages()) ?? []) {
    console.error("Failed on", page.url().split("#")[1] ?? "receiver");
  }
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    try {
      await app?.close();
    } finally {
      await fixture.clean();
    }
  }
}
