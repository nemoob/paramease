import test from "node:test";
import assert from "node:assert/strict";

const ELEMENT_TAGS = {
  "open-capture-button": "button",
  "share-button": "button",
  "timestamp-button": "button",
  "theme-button": "button",
  "timestamp-panel": "section",
  "timestamp-timezone": "span",
  "current-time": "output",
  "timestamp-seconds": "input",
  "copy-timestamp-seconds": "button",
  "timestamp-milliseconds": "input",
  "copy-timestamp-milliseconds": "button",
  "timestamp-converter-input": "input",
  "timestamp-convert-button": "button",
  "timestamp-converter-error": "p",
  "converted-time": "input",
  "converted-grid": "div",
  "converted-seconds": "input",
  "copy-converted-seconds": "button",
  "converted-milliseconds": "input",
  "copy-converted-milliseconds": "button",
  "theme-panel": "section",
  "json-viewer-toggle": "input",
  "interface-draft-banner": "aside",
  "exit-interface-draft": "button",
  "url-input": "input",
  "search-input": "input",
  "match-count": "output",
  "params-list": "div",
  "empty-state": "p",
  "import-toggle": "button",
  "import-panel": "section",
  "import-input": "textarea",
  "import-merge-button": "button",
  "import-replace-button": "button",
  "import-error": "p",
  "add-toggle": "button",
  "clear-all-button": "button",
  "add-form": "form",
  "new-key": "input",
  "new-value": "input",
  "add-button": "button",
  "add-error": "p",
  summary: "span",
  "undo-banner": "aside",
  "undo-message": "span",
  "undo-button": "button",
  "restore-button": "button",
  status: "p",
  "copy-button": "button",
  "apply-button": "button",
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
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  async dispatch(type, properties = {}) {
    let defaultPrevented = false;
    const event = {
      ...properties,
      currentTarget: this,
      target: this,
      preventDefault() {
        defaultPrevented = true;
      },
    };
    for (const listener of this.listeners.get(type) || []) {
      await listener(event);
    }
    return defaultPrevented;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  append(...children) {
    for (const child of children) {
      child.parentNode = this;
      this.children.push(child);
    }
  }

  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
  }

  querySelector(selector) {
    if (selector !== "input") return null;
    for (const child of this.children) {
      if (child.tagName === "INPUT") return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  select() {
    this.selected = true;
  }
}

class FakeDocument {
  constructor() {
    this.activeElement = null;
    this.listeners = new Map();
    this.documentElement = new FakeElement(this, "html");
    this.elements = Object.fromEntries(
      Object.entries(ELEMENT_TAGS).map(([id, tagName]) => [id, new FakeElement(this, tagName, id)]),
    );
    this.elements["theme-panel"].hidden = true;
    this.elements["open-capture-button"].disabled = true;
    this.elements["interface-draft-banner"].hidden = true;
    this.elements["timestamp-panel"].hidden = true;
    this.elements["converted-grid"].hidden = true;
    this.elements["import-panel"].hidden = true;
    this.elements["add-form"].hidden = true;
    this.elements["undo-banner"].hidden = true;
    this.elements["clear-all-button"].disabled = true;
    this.elements["copy-button"].disabled = true;
    this.elements["apply-button"].disabled = true;
    this.themeInputs = ["precision", "aurora", "command"].map((value) => {
      const input = new FakeElement(this, "input");
      input.value = value;
      return input;
    });
  }

  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  async dispatch(type, properties = {}) {
    let defaultPrevented = false;
    const event = {
      ...properties,
      currentTarget: this,
      target: properties.target || this.activeElement || this,
      preventDefault() {
        defaultPrevented = true;
      },
    };
    for (const listener of this.listeners.get(type) || []) {
      await listener(event);
    }
    return defaultPrevented;
  }

  getElementById(id) {
    return this.elements[id] || null;
  }

  createElement(tagName) {
    return new FakeElement(this, tagName);
  }

  querySelectorAll(selector) {
    return selector === 'input[name="theme"]' ? this.themeInputs : [];
  }

  querySelector(selector) {
    const match = selector.match(/^input\[name="theme"\]\[value="(.+)"\]$/);
    return match ? this.themeInputs.find(({ value }) => value === match[1]) || null : null;
  }
}

let moduleSequence = 0;

async function loadPopup({
  tabs,
  storageError = null,
  clipboardError = null,
  share = null,
  interfaceDraft = null,
  preparePanelError = null,
  openPanelError = null,
  jsonViewerEnabled = false,
  permissionGranted = true,
  permissionError = null,
  jsonViewerMessageError = null,
  editorDraft = null,
  sessionSetGate = null,
  sessionSetError = null,
  updateError = null,
  confirmResult = true,
}) {
  const document = new FakeDocument();
  const updates = [];
  const clipboardWrites = [];
  const confirmMessages = [];
  const sessionRemovals = [];
  const sessionWrites = [];
  const sidePanelOptions = [];
  const sidePanelOpens = [];
  const windowCloses = [];
  const permissionRequests = [];
  const runtimeMessages = [];
  const localWrites = [];
  let queryIndex = 0;
  const globals = ["document", "window", "chrome", "navigator", "setInterval", "clearInterval"];
  const descriptors = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );

  const restore = () => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) {
        Object.defineProperty(globalThis, name, descriptor);
      } else {
        delete globalThis[name];
      }
    }
  };

  const navigatorValue = {
    clipboard: {
      async writeText(value) {
        if (clipboardError) throw clipboardError;
        clipboardWrites.push(value);
      },
    },
    ...(share ? { share } : {}),
  };
  const clearedIntervals = [];
  const intervalHandle = { unref() {} };
  const sessionValues = {};
  if (interfaceDraft) sessionValues.interfaceDraft = structuredClone(interfaceDraft);
  if (editorDraft && typeof tabs[0]?.id === "number") {
    sessionValues[`urlEditorDraft:${tabs[0].id}`] = structuredClone(editorDraft);
  }

  Object.defineProperties(globalThis, {
    document: { configurable: true, value: document },
    window: {
      configurable: true,
      value: {
        close: () => windowCloses.push(true),
        confirm: (message) => {
          confirmMessages.push(message);
          return confirmResult;
        },
      },
    },
    chrome: {
      configurable: true,
      value: {
        storage: {
          local: {
            async get(key) {
              if (storageError) throw storageError;
              return key === "jsonViewerEnabled" ? { jsonViewerEnabled } : {};
            },
            async set(values) {
              localWrites.push(structuredClone(values));
              if (Object.hasOwn(values, "jsonViewerEnabled")) jsonViewerEnabled = values.jsonViewerEnabled;
            },
          },
          session: {
            async get(key) {
              return Object.hasOwn(sessionValues, key) ? { [key]: structuredClone(sessionValues[key]) } : {};
            },
            async set(values) {
              if (sessionSetGate) await sessionSetGate;
              if (sessionSetError) throw sessionSetError;
              const snapshot = structuredClone(values);
              sessionWrites.push(snapshot);
              Object.assign(sessionValues, snapshot);
            },
            async remove(key) {
              sessionRemovals.push(key);
              delete sessionValues[key];
            },
          },
        },
        permissions: {
          async request(permission) {
            permissionRequests.push(structuredClone(permission));
            if (permissionError) throw permissionError;
            return permissionGranted;
          },
        },
        runtime: {
          async sendMessage(message) {
            runtimeMessages.push(structuredClone(message));
            if (jsonViewerMessageError) throw jsonViewerMessageError;
            return { ok: true, enabled: message.enabled === true };
          },
        },
        sidePanel: {
          async setOptions(options) {
            if (preparePanelError) throw preparePanelError;
            sidePanelOptions.push(options);
          },
          async open(options) {
            if (openPanelError) throw openPanelError;
            sidePanelOpens.push(options);
          },
          },
          tabs: {
          async query() {
            const tab = tabs[Math.min(queryIndex, tabs.length - 1)];
            queryIndex += 1;
            return tab ? [tab] : [];
          },
          async update(tabId, update) {
            if (updateError) throw updateError;
            updates.push({ tabId, update });
          },
        },
      },
    },
    navigator: {
      configurable: true,
      value: navigatorValue,
    },
    setInterval: { configurable: true, value: () => intervalHandle },
    clearInterval: { configurable: true, value: (handle) => clearedIntervals.push(handle) },
  });

  try {
    const popupUrl = new URL("../extension/popup.js", import.meta.url);
    popupUrl.searchParams.set("test", String(moduleSequence++));
    await import(popupUrl.href);
    await new Promise((resolve) => setImmediate(resolve));
  } catch (error) {
    restore();
    throw error;
  }

  return {
    clearedIntervals,
    clipboardWrites,
    confirmMessages,
    document,
    elements: document.elements,
    localWrites,
    permissionRequests,
    restore,
    runtimeMessages,
    sidePanelOpens,
    sidePanelOptions,
    sessionRemovals,
    sessionWrites,
    updates,
    windowCloses,
  };
}

