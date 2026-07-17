import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("side panel exposes capture controls and no remote assets", async () => {
  const [html, css, script] = await Promise.all([
    readFile("extension/sidepanel.html", "utf8"),
    readFile("extension/sidepanel.css", "utf8"),
    readFile("extension/sidepanel.js", "utf8"),
  ]);
  for (const id of [
    "open-parameter-tool", "capture-status", "capture-filter", "capture-filter-help",
    "start-capture", "refresh-capture",
    "pause-capture", "clear-capture", "request-search", "status-filter", "request-count",
    "request-list", "empty-state", "permission-state", "request-detail",
    "request-detail-content", "copy-request-url", "copy-request-curl",
    "edit-request-params", "notice",
  ]) assert.match(html, new RegExp(`id=["']${id}["']`));
  assert.match(html, /<label for=["']capture-filter["']>URL 关键词<\/label>/);
  assert.match(html, /id=["']capture-filter["'][^>]*aria-describedby=["']capture-filter-help["']/);
  assert.match(html, /id=["']capture-filter["'][^>]*aria-invalid=["'](?:true|false)["']/);
  assert.match(html, /aria-live=["']polite["']/);
  assert.match(html, /复制 cURL \(bash\/zsh\)/);
  assert.match(html, /option value=["']3xx["']/);
  for (const className of ["capture-setup", "capture-filter-field", "results-header"]) {
    assert.match(html, new RegExp(`class=["'][^"']*\\b${className}\\b`));
  }
  assert.match(html, /<header class=["']panel-header["'][\s\S]*id=["']open-parameter-tool["'][\s\S]*<\/header>/);
  assert.match(html, />抓取范围</);
  assert.match(html, />抓取结果</);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.match(css, /\.capture-setup\s*\{[^}]*background:\s*var\(--surface\)[^}]*border-radius:\s*var\(--card-radius\)[^}]*box-shadow:/s);
  assert.match(css, /\.request-row-main\s*\{/);
  assert.match(css, /\.request-row-copy\s*\{/);
  assert.match(css, /\.request-method-badge\s*\{/);
  assert.match(css, /\.request-status-badge\s*\{/);
  assert.match(css, /\.request-row\[data-selected=["']true["']\]/);
  assert.match(css, /\.request-row-path\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/s);
  assert.match(css, /\.notice\[data-kind=["']info["']\]/);
  assert.match(css, /\.notice\[data-kind=["']error["']\]/);
  assert.match(css, /button,\s*input,\s*select\s*\{[^}]*min-height:\s*(?:42|4[3-9])px/s);
  assert.match(css, /@media\s*\(max-width:\s*420px\)/);
  assert.match(css, /:focus-visible[\s\S]*?outline:\s*3px solid color-mix\(in srgb, var\(--accent\) (?:4[5-9]|[5-9]\d|100)%, transparent\)/);
  assert.match(css, /\.capture-filter-field input::placeholder,[^}]*\.search-wrap input::placeholder\s*\{[^}]*color:\s*var\(--muted\)[^}]*opacity:\s*1\s*;/s);
  assert.match(css, /\.detail-label\s*\{[^}]*min-width:\s*0[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(script, /aria-selected/);
  assert.match(script, /row\.dataset\.selected\s*=/);
  assert.match(script, /main\.setAttribute\(["']aria-pressed["']/);
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|WebSocket/);
  assert.doesNotMatch(script, /innerHTML/);
});

const ELEMENT_TAGS = {
  "open-parameter-tool": "button",
  "capture-status": "output",
  "capture-filter": "input",
  "capture-filter-help": "p",
  "start-capture": "button",
  "refresh-capture": "button",
  "pause-capture": "button",
  "clear-capture": "button",
  "permission-state": "section",
  "request-search": "input",
  "status-filter": "select",
  "request-count": "output",
  "request-list": "div",
  "empty-state": "p",
  "request-detail": "section",
  "request-detail-content": "div",
  "copy-request-url": "button",
  "copy-request-curl": "button",
  "edit-request-params": "button",
  notice: "p",
};

class FakeElement {
  constructor(ownerDocument, tagName = "div", id = "") {
    this.ownerDocument = ownerDocument;
    this.tagName = tagName.toUpperCase();
    this.id = id;
    this.attributes = new Map();
    this.children = [];
    this.dataset = {};
    this.listeners = new Map();
    this.className = "";
    this.value = "";
    this._textContent = "";
    this.hidden = false;
    this.disabled = false;
  }

  get textContent() {
    return this._textContent + this.children.map((child) => child.textContent ?? "").join("");
  }

  set textContent(value) {
    this._textContent = String(value);
    this.children = [];
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  async dispatch(type) {
    const event = { currentTarget: this, target: this, preventDefault() {} };
    for (const listener of this.listeners.get(type) || []) await listener(event);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  append(...children) {
    for (const child of children) {
      child.parentNode = this;
      this.children.push(child);
    }
  }

  replaceChildren(...children) {
    this._textContent = "";
    this.children = [];
    this.append(...children);
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }
}

class FakeDocument {
  constructor() {
    this.activeElement = null;
    this.documentElement = new FakeElement(this, "html");
    this.elements = Object.fromEntries(Object.entries(ELEMENT_TAGS).map(([id, tag]) => [
      id,
      new FakeElement(this, tag, id),
    ]));
    this.elements["permission-state"].hidden = true;
    this.elements["request-detail"].hidden = true;
    this.elements["pause-capture"].disabled = true;
    this.elements["clear-capture"].disabled = true;
  }

  getElementById(id) {
    return this.elements[id] || null;
  }

  createElement(tagName) {
    return new FakeElement(this, tagName);
  }
}

function createEvent() {
  const listeners = [];
  return {
    addListener(listener) { listeners.push(listener); },
    async emit(...args) { for (const listener of listeners) await listener(...args); },
  };
}

function childWithClass(element, className) {
  return element.children.find((child) => child.className === className);
}

let moduleSequence = 0;

async function loadSidePanel({
  tab = { id: 7, url: "https://product.example/page" },
  theme = "precision",
  themeReadError = null,
  permissionGranted = true,
  requestGranted = true,
  clipboardError = null,
  popupError = null,
} = {}) {
  const document = new FakeDocument();
  const permissionRequests = [];
  const permissionChecks = [];
  const sentMessages = [];
  const clipboardWrites = [];
  const tabReloads = [];
  const sessionWrites = [];
  const popupOpens = [];
  const portMessages = [];
  const storageChanges = createEvent();
  const port = { name: "capture-panel", onMessage: createEvent(), onDisconnect: createEvent(), postMessage(message) { portMessages.push(message); } };
  const intervalCallbacks = new Map();
  let nextIntervalId = 1;
  const descriptors = new Map(["document", "window", "chrome", "navigator", "setInterval", "clearInterval"].map((name) => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]));
  const restore = () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  };

  const emptyCapture = { tabId: tab?.id, running: false, startedAt: null, urlFilter: "", records: [] };
  let captureState = emptyCapture;
  Object.defineProperties(globalThis, {
    document: { configurable: true, value: document },
    window: { configurable: true, value: { confirm: () => true } },
    navigator: {
      configurable: true,
      value: { clipboard: { async writeText(value) { if (clipboardError) throw clipboardError; clipboardWrites.push(value); } } },
    },
    setInterval: {
      configurable: true,
      value(callback, delay) {
        assert.equal(delay, 20_000);
        const intervalId = nextIntervalId++;
        intervalCallbacks.set(intervalId, callback);
        return intervalId;
      },
    },
    clearInterval: { configurable: true, value(intervalId) { intervalCallbacks.delete(intervalId); } },
    chrome: {
      configurable: true,
      value: {
        permissions: {
          async contains(permission) { permissionChecks.push(permission); return permissionGranted; },
          async request(permission) { permissionRequests.push(permission); return requestGranted; },
        },
        runtime: {
          connect() { return port; },
          async sendMessage(message) {
            sentMessages.push(message);
            if (message.type === "capture:start") {
              captureState = { ...captureState, running: true, urlFilter: message.urlFilter };
            }
            if (message.type === "capture:pause") captureState = { ...captureState, running: false };
            if (message.type === "capture:clear") captureState = { ...captureState, records: [] };
            return { ok: true, state: captureState };
          },
        },
        storage: {
          local: {
            async get(key) {
              assert.equal(key, "theme");
              if (themeReadError) throw themeReadError;
              return { theme };
            },
          },
          onChanged: storageChanges,
          session: { async set(value) { sessionWrites.push(value); } },
        },
        tabs: {
          async query() { return tab ? [tab] : []; },
          async reload(tabId) { tabReloads.push(tabId); },
        },
        action: {
          async openPopup() { popupOpens.push(true); if (popupError) throw popupError; },
        },
      },
    },
  });

  try {
    const moduleUrl = new URL("../extension/sidepanel.js", import.meta.url);
    moduleUrl.searchParams.set("test", String(moduleSequence++));
    await import(moduleUrl.href);
    await new Promise((resolve) => setImmediate(resolve));
  } catch (error) {
    restore();
    throw error;
  }

  return {
    clipboardWrites, document, elements: document.elements, permissionChecks,
    permissionRequests, popupOpens, port, portMessages, restore, sentMessages,
    intervalCallbacks, sessionWrites, storageChanges, tabReloads,
    runIntervals() { for (const callback of intervalCallbacks.values()) callback(); },
    async emitState(capture) {
      captureState = capture;
      await port.onMessage.emit({ type: "capture:state", state: capture });
    },
  };
}

const selected = {
  requestId: "newest",
  tabId: 7,
  method: "POST",
  url: "https://api.example.com/search?title=%E4%B8%AD%E5%89%A7&tag=one&tag=two&token=%5B%E5%B7%B2%E9%9A%90%E8%97%8F%5D",
  domain: "api.example.com",
  path: "/search?title=%E4%B8%AD%E5%89%A7&tag=one&tag=two&token=%5B%E5%B7%B2%E9%9A%90%E8%97%8F%5D",
  query: [["title", "中剧"], ["tag", "one"], ["tag", "two"], ["token", "[已隐藏]"]],
  urlRedacted: true,
  requestHeaders: [
    { name: "Accept", value: "application/json", redacted: false },
    { name: "Authorization", value: "[已隐藏]", redacted: true },
  ],
  requestBody: { kind: "json", text: '{\n  "query": "中剧",\n  "password": "[已隐藏]"\n}', truncated: false, unsafeRaw: false },
  startedAt: 100,
  completedAt: 132,
  duration: 32,
  statusCode: null,
  error: "net::ERR_FAILED",
};

const older = {
  ...selected,
  requestId: "older",
  method: "GET",
  url: "https://api.example.com/list?page=1",
  path: "/list?page=1",
  query: [["page", "1"]],
  urlRedacted: false,
  requestHeaders: [],
  requestBody: null,
  startedAt: 50,
  completedAt: 60,
  duration: 10,
  statusCode: 200,
  error: "",
};

test("side panel initializes the stored Aurora theme", async (t) => {
  const env = await loadSidePanel({ theme: "aurora" });
  t.after(env.restore);
  assert.equal(env.document.documentElement.dataset.theme, "aurora");
});

test("side panel applies live local Command theme changes", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.storageChanges.emit({ theme: { oldValue: "precision", newValue: "command" } }, "local");
  assert.equal(env.document.documentElement.dataset.theme, "command");
});

test("side panel falls back to Precision for invalid or failed theme reads", async (t) => {
  const invalid = await loadSidePanel({ theme: "unknown" });
  t.after(invalid.restore);
  assert.equal(invalid.document.documentElement.dataset.theme, "precision");
  invalid.restore();

  const failed = await loadSidePanel({ themeReadError: new Error("storage unavailable") });
  t.after(failed.restore);
  assert.equal(failed.document.documentElement.dataset.theme, "precision");
});

test("blank filter disables capture and click handlers do not request permission", async (t) => {
  const env = await loadSidePanel({ permissionGranted: false });
  t.after(env.restore);
  assert.equal(env.elements["start-capture"].disabled, true);
  assert.equal(env.elements["refresh-capture"].disabled, true);
  assert.equal(env.elements["capture-filter"].attributes.get("aria-invalid"), "true");
  assert.match(env.elements["empty-state"].textContent, /先填写.*URL 关键词/);

  await env.elements["start-capture"].dispatch("click");
  await env.elements["refresh-capture"].dispatch("click");

  assert.deepEqual(env.permissionChecks, []);
  assert.deepEqual(env.permissionRequests, []);
  assert.deepEqual(env.sentMessages, []);
  assert.deepEqual(env.tabReloads, []);
});

test("start requests optional origins only from its click and sends a trimmed filter", async (t) => {
  const env = await loadSidePanel({ permissionGranted: false, requestGranted: true });
  t.after(env.restore);
  assert.deepEqual(env.permissionRequests, []);
  env.elements["capture-filter"].value = "  /api/order  ";
  await env.elements["capture-filter"].dispatch("input");
  assert.equal(env.elements["start-capture"].disabled, false);
  assert.equal(env.elements["capture-filter"].attributes.get("aria-invalid"), "false");
  await env.elements["start-capture"].dispatch("click");
  assert.deepEqual(env.permissionRequests, [{ origins: ["http://*/*", "https://*/*"] }]);
  assert.deepEqual(env.sentMessages.at(-1), { type: "capture:start", tabId: 7, urlFilter: "/api/order" });
});

test("running capture keeps its dynamic listeners alive and pause stops the heartbeat", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  env.elements["capture-filter"].value = "/api/order";
  await env.elements["capture-filter"].dispatch("input");

  await env.elements["start-capture"].dispatch("click");
  assert.equal(env.intervalCallbacks.size, 1);
  assert.deepEqual(env.portMessages.at(-1), { type: "capture:heartbeat", tabId: 7 });
  const messagesBeforeTick = env.portMessages.length;
  env.runIntervals();
  assert.equal(env.portMessages.length, messagesBeforeTick + 1);

  await env.elements["pause-capture"].dispatch("click");
  assert.equal(env.intervalCallbacks.size, 0);
});

test("denied permission leaves capture stopped", async (t) => {
  const env = await loadSidePanel({ permissionGranted: false, requestGranted: false });
  t.after(env.restore);
  env.elements["capture-filter"].value = "/api/order";
  await env.elements["capture-filter"].dispatch("input");
  await env.elements["start-capture"].dispatch("click");
  assert.equal(env.elements["capture-status"].textContent, "未授权");
  assert.match(env.elements["permission-state"].textContent, /需要访问页面请求/);
  assert.equal(env.sentMessages.some(({ type }) => type === "capture:start"), false);
});

test("refresh capture clears, starts, then reloads the active tab", async (t) => {
  const env = await loadSidePanel({ permissionGranted: true });
  t.after(env.restore);
  env.elements["capture-filter"].value = "  /api/order  ";
  await env.elements["capture-filter"].dispatch("input");
  await env.elements["refresh-capture"].dispatch("click");
  assert.deepEqual(env.sentMessages.slice(-2), [
    { type: "capture:clear", tabId: 7 },
    { type: "capture:start", tabId: 7, urlFilter: "/api/order" },
  ]);
  assert.deepEqual(env.tabReloads, [7]);
});

test("running capture restores and locks the background filter", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);

  await env.emitState({
    tabId: 7, running: true, startedAt: 1, urlFilter: "API/Orders", records: [],
  });

  assert.equal(env.elements["capture-filter"].value, "API/Orders");
  assert.equal(env.elements["capture-filter"].disabled, true);
  assert.equal(env.elements["capture-filter"].attributes.get("aria-invalid"), "false");
});

test("changing the filter after pause changes the next start message", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.emitState({
    tabId: 7, running: false, startedAt: 1, urlFilter: "/api/old", records: [],
  });
  assert.equal(env.elements["capture-filter"].value, "/api/old");
  assert.equal(env.elements["capture-filter"].disabled, false);

  env.elements["capture-filter"].value = "  /api/new  ";
  await env.elements["capture-filter"].dispatch("input");
  await env.elements["start-capture"].dispatch("click");

  assert.deepEqual(env.sentMessages.at(-1), {
    type: "capture:start", tabId: 7, urlFilter: "/api/new",
  });
});

test("unsupported pages disable capture without requesting origins", async (t) => {
  const env = await loadSidePanel({ tab: { id: 7, url: "chrome://settings/" }, permissionGranted: false });
  t.after(env.restore);
  assert.equal(env.elements["capture-status"].textContent, "不支持此页面");
  assert.equal(env.elements["start-capture"].disabled, true);
  await env.elements["start-capture"].dispatch("click");
  assert.deepEqual(env.permissionRequests, []);
});

test("renders, filters, copies, and hands selected URL to the popup", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.emitState({ tabId: 7, running: true, startedAt: 1, records: [older, selected] });

  assert.equal(env.elements["request-list"].children.length, 2);
  assert.equal(env.elements["request-count"].textContent, "2");
  assert.equal(env.elements["empty-state"].hidden, true);
  await childWithClass(env.elements["request-list"].children[0], "request-row-main").dispatch("click");
  assert.match(env.elements["request-detail-content"].textContent, /tag\s+one/);
  assert.match(env.elements["request-detail-content"].textContent, /tag\s+two/);
  assert.match(env.elements["request-detail-content"].textContent, /net::ERR_FAILED/);
  assert.match(env.elements["request-detail-content"].textContent, /32 ms/);
  assert.match(env.elements["request-detail-content"].textContent, /Authorization\s+\[已隐藏\]/);
  assert.match(env.elements["request-detail-content"].textContent, /"query": "中剧"/);

  await childWithClass(env.elements["request-list"].children[1], "request-row-main").dispatch("click");
  assert.equal(env.elements["request-detail-content"].textContent.includes(older.url), true);
  env.elements["request-search"].value = "中剧";
  await env.elements["request-search"].dispatch("input");
  assert.equal(env.elements["request-count"].textContent, "1");
  assert.equal(env.elements["request-detail-content"].textContent.includes(selected.url), true);
  env.elements["request-search"].value = "";
  await env.elements["request-search"].dispatch("input");
  env.elements["status-filter"].value = "failed";
  await env.elements["status-filter"].dispatch("change");
  assert.equal(env.elements["request-count"].textContent, "1");
  assert.equal(env.elements["request-detail-content"].textContent.includes(selected.url), true);

  await env.elements["copy-request-url"].dispatch("click");
  assert.deepEqual(env.clipboardWrites, [selected.url]);
  await env.elements["copy-request-curl"].dispatch("click");
  assert.doesNotMatch(env.clipboardWrites.at(-1), /Authorization|Cookie|secret/);
  assert.match(env.elements.notice.textContent, /非必要请求头已省略/);
  await env.elements["edit-request-params"].dispatch("click");
  assert.deepEqual(env.sessionWrites.at(-1), { interfaceDraft: { tabId: 7, url: selected.url } });
  assert.equal(env.popupOpens.length, 1);

  env.elements["status-filter"].value = "5xx";
  await env.elements["status-filter"].dispatch("change");
  assert.equal(env.elements["request-count"].textContent, "0");
  assert.equal(env.elements["request-detail"].hidden, true);
  assert.equal(env.elements["copy-request-url"].disabled, true);
  const writesBeforeDisabledCopy = env.clipboardWrites.length;
  await env.elements["copy-request-url"].dispatch("click");
  assert.equal(env.clipboardWrites.length, writesBeforeDisabledCopy);
});

test("copies a result URL without changing selection and preserves the focused control role", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.emitState({ tabId: 7, running: true, startedAt: 1, records: [older, selected] });

  const [selectedRow, olderRow] = env.elements["request-list"].children;
  const selectedMain = childWithClass(selectedRow, "request-row-main");
  const selectedCopy = childWithClass(selectedRow, "request-row-copy");
  const olderCopy = childWithClass(olderRow, "request-row-copy");
  assert.equal(selectedRow.tagName, "DIV");
  assert.equal(selectedMain?.tagName, "BUTTON");
  assert.equal(selectedCopy?.tagName, "BUTTON");
  assert.equal(olderCopy?.tagName, "BUTTON");
  assert.notEqual(selectedCopy, olderCopy);
  assert.equal(selectedMain.children.some(({ tagName }) => tagName === "BUTTON"), false);
  assert.equal(selectedRow.dataset.selected, "true");
  assert.equal(selectedMain.attributes.get("aria-pressed"), "true");
  assert.equal(olderRow.dataset.selected, "false");
  assert.equal(childWithClass(olderRow, "request-row-main").attributes.get("aria-pressed"), "false");
  assert.ok(childWithClass(selectedMain, "request-method-badge"));
  assert.ok(childWithClass(selectedMain, "request-status-badge"));
  assert.match(olderCopy.attributes.get("aria-label"), /复制.*\/list\?page=1/);

  await selectedMain.dispatch("click");
  assert.equal(env.document.activeElement.className, "request-row-main");
  assert.equal(env.document.activeElement.dataset.requestId, selected.requestId);
  assert.equal(env.elements["request-detail-content"].textContent.includes(selected.url), true);
  await olderCopy.dispatch("click");

  assert.deepEqual(env.clipboardWrites, [older.url]);
  assert.equal(env.elements["request-detail-content"].textContent.includes(selected.url), true);
  assert.match(env.elements.notice.textContent, /URL 已复制/);

  olderCopy.focus();
  await env.emitState({ tabId: 7, running: true, startedAt: 1, records: [older, selected] });
  assert.equal(env.document.activeElement.className, "request-row-copy");
  assert.equal(env.document.activeElement.dataset.requestId, older.requestId);
});

test("popup failure safely copies the selected interface URL", async (t) => {
  const env = await loadSidePanel({ popupError: new Error("unavailable") });
  t.after(env.restore);
  await env.emitState({ tabId: 7, running: false, startedAt: 1, records: [selected] });
  await env.elements["edit-request-params"].dispatch("click");
  assert.deepEqual(env.sessionWrites, [{ interfaceDraft: { tabId: 7, url: selected.url } }]);
  assert.deepEqual(env.clipboardWrites, [selected.url]);
  assert.match(env.elements.notice.textContent, /URL 已复制/);
});

test("pause, clear, and disconnect keep understandable states", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.emitState({ tabId: 7, running: true, startedAt: 1, records: [older] });
  await env.elements["pause-capture"].dispatch("click");
  assert.deepEqual(env.sentMessages.at(-1), { type: "capture:pause", tabId: 7 });
  await env.elements["clear-capture"].dispatch("click");
  assert.deepEqual(env.sentMessages.at(-1), { type: "capture:clear", tabId: 7 });
  await env.port.onDisconnect.emit();
  assert.equal(env.elements["capture-status"].textContent, "连接已断开");
  assert.match(env.elements.notice.textContent, /重新打开/);
});

test("capture status announces omitted records", async (t) => {
  const env = await loadSidePanel();
  t.after(env.restore);
  await env.emitState({ tabId: 7, running: true, startedAt: 1, omittedRecords: 3, records: [older] });
  assert.match(env.elements["capture-status"].textContent, /已省略 3 条/);
  assert.equal(env.elements["clear-capture"].disabled, false);
});

test("side panel keeps content and notice in stable grid areas", async () => {
  const css = await readFile("extension/sidepanel.css", "utf8");
  assert.match(css, /\.panel \{[^}]*grid-template-areas:\s*"header"\s*"setup"\s*"permission"\s*"content"\s*"notice";/s);
  for (const [selector, area] of [
    [".panel-header", "header"],
    [".capture-setup", "setup"],
    [".permission-state", "permission"],
    [".capture-content", "content"],
    [".notice", "notice"],
  ]) {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(css, new RegExp(`${escapedSelector} \\{[^}]*grid-area:\\s*${area};`, "s"));
  }
});

test("side panel CSS avoids remote assets, fixed viewports, and nested scrolling", async () => {
  const css = await readFile("extension/sidepanel.css", "utf8");
  assert.doesNotMatch(css, /@import\b/i);
  assert.doesNotMatch(css, /url\(\s*["']?https?:\/\//i);
  assert.doesNotMatch(css, /\b100d?vh\b/i);
  for (const selector of [".request-list", ".request-detail"]) {
    const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rule = css.match(new RegExp(`${escapedSelector} \\{([^}]*)\\}`));
    assert.ok(rule, `missing CSS rule: ${selector}`);
    assert.doesNotMatch(rule[1], /overflow(?:-[xy])?\s*:\s*(?:auto|scroll)\b/i);
  }
});
