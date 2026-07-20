import {
  buildUrl,
  countRowChanges,
  encodeParamValue,
  filterRows,
  getRowState,
  parseImportInput,
  parseUrl,
  validateNewParamKey,
} from "./url-params.js";
import {
  currentTimestamps,
  formatLocalDateTime,
  localTimeZone,
  parseTimestampInput,
  timestampPrecision,
} from "./timestamp.js";

const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);
const THEMES = new Set(["precision", "aurora", "command"]);
const PRODUCT_URL = "https://paramease.nemoob.cn";

const state = {
  tabId: null,
  pageUrl: "",
  originalUrl: "",
  originalRows: [],
  rows: [],
  dirty: false,
  undo: null,
  theme: "precision",
  interfaceDraft: false,
};

let nextRowId = 0;

const elements = {
  openCaptureButton: document.getElementById("open-capture-button"),
  timestampButton: document.getElementById("timestamp-button"),
  timestampPanel: document.getElementById("timestamp-panel"),
  timestampTimezone: document.getElementById("timestamp-timezone"),
  currentTime: document.getElementById("current-time"),
  timestampSeconds: document.getElementById("timestamp-seconds"),
  copyTimestampSeconds: document.getElementById("copy-timestamp-seconds"),
  timestampMilliseconds: document.getElementById("timestamp-milliseconds"),
  copyTimestampMilliseconds: document.getElementById("copy-timestamp-milliseconds"),
  timestampConverterInput: document.getElementById("timestamp-converter-input"),
  timestampConvertButton: document.getElementById("timestamp-convert-button"),
  timestampConverterError: document.getElementById("timestamp-converter-error"),
  convertedGrid: document.getElementById("converted-grid"),
  convertedTime: document.getElementById("converted-time"),
  convertedSeconds: document.getElementById("converted-seconds"),
  copyConvertedSeconds: document.getElementById("copy-converted-seconds"),
  convertedMilliseconds: document.getElementById("converted-milliseconds"),
  copyConvertedMilliseconds: document.getElementById("copy-converted-milliseconds"),
  shareButton: document.getElementById("share-button"),
  themeButton: document.getElementById("theme-button"),
  themePanel: document.getElementById("theme-panel"),
  interfaceDraftBanner: document.getElementById("interface-draft-banner"),
  exitInterfaceDraft: document.getElementById("exit-interface-draft"),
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
  undoMessage: document.getElementById("undo-message"),
  undoButton: document.getElementById("undo-button"),
  restoreButton: document.getElementById("restore-button"),
  status: document.getElementById("status"),
  copyButton: document.getElementById("copy-button"),
  applyButton: document.getElementById("apply-button"),
};

let timestampTimer = null;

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
  state.pageUrl = "";
  state.originalUrl = "";
  state.originalRows = [];
  state.rows = [];
  state.dirty = false;
  state.undo = null;
  state.interfaceDraft = false;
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
  elements.interfaceDraftBanner.hidden = true;
  elements.openCaptureButton.disabled = true;
  elements.restoreButton.disabled = true;
  elements.copyButton.disabled = true;
  elements.applyButton.disabled = true;
  setEditorDisabled(true);
  renderRows();
  renderSummary();
  renderUrlPreview();
}

function markDirty() {
  state.dirty = hasLoadedTab() && countRowChanges(state.originalRows, state.rows) > 0;
  elements.applyButton.disabled = state.interfaceDraft || !state.dirty;
  elements.restoreButton.disabled = !state.dirty;
  renderSummary();
  renderUrlPreview();
}