test("JSON page formatting initializes without requesting website access", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    jsonViewerEnabled: true,
  });
  t.after(environment.restore);

  assert.equal(environment.elements["json-viewer-toggle"].checked, true);
  assert.deepEqual(environment.permissionRequests, []);
  assert.deepEqual(environment.runtimeMessages, []);
});

test("JSON page formatting requests access only from the enable click", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  environment.elements["json-viewer-toggle"].checked = true;
  await environment.elements["json-viewer-toggle"].dispatch("change");

  assert.deepEqual(environment.permissionRequests, [{ origins: ["http://*/*", "https://*/*"] }]);
  assert.deepEqual(environment.runtimeMessages, [{ type: "json-viewer:set-enabled", enabled: true }]);
  assert.equal(environment.elements["json-viewer-toggle"].checked, true);
  assert.match(environment.elements.status.textContent, /JSON 页面自动美化已开启/);
});

test("denied JSON page access reverts the toggle without registering", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    permissionGranted: false,
  });
  t.after(environment.restore);

  environment.elements["json-viewer-toggle"].checked = true;
  await environment.elements["json-viewer-toggle"].dispatch("change");

  assert.equal(environment.elements["json-viewer-toggle"].checked, false);
  assert.deepEqual(environment.runtimeMessages, []);
  assert.match(environment.elements.status.textContent, /未获得网站访问权限/);
});

test("disabling JSON page formatting does not request or remove shared website access", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    jsonViewerEnabled: true,
  });
  t.after(environment.restore);

  environment.elements["json-viewer-toggle"].checked = false;
  await environment.elements["json-viewer-toggle"].dispatch("change");

  assert.deepEqual(environment.permissionRequests, []);
  assert.deepEqual(environment.runtimeMessages, [{ type: "json-viewer:set-enabled", enabled: false }]);
  assert.match(environment.elements.status.textContent, /JSON 页面自动美化已关闭/);
});

test("capture entry opens the side panel for the current tab", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  assert.equal(environment.elements["open-capture-button"].disabled, false);
  assert.deepEqual(environment.sidePanelOptions, [{ tabId: 7, path: "sidepanel.html", enabled: true }]);
  await environment.elements["open-capture-button"].dispatch("click");

  assert.deepEqual(environment.sidePanelOpens, [{ tabId: 7 }]);
  assert.equal(environment.windowCloses.length, 1);
});

test("capture entry waits for the latest editor draft before closing the popup", async (t) => {
  let releaseSessionSet;
  const sessionSetGate = new Promise((resolve) => {
    releaseSessionSet = resolve;
  });
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    sessionSetGate,
  });
  t.after(environment.restore);

  const valueInput = environment.elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");
  const openCapture = environment.elements["open-capture-button"].dispatch("click");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(environment.sidePanelOpens, [{ tabId: 7 }]);
  assert.deepEqual(environment.windowCloses, []);

  releaseSessionSet();
  await openCapture;

  assert.equal(environment.sessionWrites.at(-1)["urlEditorDraft:7"].rows[0].value, "working");
  assert.equal(environment.windowCloses.length, 1);
});

test("capture entry keeps the popup open when the latest editor draft cannot be saved", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    sessionSetError: new Error("session unavailable"),
  });
  t.after(environment.restore);

  const valueInput = environment.elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");
  await environment.elements["open-capture-button"].dispatch("click");

  assert.deepEqual(environment.sidePanelOpens, [{ tabId: 7 }]);
  assert.deepEqual(environment.windowCloses, []);
  assert.equal(environment.elements["open-capture-button"].disabled, false);
  assert.match(environment.elements.status.textContent, /草稿自动保存失败/);
  assert.equal(environment.elements.status.dataset.kind, "error");
});

test("capture entry stays disabled and exposes panel preparation failures", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    preparePanelError: new Error("No panel path configured"),
  });
  t.after(environment.restore);

  assert.equal(environment.elements["open-capture-button"].disabled, true);
  assert.match(environment.elements.status.textContent, /No panel path configured/);
});

test("capture entry remains open and exposes Chrome open failures", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    openPanelError: new Error("sidePanel.open requires a user gesture"),
  });
  t.after(environment.restore);

  await environment.elements["open-capture-button"].dispatch("click");

  assert.deepEqual(environment.windowCloses, []);
  assert.equal(environment.elements["open-capture-button"].disabled, false);
  assert.match(environment.elements.status.textContent, /sidePanel\.open requires a user gesture/);
  assert.equal(environment.elements.status.dataset.kind, "error");
});

test("interface draft is copy-only and cannot navigate through editor actions", async (t) => {
  const draftUrl = "https://api.example.com/search?q=%E4%B8%AD%E5%89%A7&page=1";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page" }],
    interfaceDraft: { tabId: 7, url: draftUrl },
  });
  t.after(environment.restore);

  const { elements } = environment;
  assert.equal(elements["url-input"].value, draftUrl);
  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements["interface-draft-banner"].hidden, false);
  assert.equal(elements["exit-interface-draft"].hidden, false);

  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "新中剧";
  await valueInput.dispatch("input");
  assert.equal(elements["apply-button"].disabled, true);
  await elements["copy-button"].dispatch("click");
  assert.equal(environment.clipboardWrites.at(-1), "https://api.example.com/search?q=%E6%96%B0%E4%B8%AD%E5%89%A7&page=1");

  await elements["restore-button"].dispatch("click");
  await elements["apply-button"].dispatch("click");
  assert.deepEqual(environment.updates, []);
});

test("copy button preserves pending add and import input", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { clipboardWrites, document, elements } = environment;
  elements["new-key"].value = "pending-key";
  elements["new-value"].value = "pending-value";
  await elements["copy-button"].dispatch("click");

  assert.equal(elements["add-form"].hidden, false);
  assert.equal(elements["new-key"].value, "pending-key");
  assert.equal(elements["new-value"].value, "pending-value");
  assert.equal(document.activeElement, elements["new-key"]);
  assert.match(elements.status.textContent, /先添加或清空/);

  elements["new-key"].value = "";
  elements["new-value"].value = "";
  elements["import-input"].value = "pending=1";
  await elements["copy-button"].dispatch("click");

  assert.equal(elements["import-panel"].hidden, false);
  assert.equal(elements["import-input"].value, "pending=1");
  assert.equal(document.activeElement, elements["import-input"]);
  assert.match(elements.status.textContent, /先完成或清空/);
  assert.deepEqual(clipboardWrites, []);
});

