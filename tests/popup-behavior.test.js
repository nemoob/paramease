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

  async dispatch(type) {
    const event = {
      currentTarget: this,
      target: this,
      preventDefault() {},
    };
    for (const listener of this.listeners.get(type) || []) {
      await listener(event);
    }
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
    this.elements["undo-banner"].hidden = true;
    this.elements["copy-button"].disabled = true;
    this.elements["apply-button"].disabled = true;
    this.themeInputs = ["precision", "aurora", "command"].map((value) => {
      const input = new FakeElement(this, "input");
      input.value = value;
      return input;
    });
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
}) {
  const document = new FakeDocument();
  const updates = [];
  const clipboardWrites = [];
  const sessionRemovals = [];
  const sidePanelOptions = [];
  const sidePanelOpens = [];
  const windowCloses = [];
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

  Object.defineProperties(globalThis, {
    document: { configurable: true, value: document },
    window: {
      configurable: true,
      value: { close: () => windowCloses.push(true), confirm: () => true },
    },
    chrome: {
      configurable: true,
      value: {
        storage: {
          local: {
            async get() {
              if (storageError) throw storageError;
              return {};
            },
            async set() {},
          },
          session: {
            async get(key) {
              return key === "interfaceDraft" && interfaceDraft ? { interfaceDraft } : {};
            },
            async remove(key) {
              sessionRemovals.push(key);
              if (key === "interfaceDraft") interfaceDraft = null;
            },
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
    document,
    elements: document.elements,
    restore,
    sidePanelOpens,
    sidePanelOptions,
    sessionRemovals,
    updates,
    windowCloses,
  };
}

test("capture entry opens the side panel for the current tab", async (t) => {
  const environment = await loadPopup({ tabs: [{ id: 7, url: "https://example.com/?a=1" }] });
  t.after(environment.restore);

  assert.equal(environment.elements["open-capture-button"].disabled, false);
  assert.deepEqual(environment.sidePanelOptions, [{ tabId: 7, path: "sidepanel.html", enabled: true }]);
  await environment.elements["open-capture-button"].dispatch("click");

  assert.deepEqual(environment.sidePanelOpens, [{ tabId: 7 }]);
  assert.equal(environment.windowCloses.length, 1);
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

test("exiting draft clears session state and restores the active page editor", async (t) => {
  const pageUrl = "https://product.example.com/page?a=1";
  const environment = await loadPopup({
    tabs: [{ id: 7, url: pageUrl }],
    interfaceDraft: { tabId: 7, url: "https://api.example.com/search?q=1" },
  });
  t.after(environment.restore);

  await environment.elements["exit-interface-draft"].dispatch("click");

  assert.equal(environment.elements["url-input"].value, pageUrl);
  assert.equal(environment.elements["interface-draft-banner"].hidden, true);
  assert.equal(environment.elements["apply-button"].disabled, true);
  assert.equal(environment.sessionRemovals.includes("interfaceDraft"), true);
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
  assert.equal(elements["import-toggle"].disabled, true);

  elements["new-key"].value = "stale";
  await elements["add-form"].dispatch("submit");
  await elements["apply-button"].dispatch("click");

  assert.equal(elements["apply-button"].disabled, true);
  assert.equal(elements.summary.textContent, "共 0 个参数");
  assert.deepEqual(updates, []);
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
