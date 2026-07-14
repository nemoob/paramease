import {
  buildUrl,
  encodeParamValue,
  filterRows,
  parseImportInput,
  parseUrl,
  validateNewParamKey,
} from "./url-params.js";

const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);
const THEMES = new Set(["precision", "aurora", "command"]);
const PRODUCT_URL = "https://paramease.nemoob.cn";

const state = {
  tabId: null,
  originalUrl: "",
  rows: [],
  dirty: false,
  deleted: null,
  theme: "precision",
};

let nextRowId = 0;

const elements = {
  shareButton: document.getElementById("share-button"),
  themeButton: document.getElementById("theme-button"),
  themePanel: document.getElementById("theme-panel"),
  urlInput: document.getElementById("url-input"),
  searchInput: document.getElementById("search-input"),
  matchCount: document.getElementById("match-count"),
  paramsList: document.getElementById("params-list"),
  emptyState: document.getElementById("empty-state"),
  importToggle: document.getElementById("import-toggle"),
  importPanel: document.getElementById("import-panel"),
  importInput: document.getElementById("import-input"),
  importMergeButton: document.getElementById("import-merge-button"),
  importReplaceButton: document.getElementById("import-replace-button"),
  importError: document.getElementById("import-error"),
  addForm: document.getElementById("add-form"),
  newKey: document.getElementById("new-key"),
  newValue: document.getElementById("new-value"),
  addButton: document.getElementById("add-button"),
  addError: document.getElementById("add-error"),
  summary: document.getElementById("summary"),
  undoBanner: document.getElementById("undo-banner"),
  undoButton: document.getElementById("undo-button"),
  status: document.getElementById("status"),
  copyButton: document.getElementById("copy-button"),
  applyButton: document.getElementById("apply-button"),
};

function setStatus(message, kind = "info") {
  elements.status.textContent = message;
  elements.status.dataset.kind = kind;
}

function currentUrl() {
  return buildUrl(state.originalUrl, state.rows);
}

function hasLoadedTab() {
  return typeof state.tabId === "number" && Boolean(state.originalUrl);
}

function setEditorDisabled(disabled) {
  elements.importToggle.disabled = disabled;
  elements.importInput.disabled = disabled;
  elements.importMergeButton.disabled = disabled;
  elements.importReplaceButton.disabled = disabled;
  elements.newKey.disabled = disabled;
  elements.newValue.disabled = disabled;
  elements.addButton.disabled = disabled;
}

function closeImportPanel() {
  elements.importPanel.hidden = true;
  elements.importToggle.setAttribute("aria-expanded", "false");
}

function clearEditorState() {
  state.tabId = null;
  state.originalUrl = "";
  state.rows = [];
  state.dirty = false;
  state.deleted = null;
  nextRowId = 0;
  elements.searchInput.value = "";
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  elements.newKey.value = "";
  elements.newValue.value = "";
  elements.addError.textContent = "";
  elements.undoBanner.hidden = true;
  elements.copyButton.disabled = true;
  elements.applyButton.disabled = true;
  setEditorDisabled(true);
  renderRows();
  renderSummary();
  renderUrlPreview();
}

function markDirty() {
  const originalRows = hasLoadedTab() ? parseUrl(state.originalUrl) : [];
  state.dirty = hasLoadedTab() && (
    state.rows.length !== originalRows.length
    || state.rows.some(({ key, value }, index) =>
      key !== originalRows[index].key || value !== originalRows[index].value,
    )
  );
  elements.applyButton.disabled = !state.dirty;
  renderSummary();
  renderUrlPreview();
}

function renderSummary() {
  elements.summary.textContent = `共 ${state.rows.length} 个参数${state.dirty ? " · 有修改" : ""}`;
}

function renderUrlPreview() {
  elements.urlInput.value = state.originalUrl ? currentUrl() : "";
}

function createInput(value, label, onInput) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = value;
  input.setAttribute("aria-label", label);
  input.addEventListener("input", (event) => onInput(event.currentTarget.value));
  return input;
}