test("interface draft only loads for its source tab", async (t) => {
  const pageUrl = "https://product.example.com/page?a=1";
  const environment = await loadPopup({
    tabs: [{ id: 8, url: pageUrl }],
    interfaceDraft: { tabId: 7, url: "https://api.example.com/search?q=1" },
  });
  t.after(environment.restore);

  assert.equal(environment.elements["url-input"].value, pageUrl);
  assert.equal(environment.elements["interface-draft-banner"].hidden, true);
});

test("unfinished interface draft edits are saved in the browser session", async (t) => {
  const draftUrl = "https://api.example.com/search?q=first&q=last&remove=1";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page?a=1" }],
    interfaceDraft: { tabId: 7, url: draftUrl },
  });
  t.after(environment.restore);

  const { elements, sessionWrites } = environment;
  const firstValue = elements["params-list"].children[0].children[2].children[0];
  firstValue.value = "working";
  await firstValue.dispatch("input");
  await elements["params-list"].children[1].children[0].dispatch("click");
  await elements["params-list"].children[2].children[3].dispatch("click");
  elements["new-key"].value = "added";
  elements["new-value"].value = "3";
  await elements["add-form"].dispatch("submit");
  elements["new-key"].value = "pending";
  await elements["new-key"].dispatch("input");
  elements["new-value"].value = "4";
  await elements["new-value"].dispatch("input");
  elements["import-input"].value = "next=5";
  await elements["import-input"].dispatch("input");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(sessionWrites.at(-1), {
    interfaceDraft: {
      tabId: 7,
      url: draftUrl,
      newKey: "pending",
      newValue: "4",
      importInput: "next=5",
      rows: [
        { id: "row-0", key: "q", value: "working", enabled: true },
        { id: "row-1", key: "q", value: "last", enabled: false },
        { id: "row-3", key: "added", value: "3", enabled: true },
      ],
    },
  });
});

test("reopening the source tab restores unfinished interface draft edits", async (t) => {
  const draftUrl = "https://api.example.com/search?q=first&q=last&remove=1";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page?a=1" }],
    interfaceDraft: {
      tabId: 7,
      url: draftUrl,
      rows: [
        { id: "row-0", key: "q", value: "working", enabled: true },
        { id: "row-1", key: "q", value: "last", enabled: false },
        { id: "row-3", key: "added", value: "3", enabled: true },
      ],
      newKey: "pending",
      newValue: "4",
      importInput: "next=5",
    },
  });
  t.after(environment.restore);

  const { elements } = environment;
  assert.equal(elements["url-input"].value, "https://api.example.com/search?q=working&added=3");
  assert.equal(elements["params-list"].children.length, 3);
  assert.equal(elements["params-list"].children[1].children[0].attributes.get("aria-checked"), "false");
  assert.equal(elements.summary.textContent, "共 3 个参数 · 4 项改动");
  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements["new-key"].value, "pending");
  assert.equal(elements["new-value"].value, "4");
  assert.equal(elements["import-input"].value, "next=5");
  assert.equal(elements["import-panel"].hidden, false);
  assert.equal(elements["add-form"].hidden, true);
  assert.equal(elements.status.textContent, "已恢复未应用的接口草稿修改");
});

test("invalid interface draft rows are ignored without changing its original URL", async (t) => {
  const draftUrl = "https://api.example.com/search?q=first&q=last";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://product.example.com/page?a=1" }],
    interfaceDraft: {
      tabId: 7,
      url: draftUrl,
      rows: [
        { id: "row-0", key: "q", value: "working", enabled: true },
        { id: "row-0", key: "q", value: "last", enabled: false },
      ],
    },
  });
  t.after(environment.restore);

  const { elements } = environment;
  assert.equal(elements["url-input"].value, draftUrl);
  assert.equal(elements.summary.textContent, "共 2 个参数");
  assert.equal(elements["apply-button"].disabled, true);
});

test("exiting draft clears session state and restores the active page draft", async (t) => {
  const pageUrl = "https://product.example.com/page?a=1";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: pageUrl }],
    interfaceDraft: { tabId: 7, url: "https://api.example.com/search?q=1" },
    editorDraft: {
      pageUrl,
      rows: [{ id: "row-0", key: "a", value: "working", enabled: true }],
    },
  });
  t.after(environment.restore);

  await environment.elements["exit-interface-draft"].dispatch("click");

  assert.equal(environment.elements["url-input"].value, "https://product.example.com/page?a=working");
  assert.equal(environment.elements["interface-draft-banner"].hidden, true);
  assert.equal(environment.elements["apply-button"].disabled, false);
  assert.equal(environment.elements.status.textContent, "已退出接口草稿，已恢复页面参数修改");
  assert.equal(environment.sessionRemovals.includes("interfaceDraft"), true);
  assert.deepEqual(environment.confirmMessages, []);
});

test("canceling exit preserves changed rows and unfinished interface input", async () => {
  for (const edit of ["row", "add", "import"]) {
    const draftUrl = "https://api.example.com/search?q=1";
    const environment = await loadPopup({
      tabs: [{ id: 7, url: "https://product.example.com/page?a=1" }],
      interfaceDraft: { tabId: 7, url: draftUrl },
      confirmResult: false,
    });
    try {
      const { elements } = environment;
      if (edit === "row") {
        const valueInput = elements["params-list"].children[0].children[2].children[0];
        valueInput.value = "working";
        await valueInput.dispatch("input");
      } else if (edit === "add") {
        elements["new-value"].value = "pending";
        await elements["new-value"].dispatch("input");
      } else {
        elements["import-input"].value = "pending=1";
        await elements["import-input"].dispatch("input");
      }

      await elements["exit-interface-draft"].dispatch("click");

      assert.deepEqual(environment.confirmMessages, ["退出会丢弃未应用的接口草稿修改，继续吗？"]);
      assert.equal(elements["interface-draft-banner"].hidden, false);
      assert.equal(elements["url-input"].value, edit === "row"
        ? "https://api.example.com/search?q=working"
        : draftUrl);
      assert.equal(elements["new-value"].value, edit === "add" ? "pending" : "");
      assert.equal(elements["import-input"].value, edit === "import" ? "pending=1" : "");
      assert.equal(environment.sessionRemovals.includes("interfaceDraft"), false);
      assert.equal(elements.status.textContent, "已保留未应用的接口草稿");
    } finally {
      environment.restore();
    }
  }
});

test("share button directly copies the ParamEase product homepage", async (t) => {
  const shared = [];
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    share: async (data) => shared.push(data),
  });
  t.after(environment.restore);

  await environment.elements["share-button"].dispatch("click");

  assert.deepEqual(shared, []);
  assert.deepEqual(environment.clipboardWrites, ["https://paramease.nemoob.cn"]);
  assert.equal(environment.elements.status.textContent, "产品链接复制成功");
});

test("parameter row copies its current decoded value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?title=%E4%B8%AD%E5%89%A7" }],
  });
  t.after(environment.restore);

  const { clipboardWrites, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[2];
  const valueInput = valueWrap.children[0];
  valueInput.value = "新中剧 + 1";
  await valueInput.dispatch("input");
  await valueWrap.children[1].dispatch("click");

  assert.deepEqual(clipboardWrites, ["新中剧 + 1"]);
  assert.equal(elements.status.textContent, "参数值已复制");
  assert.equal(elements["apply-button"].disabled, false);
});

