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

async function openPage(browser, url, width = 1280) {
  const page = await browser.newPage();
  page.setDefaultTimeout(20_000);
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
    if (response.status() >= 400) {
      errors.push(response.status() + " " + new URL(response.url()).pathname);
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 250));
  });

  await page.goto(url, { waitUntil: "domcontentloaded" });
  return page;
}

async function visiblePanel(page, id) {
  await page.waitForFunction((id) => {
    const surface = document.querySelector(".main-surface");
    return surface?.dataset.instanceId === id && surface.innerText.trim()
      && !surface.querySelector('[aria-busy="true"]');
  }, {}, id);

  await page.evaluate(() => document.fonts.ready);
  const issue = await page.$eval(".main-surface", (node) => {
    const alert = node.querySelector('[role="alert"]');
    if (alert?.textContent?.trim()) return alert.textContent.slice(0, 120);
    const root = document.querySelector(".main-content") ?? document.documentElement;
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

async function navigate(page) {
  await page.click(".main-brand");
  await page.waitForSelector(".main-summary");
  await page.click('.main-header [aria-label="Apri elenco plugin"]');
  await page.waitForSelector('.main-directory[role="dialog"]');
  await page.type(".main-search input", "mission");
  await page.keyboard.press("Enter");
  await visiblePanel(page, "input:missions");

  assert.equal(await page.$('.main-directory[role="dialog"]'), null);
  await page.click('[aria-label="Preferito"]');
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector('[aria-label="Preferito"][aria-pressed="true"]');
  await page.setViewport({ width: 1200, height: 880 });
  await page.click('.main-header [aria-label="Usa tema scuro"]');
  await page.waitForSelector('.main-header [aria-label="Usa tema chiaro"]');
  await page.click('.main-header [aria-label="Usa tema chiaro"]');
  await page.click('[aria-label="Gestisci in Build"]');
  console.log("Search, mobile dialog, favorites and theme controls verified.");
}

async function voice(page) {
  const box = '.plaios-voice .composer input';
  async function send(text) {
    await page.focus(box);
    await page.keyboard.sendCharacter(text);
    await page.keyboard.press("Enter");
  }

  await page.waitForSelector('.main-header a[href="#voce"]', { visible: true });
  await page.click('.main-header a[href="#voce"]');
  await page.waitForSelector(box);
  await send("Mostra le telecamere");
  await page.waitForSelector('.voice-panel a[href="#store/action-home-assistant"]');
  assert.equal(await page.$(".plaios-voice iframe"), null);
  await page.keyboard.press("Escape");

  await send("Apri Creator Studio");
  const studio = await page.waitForFrame((frame) => frame.url().includes("#plugin/action%3Acreator-studio"));
  const title = '.creator-workspace input[name="title"]';
  await studio.waitForSelector(title);
  assert.equal(await page.$eval(".appWindow", (node) => getComputedStyle(node).animationName), "none");
  await studio.type(title, "Episodio di prova");
  await page.click('button[aria-label="Ingrandisci finestra"]');
  await page.setViewport({ width: 360, height: 760 });
  await page.click('button[aria-label="Esplora plugin"]');
  await page.waitForSelector('input[aria-label="Cerca plugin"]');
  await page.type('input[aria-label="Cerca plugin"]', "Liste personali");
  await page.waitForFunction(() => document.querySelectorAll(".voice-panel .idea").length === 1);
  await page.click('button[aria-label="Chiudi scheda"]');
  await send("Buongiorno");
  await page.waitForFunction(() => document.querySelector(".voice-response")?.textContent.includes("risposta locale"));
  await page.keyboard.press("Escape");
  assert.equal(await studio.$eval(title, (node) => node.value), "Episodio di prova");
  await send("Chiudi");
  await page.waitForSelector(".plaios-voice iframe", { hidden: true });
  await page.click('.plaios-voice a[href="#main"]');
  await page.waitForSelector(".main-header");
  console.log("Voce opened a real plugin, preserved its unsaved draft through a chat turn, and handled a missing plugin.");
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
  await embedded.waitForSelector(".main-surface form");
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
  await page.click('.main-surface form:has(.display-choices) button[type="submit"]');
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

  const card = '.main-summary a[href="#main/approvals%3Aapproval-center"]';
  const times = [];

  await page.setViewport({ width: 390, height: 844 });
  for (const zone of ["Europe/Rome", "America/New_York"]) {
    await page.emulateTimezone(zone);
    await page.goto(base + "/#main");
    await page.reload({ waitUntil: "domcontentloaded" });
    const time = await page.waitForSelector(card + " time", { visible: true });

    times.push(await time.evaluate((node) => [node.dateTime, node.textContent, node.title]));
  }

  assert.equal(times[0][0], times[1][0]);
  assert.notEqual(times[0][1], times[1][1]);
  assert.equal(times[0][2], "Europe/Rome");
  assert.equal(times[1][2], "America/New_York");

  await page.click(card);
  await visiblePanel(page, "approvals:approval-center");
  await page.waitForFunction(() => document.querySelector(".main-surface")?.innerText.includes("lists.manage"));
  await page.$$eval(".main-surface button", (buttons) =>
    buttons.find((button) => button.textContent.trim() === "Approva una volta").click());
  await page.waitForFunction(() =>
    document.querySelector(".main-surface")?.innerText.includes("Nessuna richiesta da approvare"));

  assert.match(await ask(), /Confermato/);
  assert.match(await ask(), /APPROVAL_REQUIRED/);
  await page.setViewport({ width: 1200, height: 880 });
  console.log("The same deadline was localized on two screens and a mobile approval worked exactly once.");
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
  await page.waitForFunction((total) => document.querySelectorAll(".main-summary").length === total, {}, ids.length);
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