function createParamRow(row) {
  const item = document.createElement("div");
  item.className = "param-row";
  item.dataset.rowId = row.id;

  const keyInput = createInput(row.key, "参数名", (value) => {
    row.key = value;
    markDirty();
  });

  const valueWrap = document.createElement("div");
  valueWrap.className = "value-wrap";
  const encoded = document.createElement("div");
  encoded.className = "encoded";
  const updateEncoded = (value) => {
    const preview = encodeParamValue(value);
    encoded.textContent = preview === value ? "" : `编码后：${preview}`;
    encoded.hidden = preview === value;
  };
  const valueInput = createInput(row.value, "参数值", (value) => {
    row.value = value;
    updateEncoded(value);
    markDirty();
  });

  const copyValue = document.createElement("button");
  copyValue.type = "button";
  copyValue.className = "copy-value-button";
  copyValue.textContent = "复制";
  copyValue.setAttribute("aria-label", `复制参数 ${row.key || "空参数名"} 的值`);
  copyValue.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(row.value);
      setStatus("参数值已复制");
    } catch {
      valueInput.focus();
      valueInput.select();
      setStatus("复制失败，请手动复制", "error");
    }
  });

  updateEncoded(row.value);
  valueWrap.append(valueInput, copyValue, encoded);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.setAttribute("aria-label", `删除参数 ${row.key || "空参数名"}`);
  remove.addEventListener("click", () => deleteRow(row.id));

  item.append(keyInput, valueWrap, remove);
  return item;
}

function renderRows() {
  const visibleRows = filterRows(state.rows, elements.searchInput.value);
  elements.paramsList.replaceChildren(...visibleRows.map(createParamRow));
  elements.matchCount.textContent = String(visibleRows.length);
  elements.emptyState.hidden = !hasLoadedTab() || state.rows.length !== 0;
}

function deleteRow(rowId) {
  const index = state.rows.findIndex(({ id }) => id === rowId);
  if (index < 0) return;
  const [row] = state.rows.splice(index, 1);
  state.deleted = { row, index };
  elements.undoBanner.hidden = false;
  markDirty();
  renderRows();
  setStatus(`已删除参数 ${row.key || "空参数名"}，可撤销`);
  elements.undoButton.focus();
}

function undoDelete() {
  if (!state.deleted) return;
  const { row, index } = state.deleted;
  state.rows.splice(index, 0, row);
  state.deleted = null;
  elements.undoBanner.hidden = true;
  markDirty();
  renderRows();
  setStatus("已撤销删除");
  const restoredRow = Array.from(elements.paramsList.children)
    .find(({ dataset }) => dataset.rowId === row.id);
  (restoredRow?.querySelector("input") || elements.searchInput).focus();
}

function addRow() {
  if (!hasLoadedTab()) return;
  const key = elements.newKey.value;
  const error = validateNewParamKey(key);
  elements.addError.textContent = error || "";
  if (error) {
    elements.newKey.focus();
    return;
  }
  state.rows.push({ id: `row-${nextRowId++}`, key: key.trim(), value: elements.newValue.value });
  elements.newKey.value = "";
  elements.newValue.value = "";
  markDirty();
  renderRows();
  elements.newKey.focus();
}

function importRows(mode) {
  if (!hasLoadedTab()) return;

  let importedRows;
  try {
    importedRows = parseImportInput(elements.importInput.value);
  } catch {
    elements.importError.textContent = "请输入包含参数的完整 URL 或 Query String";
    elements.importInput.setAttribute("aria-invalid", "true");
    elements.importInput.focus();
    return;
  }

  if (mode === "replace") {
    state.rows = importedRows.map(({ key, value }, index) => ({ id: `row-${index}`, key, value }));
    nextRowId = state.rows.length;
  } else {
    state.rows.push(...importedRows.map(({ key, value }) => ({ id: `row-${nextRowId++}`, key, value })));
  }

  state.deleted = null;
  elements.undoBanner.hidden = true;
  elements.searchInput.value = "";
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  markDirty();
  renderRows();
  setStatus(mode === "replace"
    ? `已替换为 ${importedRows.length} 个参数`
    : `已合并 ${importedRows.length} 个参数`);
}