test("parameter value copy failure selects the editable value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?token=abc" }],
    clipboardError: new Error("clipboard unavailable"),
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[2];
  const valueInput = valueWrap.children[0];
  await valueWrap.children[1].dispatch("click");

  assert.equal(document.activeElement, valueInput);
  assert.equal(valueInput.selected, true);
  assert.equal(elements.status.textContent, "复制失败，请手动复制");
  assert.equal(elements.status.dataset.kind, "error");
});

test("parameter row can copy an empty value", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?empty=" }],
  });
  t.after(environment.restore);

  const { clipboardWrites, elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[2];
  await valueWrap.children[1].dispatch("click");

  assert.deepEqual(clipboardWrites, [""]);
  assert.equal(elements.status.textContent, "参数值已复制");
});

test("batch import merges a query string into the current parameters", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["import-toggle"].dispatch("click");
  assert.equal(elements["import-panel"].hidden, false);

  elements["import-input"].value = "title=%E4%B8%AD%E5%89%A7&tag=first&tag=last";
  await elements["import-merge-button"].dispatch("click");

  assert.equal(elements["params-list"].children.length, 4);
  assert.equal(elements["url-input"].value, "https://example.com/?a=1&title=%E4%B8%AD%E5%89%A7&tag=first&tag=last");
  assert.equal(elements.status.textContent, "已合并 3 个参数");
  assert.equal(elements["apply-button"].disabled, false);
});

test("batch import can replace all parameters from a full URL", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?old=1&keep=2" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "https://source.example/path?tag=first&tag=last#part";
  await elements["import-replace-button"].dispatch("click");

  assert.equal(elements["params-list"].children.length, 2);
  assert.equal(elements["url-input"].value, "https://example.com/?tag=first&tag=last");
  assert.equal(elements.status.textContent, "已替换为 2 个参数");
  assert.equal(elements["apply-button"].disabled, false);
});

test("batch import undo restores the complete working state for replace and merge", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&tag=first" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  const firstValue = elements["params-list"].children[0].children[2].children[0];
  firstValue.value = "working";
  await firstValue.dispatch("input");
  await elements["params-list"].children[1].children[0].dispatch("click");
  elements["new-key"].value = "kept";
  elements["new-value"].value = "draft";
  await elements["add-form"].dispatch("submit");

  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "replacement=1";
  await elements["import-replace-button"].dispatch("click");
  assert.equal(elements["undo-message"].textContent, "已替换为 1 个参数");
  assert.equal(elements["undo-banner"].hidden, false);

  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=working&kept=draft");
  assert.equal(elements["params-list"].children[1].children[0].attributes.get("aria-checked"), "false");
  assert.equal(elements.status.textContent, "已撤销批量导入");
  assert.equal(elements["undo-banner"].hidden, true);

  elements["new-key"].value = "fresh";
  elements["new-value"].value = "2";
  await elements["add-form"].dispatch("submit");
  assert.equal(elements["params-list"].children[3].dataset.rowId, "row-3");
  assert.equal(new Set(elements["params-list"].children.map(({ dataset }) => dataset.rowId)).size, 4);

  const beforeMerge = elements["url-input"].value;
  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "merged=first&merged=last";
  await elements["import-merge-button"].dispatch("click");
  assert.equal(elements["undo-message"].textContent, "已合并 2 个参数");
  assert.equal(elements["undo-banner"].hidden, false);

  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, beforeMerge);
  assert.equal(elements["params-list"].children.length, 4);
  assert.equal(elements.status.textContent, "已撤销批量导入");
});

test("editing after batch import invalidates its snapshot undo", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "added=2";
  await elements["import-merge-button"].dispatch("click");
  assert.equal(elements["undo-banner"].hidden, false);

  const importedValue = elements["params-list"].children[1].children[2].children[0];
  importedValue.value = "working";
  await importedValue.dispatch("input");
  assert.equal(elements["undo-banner"].hidden, true);

  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=1&added=working");
});

test("new parameter fields expand only when requested", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  assert.equal(elements["add-form"].hidden, true);
  assert.equal(elements["add-toggle"].attributes.get("aria-expanded"), "false");

  await elements["add-toggle"].dispatch("click");
  assert.equal(elements["add-form"].hidden, false);
  assert.equal(elements["add-toggle"].attributes.get("aria-expanded"), "true");
  assert.equal(document.activeElement, elements["new-key"]);

  await elements["add-toggle"].dispatch("click");
  assert.equal(elements["add-form"].hidden, true);
  assert.equal(elements["add-toggle"].attributes.get("aria-expanded"), "false");

  await elements["add-toggle"].dispatch("click");
  await elements["import-toggle"].dispatch("click");
  assert.equal(elements["add-form"].hidden, true);
  assert.equal(elements["import-panel"].hidden, false);

  await elements["add-toggle"].dispatch("click");
  assert.equal(elements["add-form"].hidden, false);
  assert.equal(elements["import-panel"].hidden, true);
});

test("search shows an explicit no-match state and adding restores the full list", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&second=2" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  elements["search-input"].value = "missing";
  await elements["search-input"].dispatch("input");

  assert.equal(elements["match-count"].textContent, "0");
  assert.equal(elements["params-list"].children.length, 0);
  assert.equal(elements["empty-state"].hidden, false);
  assert.equal(elements["empty-state"].textContent, "没有匹配的参数，清空搜索可恢复列表。");

  elements["new-key"].value = "third";
  elements["new-value"].value = "3";
  await elements["add-form"].dispatch("submit");

  assert.equal(elements["search-input"].value, "");
  assert.equal(elements["match-count"].textContent, "3");
  assert.equal(elements["params-list"].children.length, 3);
  assert.equal(elements["params-list"].children[2].children[1].value, "third");
  assert.equal(elements["empty-state"].hidden, true);
});

test("an empty URL keeps the add-parameter guidance instead of a search no-match state", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  elements["search-input"].value = "missing";
  await elements["search-input"].dispatch("input");

  assert.equal(elements["empty-state"].hidden, false);
  assert.equal(elements["empty-state"].textContent, "当前 URL 没有参数，可以在下方添加。");
  assert.equal(elements["clear-all-button"].disabled, true);
});

test("supported pages focus parameter search for immediate filtering", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&second=2" }],
  });
  t.after(environment.restore);

  assert.equal(environment.document.activeElement, environment.elements["search-input"]);
});

test("Control or Command plus F returns to parameter search without changing the draft", async () => {
  for (const modifier of ["ctrlKey", "metaKey"]) {
    const environment = await loadPopup({
      tabs: [{ id: 7, url: "https://example.com/?first=1&tag=last" }],
    });
    try {
      const { document, elements } = environment;
      const editedValue = elements["params-list"].children[1].children[2].children[0];
      editedValue.value = "working";
      await editedValue.dispatch("input");
      elements["search-input"].value = "tag";
      await elements["search-input"].dispatch("input");
      const valueInput = elements["params-list"].children[0].children[2].children[0];
      valueInput.focus();

      const defaultPrevented = await document.dispatch("keydown", {
        key: "f",
        [modifier]: true,
      });

      assert.equal(defaultPrevented, true);
      assert.equal(document.activeElement, elements["search-input"]);
      assert.equal(elements["search-input"].selected, true);
      assert.equal(elements["search-input"].value, "tag");
      assert.equal(elements["url-input"].value, "https://example.com/?first=1&tag=working");
      assert.equal(elements["apply-button"].disabled, false);
      assert.equal(elements["params-list"].children.length, 1);
    } finally {
      environment.restore();
    }
  }
});