function renderSummary() {
  const changeCount = countRowChanges(state.originalRows, state.rows);
  elements.summary.textContent = `共 ${state.rows.length} 个参数${changeCount ? ` · ${changeCount} 项改动` : ""}`;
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

function invalidateRestoreUndo() {
  if (state.undo?.type !== "restore") return;
  state.undo = null;
  elements.undoBanner.hidden = true;
}

function createParamRow(row) {
  const item = document.createElement("div");
  item.dataset.rowId = row.id;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "row-switch";
  toggle.setAttribute("role", "switch");

  const keyInput = createInput(row.key, "参数名", (value) => {
    invalidateRestoreUndo();
    row.key = value;
    markDirty();
    refreshRowState();
    refreshTimestamp();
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
    invalidateRestoreUndo();
    row.value = value;
    updateEncoded(value);
    markDirty();
    refreshRowState();
    refreshTimestamp();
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

  const rowMeta = document.createElement("div");
  rowMeta.className = "row-meta";
  const originalValue = document.createElement("span");
  originalValue.className = "original-value";
  const stateChip = document.createElement("span");
  stateChip.className = "state-chip";
  rowMeta.append(originalValue, stateChip);

  const timestampPreview = document.createElement("div");
  timestampPreview.className = "timestamp-preview";
  const timestampText = document.createElement("span");
  const fillCurrentTime = document.createElement("button");
  fillCurrentTime.type = "button";
  fillCurrentTime.className = "fill-current-time";
  fillCurrentTime.textContent = "使用当前时间";
  timestampPreview.append(timestampText, fillCurrentTime);

  function refreshTimestamp() {
    const precision = timestampPrecision(row.key, row.value);
    const milliseconds = precision ? parseTimestampInput(row.value) : null;
    timestampPreview.hidden = milliseconds === null;
    timestampText.textContent = milliseconds === null ? "" : formatLocalDateTime(milliseconds);
  }

  fillCurrentTime.addEventListener("click", () => {
    const precision = timestampPrecision(row.key, row.value);
    if (!precision) return;
    invalidateRestoreUndo();
    const values = currentTimestamps();
    row.value = values[precision];
    valueInput.value = row.value;
    updateEncoded(row.value);
    refreshTimestamp();
    markDirty();
    refreshRowState();
    fillCurrentTime.focus();
    setStatus("已填入当前时间");
  });

  function refreshRowState() {
    const rowState = getRowState(row, state.originalRows);
    const original = state.originalRows.find(({ id }) => id === row.id);
    item.className = `param-row is-${rowState}`;
    toggle.setAttribute("aria-checked", String(row.enabled !== false));
    toggle.setAttribute("aria-label", `${row.enabled === false ? "启用" : "禁用"}参数 ${row.key || "空参数名"}`);
    stateChip.textContent = {
      modified: "已修改",
      added: "已新增",
      disabled: "已禁用",
    }[rowState] || "";
    originalValue.textContent = rowState === "modified" && original ? `原值：${original.value}` : "";
    rowMeta.hidden = rowState === "unchanged";
  }

  toggle.addEventListener("click", () => {
    invalidateRestoreUndo();
    row.enabled = row.enabled === false;
    markDirty();
    renderRows();
    const replacement = Array.from(elements.paramsList.children)
      .find(({ dataset }) => dataset.rowId === row.id);
    (replacement?.children[0] || elements.searchInput).focus();
  });

  updateEncoded(row.value);
  refreshTimestamp();
  valueWrap.append(valueInput, copyValue, encoded, rowMeta, timestampPreview);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "delete-button";
  remove.textContent = "×";
  remove.setAttribute("aria-label", `删除参数 ${row.key || "空参数名"}`);
  remove.addEventListener("click", () => deleteRow(row.id));

  refreshRowState();
  item.append(toggle, keyInput, valueWrap, remove);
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
  state.undo = { type: "delete", row, index };
  elements.undoMessage.textContent = "参数已删除";
  elements.undoBanner.hidden = false;
  markDirty();
  renderRows();
  setStatus(`已删除参数 ${row.key || "空参数名"}，可撤销`);
  elements.undoButton.focus();
}

function undoLastAction() {
  if (!state.undo) return;
  const action = state.undo;
  state.undo = null;
  elements.undoBanner.hidden = true;
  if (action.type === "delete") {
    state.rows.splice(action.index, 0, action.row);
  } else {
    state.rows = action.rows.map((row) => ({ ...row }));
  }
  markDirty();
  renderRows();
  setStatus(action.type === "delete" ? "已撤销删除" : "已撤销恢复");
  if (action.type === "delete") {
    const restoredRow = Array.from(elements.paramsList.children)
      .find(({ dataset }) => dataset.rowId === action.row.id);
    (restoredRow?.querySelector("input") || elements.searchInput).focus();
  }
}

function restoreOriginal() {
  if (!state.dirty) return;
  state.undo = { type: "restore", rows: state.rows.map((row) => ({ ...row })) };
  state.rows = state.originalRows.map((row) => ({ ...row, enabled: true }));
  elements.undoMessage.textContent = "已恢复原始链接";
  elements.undoBanner.hidden = false;
  markDirty();
  renderRows();
  setStatus("已恢复原始链接，可撤销");
  elements.undoButton.focus();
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
  invalidateRestoreUndo();
  state.rows.push({ id: `row-${nextRowId++}`, key: key.trim(), value: elements.newValue.value, enabled: true });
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
    state.rows = importedRows.map(({ key, value }, index) => ({ id: `row-${index}`, key, value, enabled: true }));
    nextRowId = Math.max(state.originalRows.length, state.rows.length);
  } else {
    state.rows.push(...importedRows.map(({ key, value }) => ({ id: `row-${nextRowId++}`, key, value, enabled: true })));
  }

  state.undo = null;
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

function loadEditorUrl(url, interfaceDraft = false) {
  state.originalUrl = url;
  state.originalRows = parseUrl(url);
  state.rows = state.originalRows.map((row) => ({ ...row, enabled: true }));
  nextRowId = state.rows.length;
  state.dirty = false;
  state.undo = null;
  state.interfaceDraft = interfaceDraft;
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  elements.undoBanner.hidden = true;
  elements.interfaceDraftBanner.hidden = !interfaceDraft;
  elements.copyButton.disabled = false;
  elements.applyButton.disabled = true;
  elements.restoreButton.disabled = true;
  setEditorDisabled(false);
  renderRows();
  renderSummary();
  renderUrlPreview();
}

async function loadCurrentTab() {
  setStatus("");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== "number" || !tab.url) throw new Error("无法读取当前标签页");
  const url = new URL(tab.url);
  if (!SUPPORTED_PROTOCOLS.has(url.protocol)) throw new Error("当前页面不支持 URL 参数编辑");
  state.tabId = tab.id;
  state.pageUrl = tab.url;
  loadEditorUrl(tab.url);

  try {
    const { interfaceDraft } = await chrome.storage.session.get("interfaceDraft");
    if (interfaceDraft?.tabId === tab.id && typeof interfaceDraft.url === "string") {
      const draftUrl = new URL(interfaceDraft.url);
      if (SUPPORTED_PROTOCOLS.has(draftUrl.protocol)) loadEditorUrl(interfaceDraft.url, true);
    }
  } catch {
    setStatus("接口草稿读取失败，已打开当前页面参数", "error");
  }

  try {
    await chrome.sidePanel.setOptions({ tabId: tab.id, path: "sidepanel.html", enabled: true });
    elements.openCaptureButton.disabled = false;
    return "";
  } catch (error) {
    elements.openCaptureButton.disabled = true;
    return `接口抓取初始化失败：${error?.message || "Chrome 未提供错误信息"}`;
  }
}

async function openCapturePanel() {
  if (typeof state.tabId !== "number") return;
  elements.openCaptureButton.disabled = true;
  try {
    await chrome.sidePanel.open({ tabId: state.tabId });
    window.close();
  } catch (error) {
    elements.openCaptureButton.disabled = false;
    setStatus(`接口抓取侧边栏打开失败：${error?.message || "Chrome 未提供错误信息"}`, "error");
  }
}

async function exitInterfaceDraft() {
  if (!state.interfaceDraft) return;
  try {
    await chrome.storage.session.remove("interfaceDraft");
  } catch {
    setStatus("接口草稿退出失败，请重试", "error");
    return;
  }
  loadEditorUrl(state.pageUrl);
  setStatus("已退出接口草稿");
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

function updateCurrentTime() {
  const now = Date.now();
  const values = currentTimestamps(now);
  elements.currentTime.textContent = formatLocalDateTime(now);
  elements.timestampSeconds.value = values.seconds;
  elements.timestampMilliseconds.value = values.milliseconds;
}

function closeTimestampPanel() {
  elements.timestampPanel.hidden = true;
  elements.timestampButton.setAttribute("aria-expanded", "false");
  if (timestampTimer !== null) clearInterval(timestampTimer);
  timestampTimer = null;
}

function toggleTimestampPanel() {
  if (!elements.timestampPanel.hidden) {
    closeTimestampPanel();
    return;
  }
  elements.themePanel.hidden = true;
  elements.themeButton.setAttribute("aria-expanded", "false");
  elements.timestampPanel.hidden = false;
  elements.timestampButton.setAttribute("aria-expanded", "true");
  elements.timestampTimezone.textContent = localTimeZone();
  updateCurrentTime();
  timestampTimer = setInterval(updateCurrentTime, 1000);
  timestampTimer.unref?.();
}

async function copyTimestampField(input) {
  try {
    await navigator.clipboard.writeText(input.value);
    setStatus("时间戳已复制");
  } catch {
    input.focus();
    input.select();
    setStatus("复制失败，请手动复制", "error");
  }
}

function convertTimestamp() {
  const milliseconds = parseTimestampInput(elements.timestampConverterInput.value);
  if (milliseconds === null) {
    elements.timestampConverterError.textContent = "请输入 10/13 位时间戳或日期时间";
    elements.convertedGrid.hidden = true;
    elements.timestampConverterInput.focus();
    return;
  }
  const values = currentTimestamps(milliseconds);
  elements.timestampConverterError.textContent = "";
  elements.convertedGrid.hidden = false;
  elements.convertedTime.value = formatLocalDateTime(milliseconds);
  elements.convertedSeconds.value = values.seconds;
  elements.convertedMilliseconds.value = values.milliseconds;
}

async function applyUrl() {
  if (state.interfaceDraft || !hasLoadedTab() || !state.dirty) return;
  try {
    await chrome.tabs.update(state.tabId, { url: currentUrl() });
    window.close();
  } catch {
    setStatus("应用失败，修改内容已保留", "error");
  }
}

function bindEvents() {
  elements.openCaptureButton.addEventListener("click", openCapturePanel);
  elements.exitInterfaceDraft.addEventListener("click", exitInterfaceDraft);
  elements.timestampButton.addEventListener("click", toggleTimestampPanel);
  elements.copyTimestampSeconds.addEventListener("click", () => copyTimestampField(elements.timestampSeconds));
  elements.copyTimestampMilliseconds.addEventListener("click", () => copyTimestampField(elements.timestampMilliseconds));
  elements.timestampConvertButton.addEventListener("click", convertTimestamp);
  elements.timestampConverterInput.addEventListener("input", () => {
    elements.timestampConverterError.textContent = "";
  });
  elements.copyConvertedSeconds.addEventListener("click", () => copyTimestampField(elements.convertedSeconds));
  elements.copyConvertedMilliseconds.addEventListener("click", () => copyTimestampField(elements.convertedMilliseconds));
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
  elements.undoButton.addEventListener("click", undoLastAction);
  elements.restoreButton.addEventListener("click", restoreOriginal);
  elements.shareButton.addEventListener("click", shareProduct);
  elements.copyButton.addEventListener("click", copyUrl);
  elements.applyButton.addEventListener("click", applyUrl);
  elements.urlInput.addEventListener("click", () => elements.urlInput.select());
  elements.themeButton.addEventListener("click", () => {
    closeTimestampPanel();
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
  const captureWarning = await loadCurrentTab();
  if (captureWarning) setStatus(captureWarning, "error");
  else if (themeWarning) setStatus(themeWarning);
}

init().catch(showLoadError);