async function readTheme() {
  let warning = "";
  try {
    const { theme = "precision" } = await chrome.storage.local.get("theme");
    state.theme = THEMES.has(theme) ? theme : "precision";
  } catch {
    state.theme = "precision";
    warning = "主题读取失败，已使用默认主题";
  }
  applyTheme(state.theme);
  return warning;
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector(`input[name="theme"][value="${theme}"]`).checked = true;
}

async function saveTheme(theme) {
  if (!THEMES.has(theme)) return;
  state.theme = theme;
  applyTheme(theme);
  try {
    await chrome.storage.local.set({ theme });
  } catch {
    setStatus("主题保存失败，本次打开期间仍然有效", "error");
  }
}

async function loadCurrentTab() {
  setStatus("");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== "number" || !tab.url) throw new Error("无法读取当前标签页");
  const url = new URL(tab.url);
  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) throw new Error("当前页面不支持 URL 参数编辑");
  state.tabId = tab.id;
  state.originalUrl = tab.url;
  state.rows = parseUrl(tab.url);
  nextRowId = state.rows.length;
  state.dirty = false;
  state.deleted = null;
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  elements.undoBanner.hidden = true;
  elements.copyButton.disabled = false;
  elements.applyButton.disabled = true;
  setEditorDisabled(false);
  renderRows();
  renderSummary();
  renderUrlPreview();
}

async function copyUrl() {
  if (!hasLoadedTab()) return;
  try {
    await navigator.clipboard.writeText(currentUrl());
    setStatus("链接复制成功");
  } catch {
    elements.urlInput.focus();
    elements.urlInput.select();
    setStatus("复制失败，请手动复制", "error");
  }
}

async function shareProduct() {
  try {
    await navigator.clipboard.writeText(PRODUCT_URL);
    setStatus("产品链接复制成功");
  } catch {
    setStatus("复制失败，请访问 paramease.nemoob.cn", "error");
  }
}

async function applyUrl() {
  if (!hasLoadedTab() || !state.dirty) return;
  try {
    await chrome.tabs.update(state.tabId, { url: currentUrl() });
    window.close();
  } catch {
    setStatus("应用失败，修改内容已保留", "error");
  }
}

function bindEvents() {
  elements.searchInput.addEventListener("input", renderRows);
  elements.importToggle.addEventListener("click", () => {
    elements.importPanel.hidden = !elements.importPanel.hidden;
    elements.importToggle.setAttribute("aria-expanded", String(!elements.importPanel.hidden));
    if (!elements.importPanel.hidden) elements.importInput.focus();
  });
  elements.importInput.addEventListener("input", () => {
    elements.importError.textContent = "";
    elements.importInput.setAttribute("aria-invalid", "false");
  });
  elements.importMergeButton.addEventListener("click", () => importRows("merge"));
  elements.importReplaceButton.addEventListener("click", () => importRows("replace"));
  elements.addForm.addEventListener("submit", (event) => { event.preventDefault(); addRow(); });
  elements.undoButton.addEventListener("click", undoDelete);
  elements.shareButton.addEventListener("click", shareProduct);
  elements.copyButton.addEventListener("click", copyUrl);
  elements.applyButton.addEventListener("click", applyUrl);
  elements.urlInput.addEventListener("click", () => elements.urlInput.select());
  elements.themeButton.addEventListener("click", () => {
    elements.themePanel.hidden = !elements.themePanel.hidden;
    elements.themeButton.setAttribute("aria-expanded", String(!elements.themePanel.hidden));
  });
  document.querySelectorAll('input[name="theme"]').forEach((input) => {
    input.addEventListener("change", () => saveTheme(input.value));
  });
}

function showLoadError(error) {
  const knownMessages = new Set(["无法读取当前标签页", "当前页面不支持 URL 参数编辑"]);
  const message = error instanceof Error && knownMessages.has(error.message)
    ? error.message
    : "链接格式无效";
  clearEditorState();
  setStatus(message, "error");
}

async function init() {
  bindEvents();
  const themeWarning = await readTheme();
  await loadCurrentTab();
  if (themeWarning) setStatus(themeWarning);
}

init().catch(showLoadError);