test("parameter search shortcut ignores unrelated and unavailable key events", async () => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1" }],
  });
  try {
    const { document, elements } = environment;
    const valueInput = elements["params-list"].children[0].children[2].children[0];
    for (const properties of [
      { key: "f" },
      { key: "f", ctrlKey: true, altKey: true },
      { key: "f", ctrlKey: true, shiftKey: true },
      { key: "f", ctrlKey: true, repeat: true },
      { key: "f", ctrlKey: true, isComposing: true },
    ]) {
      valueInput.focus();
      assert.equal(await document.dispatch("keydown", properties), false);
      assert.equal(document.activeElement, valueInput);
    }
  } finally {
    environment.restore();
  }

  const unavailable = await loadPopup({ tabs: [{ id: 7, url: "chrome://settings/" }] });
  try {
    assert.equal(await unavailable.document.dispatch("keydown", { key: "f", ctrlKey: true }), false);
    assert.notEqual(unavailable.document.activeElement, unavailable.elements["search-input"]);
  } finally {
    unavailable.restore();
  }
});

test("search Escape clears the filter without changing the parameter draft", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&second=2" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const editedValue = elements["params-list"].children[1].children[2].children[0];
  editedValue.value = "working";
  await editedValue.dispatch("input");
  elements["search-input"].value = "first";
  await elements["search-input"].dispatch("input");

  const defaultPrevented = await elements["search-input"].dispatch("keydown", { key: "Escape" });

  assert.equal(defaultPrevented, true);
  assert.equal(elements["search-input"].value, "");
  assert.equal(document.activeElement, elements["search-input"]);
  assert.equal(elements["match-count"].textContent, "2");
  assert.equal(elements["params-list"].children.length, 2);
  assert.equal(elements["url-input"].value, "https://example.com/?first=1&second=working");
  assert.equal(elements["apply-button"].disabled, false);
});

test("search Escape ignores empty, modifier-key, repeated, and composing input", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&second=2" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const searchInput = elements["search-input"];
  for (const [value, properties] of [
    ["", { key: "Escape" }],
    ["first", { key: "Escape", ctrlKey: true }],
    ["first", { key: "Escape", metaKey: true }],
    ["first", { key: "Escape", altKey: true }],
    ["first", { key: "Escape", shiftKey: true }],
    ["first", { key: "Escape", repeat: true }],
    ["first", { key: "Escape", isComposing: true }],
  ]) {
    searchInput.value = value;
    await searchInput.dispatch("input");
    searchInput.focus();
    assert.equal(await searchInput.dispatch("keydown", properties), false);
    assert.equal(document.activeElement, searchInput);
    assert.equal(searchInput.value, value);
  }
});

test("search Enter selects the first matching parameter value for editing", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&tag=first&tag=last" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  assert.equal(elements["match-count"].textContent, "2");
  const defaultPrevented = await elements["search-input"].dispatch("keydown", { key: "Enter" });

  const firstMatchValue = elements["params-list"].children[0].children[2].children[0];
  assert.equal(defaultPrevented, true);
  assert.equal(document.activeElement, firstMatchValue);
  assert.equal(firstMatchValue.selected, true);
  assert.equal(firstMatchValue.value, "first");
  assert.equal(elements["match-count"].textContent, "1/2");
  assert.equal(elements["url-input"].value, "https://example.com/?first=1&tag=first&tag=last");
});

test("search Shift+Enter selects the first matching parameter name for editing", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&tag=first&tag=last" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  const defaultPrevented = await elements["search-input"].dispatch("keydown", {
    key: "Enter",
    shiftKey: true,
  });

  const firstMatchKey = elements["params-list"].children[0].children[1];
  assert.equal(defaultPrevented, true);
  assert.equal(document.activeElement, firstMatchKey);
  assert.equal(firstMatchKey.selected, true);
  assert.equal(firstMatchKey.value, "tag");
  assert.equal(elements["match-count"].textContent, "1/2");
  assert.equal(elements["url-input"].value, "https://example.com/?first=1&tag=first&tag=last");
});

test("search Enter continues through matching values and wraps without losing edits", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&tag=first&tag=last" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  await elements["search-input"].dispatch("keydown", { key: "Enter" });

  const firstMatchValue = elements["params-list"].children[0].children[2].children[0];
  const secondMatchValue = elements["params-list"].children[1].children[2].children[0];
  firstMatchValue.value = "working";
  await firstMatchValue.dispatch("input");

  assert.equal(await document.dispatch("keydown", { key: "Enter" }), true);
  assert.equal(document.activeElement, secondMatchValue);
  assert.equal(secondMatchValue.selected, true);
  assert.equal(elements["match-count"].textContent, "2/2");

  assert.equal(await document.dispatch("keydown", { key: "Enter" }), true);
  assert.equal(document.activeElement, firstMatchValue);
  assert.equal(elements["match-count"].textContent, "1/2");
  assert.equal(elements["url-input"].value, "https://example.com/?first=1&tag=working&tag=last");
  assert.equal(elements["apply-button"].disabled, false);
});

test("search Shift+Enter continues through matching parameter names and wraps", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&tag=first&tag=last" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  await elements["search-input"].dispatch("keydown", { key: "Enter", shiftKey: true });

  const firstMatchKey = elements["params-list"].children[0].children[1];
  const secondMatchKey = elements["params-list"].children[1].children[1];
  assert.equal(await document.dispatch("keydown", { key: "Enter", shiftKey: true }), true);
  assert.equal(document.activeElement, secondMatchKey);
  assert.equal(secondMatchKey.selected, true);
  assert.equal(elements["match-count"].textContent, "2/2");

  assert.equal(await document.dispatch("keydown", { key: "Enter", shiftKey: true }), true);
  assert.equal(document.activeElement, firstMatchKey);
  assert.equal(elements["match-count"].textContent, "1/2");
  assert.equal(elements["url-input"].value, "https://example.com/?first=1&tag=first&tag=last");
});

test("changing or clearing search resets the current match position", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?tag=first&tag=last&other=tag" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  await elements["search-input"].dispatch("keydown", { key: "Enter" });
  assert.equal(elements["match-count"].textContent, "1/3");

  elements["search-input"].value = "last";
  await elements["search-input"].dispatch("input");
  assert.equal(elements["match-count"].textContent, "1");

  await elements["search-input"].dispatch("keydown", { key: "Escape" });
  assert.equal(elements["match-count"].textContent, "3");
});

test("search result cycling ignores unavailable key events and unrelated inputs", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?tag=first&tag=last" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");
  const firstMatchValue = elements["params-list"].children[0].children[2].children[0];

  for (const properties of [
    { key: "Enter", ctrlKey: true },
    { key: "Enter", metaKey: true },
    { key: "Enter", altKey: true },
    { key: "Enter", repeat: true },
    { key: "Enter", isComposing: true },
  ]) {
    firstMatchValue.focus();
    assert.equal(await document.dispatch("keydown", properties), false);
    assert.equal(document.activeElement, firstMatchValue);
  }

  elements["new-key"].focus();
  assert.equal(await document.dispatch("keydown", { key: "Enter" }), false);
  assert.equal(document.activeElement, elements["new-key"]);

  elements["search-input"].focus();
  assert.equal(await document.dispatch("keydown", { key: "Enter", target: elements["search-input"] }), false);
  assert.equal(document.activeElement, elements["search-input"]);

  elements["search-input"].value = "";
  await elements["search-input"].dispatch("input");
  firstMatchValue.focus();
  assert.equal(await document.dispatch("keydown", { key: "Enter" }), false);
  assert.equal(document.activeElement, firstMatchValue);
});

test("search Enter ignores empty, unmatched, modified, repeated, and composing input", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?first=1&second=2" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const searchInput = elements["search-input"];
  for (const [value, properties] of [
    ["", { key: "Enter" }],
    ["first", { key: "Enter", ctrlKey: true }],
    ["first", { key: "Enter", metaKey: true }],
    ["first", { key: "Enter", altKey: true }],
    ["first", { key: "Enter", repeat: true }],
    ["first", { key: "Enter", isComposing: true }],
  ]) {
    searchInput.value = value;
    await searchInput.dispatch("input");
    searchInput.focus();
    assert.equal(await searchInput.dispatch("keydown", properties), false);
    assert.equal(document.activeElement, searchInput);
  }

  searchInput.value = "missing";
  await searchInput.dispatch("input");
  assert.equal(await searchInput.dispatch("keydown", { key: "Enter" }), false);
  assert.equal(document.activeElement, searchInput);
});

test("adding after replace uses a fresh row identity", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&b=2&c=3" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "x=1";
  await elements["import-replace-button"].dispatch("click");
  elements["new-key"].value = "new";
  elements["new-value"].value = "4";
  await elements["add-form"].dispatch("submit");

  const addedValueWrap = elements["params-list"].children[1].children[2];
  assert.equal(addedValueWrap.children[3].children[1].textContent, "已新增");
  assert.equal(elements.summary.textContent, "共 2 个参数 · 4 项改动");
});

test("batch import keeps the panel open and explains invalid input", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  await elements["import-toggle"].dispatch("click");
  elements["import-input"].value = "   ";
  await elements["import-merge-button"].dispatch("click");

  assert.equal(elements["import-panel"].hidden, false);
  assert.equal(elements["import-error"].textContent, "请输入包含参数的完整 URL 或 Query String");
  assert.equal(elements["import-input"].attributes.get("aria-invalid"), "true");
  assert.equal(document.activeElement, elements["import-input"]);
  assert.equal(elements["url-input"].value, "https://example.com/?a=1");
});

test("initial load failure clears and locks the editor", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 8, url: "chrome://settings/" }],
  });
  t.after(environment.restore);

  const { elements, updates } = environment;
  assert.equal(elements["url-input"].value, "");
  assert.equal(elements["params-list"].children.length, 0);
  assert.equal(elements["empty-state"].hidden, true);
  assert.equal(elements["new-key"].disabled, true);
  assert.equal(elements["new-value"].disabled, true);
  assert.equal(elements["add-button"].disabled, true);
  assert.equal(elements["add-toggle"].disabled, true);
  assert.equal(elements["clear-all-button"].disabled, true);
  assert.equal(elements["import-toggle"].disabled, true);
  assert.notEqual(environment.document.activeElement, elements["search-input"]);

  elements["new-key"].value = "stale";
  await elements["add-form"].dispatch("submit");
  await elements["apply-button"].dispatch("click");

  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements.summary.textContent, "共 0 个参数");
  assert.deepEqual(updates, []);
});

test("apply rechecks the active page before navigating", async (t) => {
  const originalTab = { id: 7, url: "https://example.com/?a=1" };
  const environment = await loadPopup({ tabs: [originalTab, originalTab] });
  t.after(environment.restore);

  const { elements, sessionRemovals } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "2";
  await valueInput.dispatch("input");
  await elements["apply-button"].dispatch("click");

  assert.deepEqual(environment.updates, [{
    tabId: 7,
    update: { url: "https://example.com/?a=2" },
  }]);
  assert.ok(sessionRemovals.includes("urlEditorDraft:7"));
  assert.equal(environment.windowCloses.length, 1);
});

test("Control or Command plus Enter safely applies the edited URL", async () => {
  for (const modifier of ["ctrlKey", "metaKey"]) {
    const originalTab = { id: 7, url: "https://example.com/?a=1" };
    const environment = await loadPopup({ tabs: [originalTab, originalTab] });
    try {
      const { document, elements } = environment;
      const valueInput = elements["params-list"].children[0].children[2].children[0];
      valueInput.value = modifier === "ctrlKey" ? "control" : "command";
      await valueInput.dispatch("input");
      valueInput.focus();

      const defaultPrevented = await document.dispatch("keydown", {
        key: "Enter",
        [modifier]: true,
      });

      assert.equal(defaultPrevented, true);
      assert.deepEqual(environment.updates, [{
        tabId: 7,
        update: { url: `https://example.com/?a=${modifier === "ctrlKey" ? "control" : "command"}` },
      }]);
      assert.equal(environment.windowCloses.length, 1);
    } finally {
      environment.restore();
    }
  }
});

test("apply button preserves pending add and import input", async (t) => {
  const originalTab = { id: 7, url: "https://example.com/?a=1" };
  const environment = await loadPopup({ tabs: [originalTab, originalTab] });
  t.after(environment.restore);

  const { document, elements } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");

  elements["new-key"].value = "pending-key";
  elements["new-value"].value = "pending-value";
  await elements["apply-button"].dispatch("click");

  assert.equal(elements["add-form"].hidden, false);
  assert.equal(elements["add-toggle"].attributes.get("aria-expanded"), "true");
  assert.equal(elements["new-key"].value, "pending-key");
  assert.equal(elements["new-value"].value, "pending-value");
  assert.equal(document.activeElement, elements["new-key"]);
  assert.match(elements.status.textContent, /先添加或清空/);

  elements["new-key"].value = "";
  elements["new-value"].value = "";
  elements["import-input"].value = "pending=1";
  await elements["apply-button"].dispatch("click");

  assert.equal(elements["import-panel"].hidden, false);
  assert.equal(elements["import-toggle"].attributes.get("aria-expanded"), "true");
  assert.equal(elements["import-input"].value, "pending=1");
  assert.equal(document.activeElement, elements["import-input"]);
  assert.match(elements.status.textContent, /先完成或清空/);
  assert.deepEqual(environment.updates, []);
  assert.deepEqual(environment.windowCloses, []);
});

test("apply shortcut exposes pending add or import input instead of bypassing it", async (t) => {
  const originalTab = { id: 7, url: "https://example.com/?a=1" };
  const environment = await loadPopup({ tabs: [originalTab, originalTab] });
  t.after(environment.restore);

  const { document, elements } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");

  for (const [pendingInput, focusedInput] of [
    [elements["new-key"], elements["new-key"]],
    [elements["new-value"], elements["new-key"]],
    [elements["import-input"], elements["import-input"]],
  ]) {
    pendingInput.value = "pending";
    valueInput.focus();
    const defaultPrevented = await document.dispatch("keydown", {
      key: "Enter",
      ctrlKey: true,
    });
    assert.equal(defaultPrevented, true);
    assert.equal(document.activeElement, focusedInput);
    assert.equal(pendingInput.value, "pending");
    pendingInput.value = "";
  }

  valueInput.focus();
  assert.equal(await document.dispatch("keydown", { key: "Enter" }), false);
  assert.equal(await document.dispatch("keydown", { key: "Enter", ctrlKey: true, shiftKey: true }), false);
  assert.deepEqual(environment.updates, []);
  assert.deepEqual(environment.windowCloses, []);
});

test("apply keeps edits when the active page changed", async (t) => {
  const environment = await loadPopup({
    tabs: [
      { id: 7, url: "https://example.com/?a=1" },
      { id: 7, url: "https://example.com/next?b=2" },
    ],
  });
  t.after(environment.restore);

  const { elements } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");
  await elements["apply-button"].dispatch("click");

  assert.deepEqual(environment.updates, []);
  assert.deepEqual(environment.windowCloses, []);
  assert.equal(elements["url-input"].value, "https://example.com/?a=working");
  assert.equal(elements["apply-button"].disabled, false);
  assert.match(elements.status.textContent, /页面地址已变化，修改未应用/);
  assert.equal(elements.status.dataset.kind, "error");
});

test("a failed page update keeps the session draft", async (t) => {
  const environment = await loadPopup({
    tabs: [
      { id: 7, url: "https://example.com/?a=1" },
      { id: 7, url: "https://example.com/?a=1" },
    ],
    updateError: new Error("navigation failed"),
  });
  t.after(environment.restore);

  const { elements, sessionRemovals, sessionWrites } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");
  await elements["apply-button"].dispatch("click");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(environment.updates, []);
  assert.deepEqual(environment.windowCloses, []);
  assert.equal(sessionWrites.at(-1)["urlEditorDraft:7"].rows[0].value, "working");
  assert.equal(sessionRemovals.includes("urlEditorDraft:7"), false);
  assert.equal(elements.status.textContent, "应用失败，修改内容已保留");
});

test("delete and undo announce changes and restore focus", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&b=2" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const deleteButton = elements["params-list"].children[0].children[3];
  deleteButton.focus();
  await deleteButton.dispatch("click");

  assert.match(elements.status.textContent, /已删除参数 a/);
  assert.equal(document.activeElement, elements["undo-button"]);

  await elements["undo-button"].dispatch("click");

  assert.match(elements.status.textContent, /已撤销删除/);
  assert.equal(document.activeElement, elements["params-list"].children[0].children[1]);
});

test("clear all removes the working query and undo restores every row state", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/path?tag=first&tag=last&off=3#part" }],
  });
  t.after(environment.restore);

  const { document, elements } = environment;
  const firstValue = elements["params-list"].children[0].children[2].children[0];
  firstValue.value = "working";
  await firstValue.dispatch("input");
  await elements["params-list"].children[2].children[0].dispatch("click");
  elements["search-input"].value = "tag";
  await elements["search-input"].dispatch("input");

  assert.equal(elements["clear-all-button"].disabled, false);
  await elements["clear-all-button"].dispatch("click");

  assert.equal(elements["url-input"].value, "https://example.com/path#part");
  assert.equal(elements["search-input"].value, "");
  assert.equal(elements["params-list"].children.length, 0);
  assert.equal(elements["empty-state"].hidden, false);
  assert.equal(elements["clear-all-button"].disabled, true);
  assert.equal(elements["undo-message"].textContent, "已清空全部参数");
  assert.equal(document.activeElement, elements["undo-button"]);

  await elements["undo-button"].dispatch("click");

  assert.equal(elements["url-input"].value, "https://example.com/path?tag=working&tag=last#part");
  assert.equal(elements["params-list"].children.length, 3);
  assert.equal(elements["params-list"].children[0].children[1].value, "tag");
  assert.equal(elements["params-list"].children[1].children[1].value, "tag");
  assert.equal(elements["params-list"].children[2].children[0].attributes.get("aria-checked"), "false");
  assert.equal(elements.status.textContent, "已撤销清空");
  assert.equal(document.activeElement, elements["params-list"].children[0].children[1]);
});

test("adding after clear invalidates its snapshot undo", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/path?a=1#part" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["clear-all-button"].dispatch("click");
  elements["new-key"].value = "fresh";
  elements["new-value"].value = "2";
  await elements["add-form"].dispatch("submit");

  assert.equal(elements["undo-banner"].hidden, true);
  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/path?fresh=2#part");
  assert.equal(elements["params-list"].children.length, 1);
});

test("unfinished parameter edits are saved as a tab-scoped session draft", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/path?tag=first&tag=last#part" }],
  });
  t.after(environment.restore);

  const { elements, sessionWrites } = environment;
  const firstValue = elements["params-list"].children[0].children[2].children[0];
  firstValue.value = "working";
  await firstValue.dispatch("input");
  await elements["params-list"].children[1].children[0].dispatch("click");
  elements["new-key"].value = "added";
  elements["new-value"].value = "3";
  await elements["add-form"].dispatch("submit");
  await new Promise((resolve) => setImmediate(resolve));

  const saved = sessionWrites.at(-1)["urlEditorDraft:7"];
  assert.equal(saved.pageUrl, "https://example.com/path?tag=first&tag=last#part");
  assert.deepEqual(saved.rows, [
    { id: "row-0", key: "tag", value: "working", enabled: true },
    { id: "row-1", key: "tag", value: "last", enabled: false },
    { id: "row-2", key: "added", value: "3", enabled: true },
  ]);
});

test("unfinished add and import input are saved before changing the URL", async (t) => {
  const pageUrl = "https://example.com/path?tag=first#part";
  const environment = await loadPopup({ tabs: [{ id: 7, url: pageUrl }] });
  t.after(environment.restore);

  const { elements, sessionWrites } = environment;
  elements["new-key"].value = "pending";
  await elements["new-key"].dispatch("input");
  elements["new-value"].value = "2";
  await elements["new-value"].dispatch("input");
  elements["import-input"].value = "next=3";
  await elements["import-input"].dispatch("input");
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(sessionWrites.at(-1)["urlEditorDraft:7"], {
    pageUrl,
    rows: [{ id: "row-0", key: "tag", value: "first", enabled: true }],
    newKey: "pending",
    newValue: "2",
    importInput: "next=3",
  });
  assert.equal(elements["apply-button"].disabled, true);
});

test("reopening the same page restores an unfinished parameter draft", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/path?tag=first&tag=last#part" }],
    editorDraft: {
      pageUrl: "https://example.com/path?tag=first&tag=last#part",
      rows: [
        { id: "row-0", key: "tag", value: "working", enabled: true },
        { id: "row-1", key: "tag", value: "last", enabled: false },
        { id: "row-2", key: "added", value: "3", enabled: true },
      ],
    },
  });
  t.after(environment.restore);

  const { elements } = environment;
  assert.equal(elements["url-input"].value, "https://example.com/path?tag=working&added=3#part");
  assert.equal(elements["params-list"].children.length, 3);
  assert.equal(elements["params-list"].children[1].children[0].attributes.get("aria-checked"), "false");
  assert.equal(elements.summary.textContent, "共 3 个参数 · 3 项改动");
  assert.equal(elements["apply-button"].disabled, false);
  assert.equal(elements.status.textContent, "已恢复未应用的参数修改");
});

test("reopening the same page restores unfinished add and import input", async (t) => {
  const pageUrl = "https://example.com/path?tag=first#part";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: pageUrl }],
    editorDraft: {
      pageUrl,
      rows: [{ id: "row-0", key: "tag", value: "first", enabled: true }],
      newKey: "pending",
      newValue: "2",
      importInput: "next=3",
    },
  });
  t.after(environment.restore);

  const { elements } = environment;
  assert.equal(elements["url-input"].value, pageUrl);
  assert.equal(elements["new-key"].value, "pending");
  assert.equal(elements["new-value"].value, "2");
  assert.equal(elements["import-input"].value, "next=3");
  assert.equal(elements["import-panel"].hidden, false);
  assert.equal(elements["import-toggle"].attributes.get("aria-expanded"), "true");
  assert.equal(elements["add-form"].hidden, true);
  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements.status.textContent, "已恢复未应用的参数修改");
});

test("clearing unfinished input removes an otherwise unchanged page draft", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { elements, sessionRemovals, sessionWrites } = environment;
  elements["new-key"].value = "pending";
  await elements["new-key"].dispatch("input");
  assert.equal(sessionWrites.at(-1)["urlEditorDraft:7"].newKey, "pending");

  elements["new-key"].value = "";
  await elements["new-key"].dispatch("input");
  await new Promise((resolve) => setImmediate(resolve));

  assert.ok(sessionRemovals.includes("urlEditorDraft:7"));
});

test("a stale editor draft is removed without changing the current page", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/new?a=1" }],
    editorDraft: {
      pageUrl: "https://example.com/old?a=1",
      rows: [{ id: "row-0", key: "a", value: "stale", enabled: true }],
      newKey: "stale-key",
      importInput: "stale=1",
    },
  });
  t.after(environment.restore);

  assert.equal(environment.elements["url-input"].value, "https://example.com/new?a=1");
  assert.equal(environment.elements["new-key"].value, "");
  assert.equal(environment.elements["import-input"].value, "");
  assert.equal(environment.elements["apply-button"].disabled, true);
  assert.ok(environment.sessionRemovals.includes("urlEditorDraft:7"));
});

test("returning to the original URL clears the saved editor draft", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { elements, sessionRemovals } = environment;
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "working";
  await valueInput.dispatch("input");
  valueInput.value = "1";
  await valueInput.dispatch("input");
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(elements["apply-button"].disabled, true);
  assert.ok(sessionRemovals.includes("urlEditorDraft:7"));
});

test("theme fallback warning remains visible after a valid tab loads", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
    storageError: new Error("storage unavailable"),
  });
  t.after(environment.restore);

  assert.equal(environment.document.documentElement.dataset.theme, "precision");
  assert.equal(environment.elements.status.textContent, "主题读取失败，已使用默认主题");
});

test("undo restoring the original rows clears dirty state", async (t) => {
  const originalUrl = "https://example.com/?title=%E4%B8%AD%E5%89%A7";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: originalUrl }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["params-list"].children[0].children[3].dispatch("click");
  assert.equal(elements["apply-button"].disabled, false);

  await elements["undo-button"].dispatch("click");

  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements.summary.textContent, "共 1 个参数");
  assert.equal(elements["url-input"].value, originalUrl);
});

test("disabling and re-enabling a parameter updates preview and state", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&b=2#part" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["params-list"].children[0].children[0].dispatch("click");

  const disabledRow = elements["params-list"].children[0];
  assert.equal(elements["url-input"].value, "https://example.com/?b=2#part");
  assert.equal(disabledRow.children[0].attributes.get("aria-checked"), "false");
  assert.match(disabledRow.className, /is-disabled/);
  assert.equal(disabledRow.children[2].children[3].children[1].textContent, "已禁用");
  assert.equal(elements.summary.textContent, "共 2 个参数 · 1 项改动");

  await disabledRow.children[0].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=1&b=2#part");
  assert.equal(elements["apply-button"].disabled, true);
});

test("row switch keeps keyboard focus after the list re-renders", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  const { document, elements } = environment;
  const toggle = elements["params-list"].children[0].children[0];
  toggle.focus();
  await toggle.dispatch("click");

  assert.equal(document.activeElement, elements["params-list"].children[0].children[0]);
});

test("modified and added rows expose explicit states", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  const valueWrap = elements["params-list"].children[0].children[2];
  valueWrap.children[0].value = "2";
  await valueWrap.children[0].dispatch("input");

  assert.match(elements["params-list"].children[0].className, /is-modified/);
  assert.equal(valueWrap.children[3].children[0].textContent, "原值：1");
  assert.equal(valueWrap.children[3].children[1].textContent, "已修改");

  elements["new-key"].value = "new";
  elements["new-value"].value = "3";
  await elements["add-form"].dispatch("submit");
  const addedValueWrap = elements["params-list"].children[1].children[2];
  assert.equal(addedValueWrap.children[3].children[1].textContent, "已新增");
  assert.equal(elements.summary.textContent, "共 2 个参数 · 2 项改动");
});

test("restore original is immediate and undo restores the working snapshot", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?a=1&b=2" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["params-list"].children[0].children[0].dispatch("click");
  await elements["restore-button"].dispatch("click");

  assert.equal(elements["url-input"].value, "https://example.com/?a=1&b=2");
  assert.equal(elements["undo-message"].textContent, "已恢复原始链接");
  assert.equal(elements["restore-button"].disabled, true);

  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?b=2");
  assert.equal(elements.status.textContent, "已撤销恢复");
});

test("editing after restore invalidates the old restore undo snapshot", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  const { elements } = environment;
  await elements["params-list"].children[0].children[0].dispatch("click");
  await elements["restore-button"].dispatch("click");
  const valueInput = elements["params-list"].children[0].children[2].children[0];
  valueInput.value = "new";
  await valueInput.dispatch("input");

  assert.equal(elements["undo-banner"].hidden, true);
  await elements["undo-button"].dispatch("click");
  assert.equal(elements["url-input"].value, "https://example.com/?a=new");
});

test("timestamp panel shows, copies, converts, and closes local values", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  const { clearedIntervals, clipboardWrites, elements } = environment;
  await elements["timestamp-button"].dispatch("click");
  assert.equal(elements["timestamp-panel"].hidden, false);
  assert.equal(elements["timestamp-seconds"].value.length, 10);
  assert.equal(elements["timestamp-milliseconds"].value.length, 13);
  assert.ok(elements["timestamp-timezone"].textContent);

  await elements["copy-timestamp-seconds"].dispatch("click");
  assert.deepEqual(clipboardWrites, [elements["timestamp-seconds"].value]);

  elements["timestamp-converter-input"].value = "1720958400000";
  await elements["timestamp-convert-button"].dispatch("click");
  assert.equal(elements["converted-seconds"].value, "1720958400");
  assert.equal(elements["converted-milliseconds"].value, "1720958400000");
  assert.match(elements["converted-time"].value, /^\d{4}-\d{2}-\d{2}/);
  assert.equal(elements["converted-grid"].hidden, false);

  await elements["timestamp-button"].dispatch("click");
  assert.equal(elements["timestamp-panel"].hidden, true);
  assert.equal(clearedIntervals.length, 1);
});

test("timestamp converter rejects invalid input without changing the URL", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  const { document, elements } = environment;
  await elements["timestamp-button"].dispatch("click");
  elements["timestamp-converter-input"].value = "not a timestamp";
  await elements["timestamp-convert-button"].dispatch("click");

  assert.equal(elements["timestamp-converter-error"].textContent, "请输入 10/13 位时间戳或日期时间");
  assert.equal(elements["converted-grid"].hidden, true);
  assert.equal(document.activeElement, elements["timestamp-converter-input"]);
  assert.equal(elements["url-input"].value, "https://example.com/?a=1");
  await elements["timestamp-button"].dispatch("click");
});

test("time-like rows preview and fill timestamps without misidentifying numeric IDs", async (t) => {
  const environment = await loadPopup({
    tabs: [{ id: 7, url: "https://example.com/?timestamp=1720958400&uid=1720958400&endTime=1720958400000" }],
  });
  t.after(environment.restore);

  const { elements } = environment;
  const timestampWrap = elements["params-list"].children[0].children[2];
  const uidWrap = elements["params-list"].children[1].children[2];
  const timestampPreview = timestampWrap.children.find(({ className }) => className === "timestamp-preview");
  const uidPreview = uidWrap.children.find(({ className }) => className === "timestamp-preview");
  assert.equal(timestampPreview.hidden, false);
  assert.match(timestampPreview.children[0].textContent, /^\d{4}-\d{2}-\d{2}/);
  assert.equal(uidPreview.hidden, true);

  const millisecondWrap = elements["params-list"].children[2].children[2];
  const millisecondPreview = millisecondWrap.children.find(({ className }) => className === "timestamp-preview");
  await millisecondPreview.children[1].dispatch("click");
  assert.match(millisecondWrap.children[0].value, /^\d{13}$/);

  await timestampPreview.children[1].dispatch("click");
  assert.match(timestampWrap.children[0].value, /^\d{10}$/);
  assert.equal(elements["apply-button"].disabled, false);

  timestampWrap.children[0].value = "invalid";
  await timestampWrap.children[0].dispatch("input");
  assert.equal(timestampPreview.hidden, true);
});
