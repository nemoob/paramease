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
import { JSON_VIEWER_ORIGINS } from "./json-viewer-registration.js";

const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);
const THEMES = new Set(["precision", "aurora", "command"]);
const PRODUCT_URL = "https://paramease.nemoob.cn";
const EDITOR_DRAFT_PREFIX = "urlEditorDraft:";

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
  // 只记录后台确认后的有效状态，权限拒绝或保存失败时可回退到旧值。
  jsonViewerEnabled: false,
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
  jsonViewerToggle: document.getElementById("json-viewer-toggle"),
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
  addToggle: document.getElementById("add-toggle"),
  clearAllButton: document.getElementById("clear-all-button"),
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
// session 写入串行执行，避免快速输入时旧草稿覆盖新草稿。
let editorDraftWrite = Promise.resolve();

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
  elements.addToggle.disabled = disabled;
  elements.clearAllButton.disabled = disabled;
  elements.newKey.disabled = disabled;
  elements.newValue.disabled = disabled;
  elements.addButton.disabled = disabled;
}

function closeImportPanel() {
  elements.importPanel.hidden = true;
  elements.importToggle.setAttribute("aria-expanded", "false");
}

function closeAddForm() {
  // 收起新增区域时同步无障碍状态，保证视觉状态与读屏结果一致。
  elements.addForm.hidden = true;
  elements.addToggle.setAttribute("aria-expanded", "false");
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
  closeAddForm();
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
  // 参数变化后立即排队保存，弹窗关闭后仍可恢复未应用内容。
  void syncEditorDraft();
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

function invalidateSnapshotUndo() {
  // 编辑快照后的任一字段会让整表快照过期，单行删除仍可独立撤销。
  if (!["clear", "restore", "import"].includes(state.undo?.type)) return;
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
    invalidateSnapshotUndo();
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
    invalidateSnapshotUndo();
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
    invalidateSnapshotUndo();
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
    invalidateSnapshotUndo();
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
  // 搜索结果来自当前内存参数，保留重复参数及原始顺序。
  const visibleRows = filterRows(state.rows, elements.searchInput.value);
  // 区分“链接没有参数”和“搜索没有命中”，向用户给出不同恢复路径。
  const hasSearch = Boolean(elements.searchInput.value.trim());
  const hasNoParameters = state.rows.length === 0;
  const hasNoMatches = hasSearch && visibleRows.length === 0 && !hasNoParameters;
  elements.paramsList.replaceChildren(...visibleRows.map(createParamRow));
  elements.matchCount.textContent = String(visibleRows.length);
  // 只有存在可清空参数时才开放批量清空，避免生成无效撤销快照。
  elements.clearAllButton.disabled = !hasLoadedTab() || state.rows.length === 0;
  elements.emptyState.textContent = hasNoMatches
    ? "没有匹配的参数，清空搜索可恢复列表。"
    : "当前 URL 没有参数，可以在下方添加。";
  elements.emptyState.hidden = !hasLoadedTab() || (!hasNoParameters && !hasNoMatches);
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
    // 清空、恢复和导入都从不可变快照重建，避免继续引用已编辑对象。
    state.rows = action.rows.map((row) => ({ ...row }));
    // 导入可能消耗行号，撤销时同时恢复生成器以保持后续 id 唯一且连续。
    if (action.type === "import") nextRowId = action.nextRowId;
  }
  markDirty();
  renderRows();
  setStatus({
    clear: "已撤销清空",
    delete: "已撤销删除",
    import: "已撤销批量导入",
    restore: "已撤销恢复",
  }[action.type]);
  if (action.type === "delete" || action.type === "clear") {
    // 优先聚焦刚恢复的行；整表清空没有单行记录时回退到第一行。
    const restoredRow = Array.from(elements.paramsList.children)
      .find(({ dataset }) => dataset.rowId === action.row?.id)
      || elements.paramsList.children[0];
    (restoredRow?.querySelector("input") || elements.searchInput).focus();
  }
}

function clearAllRows() {
  // 没有活动页面或参数时不创建空快照。
  if (!hasLoadedTab() || state.rows.length === 0) return;
  // 清空前复制全部行，供一次性撤销恢复。
  state.undo = { type: "clear", rows: state.rows.map((row) => ({ ...row })) };
  state.rows = [];
  // 清除筛选并收起互斥输入区，确保空态直接可见。
  elements.searchInput.value = "";
  elements.undoMessage.textContent = "已清空全部参数";
  elements.undoBanner.hidden = false;
  closeImportPanel();
  closeAddForm();
  markDirty();
  renderRows();
  setStatus("已清空全部参数，可撤销");
  // 把键盘焦点交给撤销入口，降低误操作成本。
  elements.undoButton.focus();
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
  invalidateSnapshotUndo();
  state.rows.push({ id: `row-${nextRowId++}`, key: key.trim(), value: elements.newValue.value, enabled: true });
  elements.searchInput.value = "";
  elements.newKey.value = "";
  elements.newValue.value = "";
  markDirty();
  renderRows();
  elements.newKey.focus();
}

function focusParamSearch(event) {
  // 只接管常规 Ctrl/Cmd+F，组合输入、重复按键及无页面状态交给浏览器处理。
  if (event.key.toLowerCase() !== "f"
    || (!event.ctrlKey && !event.metaKey)
    || event.altKey
    || event.shiftKey
    || event.repeat
    || event.isComposing
    || !hasLoadedTab()) return;
  // 阻止浏览器页内查找，并把现有关键词全选便于直接替换。
  event.preventDefault();
  elements.searchInput.focus();
  elements.searchInput.select();
}

function focusFirstSearchResult(event) {
  // 搜索框 Enter 定位首个结果；Shift+Enter 优先进入参数名，否则进入参数值。
  if (event.key !== "Enter"
    || event.ctrlKey
    || event.metaKey
    || event.altKey
    || event.repeat
    || event.isComposing
    || !elements.searchInput.value.trim()) return;
  const firstRow = elements.paramsList.children[0];
  const targetInput = event.shiftKey
    ? firstRow?.children[1]
    : firstRow?.children[2]?.querySelector("input");
  // 零结果时保留焦点和计数，避免访问不存在的输入框。
  if (!targetInput) return;
  event.preventDefault();
  targetInput.focus();
  targetInput.select();
  elements.matchCount.textContent = `1/${elements.paramsList.children.length}`;
}

function focusNextSearchResult(event) {
  // 仅在已聚焦结果行时轮转，搜索框自己的 Enter 由首项定位逻辑处理。
  if (event.key !== "Enter"
    || event.ctrlKey
    || event.metaKey
    || event.altKey
    || event.repeat
    || event.isComposing
    || event.target === elements.searchInput
    || !elements.searchInput.value.trim()) return;
  // 当前 DOM 已按搜索过滤，其顺序就是用户可见的轮转顺序。
  const visibleRows = Array.from(elements.paramsList.children);
  const currentIndex = visibleRows.findIndex((row) => {
    const keyInput = row.children[1];
    const valueInput = row.children[2]?.querySelector("input");
    return event.target === keyInput || event.target === valueInput;
  });
  if (currentIndex < 0) return;
  // 最后一项继续 Enter 时回到第一项，Shift 只改变目标列，不改变轮转方向。
  const nextRow = visibleRows[(currentIndex + 1) % visibleRows.length];
  const targetInput = event.shiftKey
    ? nextRow.children[1]
    : nextRow.children[2]?.querySelector("input");
  if (!targetInput) return;
  event.preventDefault();
  targetInput.focus();
  targetInput.select();
  elements.matchCount.textContent = `${(currentIndex + 1) % visibleRows.length + 1}/${visibleRows.length}`;
}

function clearParamSearch(event) {
  // Escape 只清理有效搜索词，不干扰其他快捷键或输入法组合。
  if (event.key !== "Escape"
    || event.ctrlKey
    || event.metaKey
    || event.altKey
    || event.shiftKey
    || event.repeat
    || event.isComposing
    || !elements.searchInput.value) return;
  event.preventDefault();
  // 清空后重新渲染完整参数列表。
  elements.searchInput.value = "";
  renderRows();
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

  // 导入前同时保存行快照和行号生成器，保证替换与合并都可完整撤销。
  const undo = {
    type: "import",
    rows: state.rows.map((row) => ({ ...row })),
    nextRowId,
  };
  if (mode === "replace") {
    // 替换模式从零重排行 id，并至少越过原始行数避免后续新增冲突。
    state.rows = importedRows.map(({ key, value }, index) => ({ id: `row-${index}`, key, value, enabled: true }));
    nextRowId = Math.max(state.originalRows.length, state.rows.length);
  } else {
    // 合并模式追加全部输入，保留导入文本里的重复参数及顺序。
    state.rows.push(...importedRows.map(({ key, value }) => ({ id: `row-${nextRowId++}`, key, value, enabled: true })));
  }

  // 成功导入后开放一次撤销，并清空互斥输入区防止重复提交。
  state.undo = undo;
  elements.undoMessage.textContent = mode === "replace"
    ? `已替换为 ${importedRows.length} 个参数`
    : `已合并 ${importedRows.length} 个参数`;
  elements.undoBanner.hidden = false;
  elements.searchInput.value = "";
  elements.importInput.value = "";
  elements.importError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  closeAddForm();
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

async function readJsonViewerSetting() {
  try {
    // 本地持久化值是开关展示的唯一来源，缺省保持关闭以避免隐式请求权限。
    const { jsonViewerEnabled = false } = await chrome.storage.local.get("jsonViewerEnabled");
    state.jsonViewerEnabled = jsonViewerEnabled === true;
    elements.jsonViewerToggle.checked = state.jsonViewerEnabled;
    return "";
  } catch {
    // 读取失败时回退为关闭，避免界面声称已启用但后台没有对应注册。
    state.jsonViewerEnabled = false;
    elements.jsonViewerToggle.checked = false;
    return "JSON 页面美化设置读取失败，已保持关闭";
  }
}

async function updateJsonViewerSetting(event) {
  // 读取用户本次选择，但在后台确认前不覆盖已生效状态。
  const requested = event.currentTarget.checked;
  // 锁定开关，防止权限请求与后台注册期间产生并发切换。
  elements.jsonViewerToggle.disabled = true;
  try {
    if (requested) {
      // 仅在开启时由用户手势申请可选网站权限；关闭不触发权限弹窗。
      const granted = await chrome.permissions.request({ origins: JSON_VIEWER_ORIGINS });
      if (!granted) {
        // 权限被拒绝时恢复后台已确认状态，不留下视觉假开关。
        elements.jsonViewerToggle.checked = state.jsonViewerEnabled;
        setStatus("未获得网站访问权限，JSON 页面自动美化未开启", "error");
        return;
      }
    }
    // 后台负责注册脚本并持久化，弹窗只接受原子操作的最终结果。
    const response = await chrome.runtime.sendMessage({ type: "json-viewer:set-enabled", enabled: requested });
    if (!response?.ok) throw new Error(response?.error || "设置没有生效");
    // 使用后台返回值更新本地状态，避免假设请求值一定成功。
    state.jsonViewerEnabled = response.enabled === true;
    elements.jsonViewerToggle.checked = state.jsonViewerEnabled;
    setStatus(state.jsonViewerEnabled ? "JSON 页面自动美化已开启，刷新 JSON 页面后生效" : "JSON 页面自动美化已关闭");
  } catch (error) {
    // 任一权限、通信或注册错误都回退到最后一次有效状态。
    elements.jsonViewerToggle.checked = state.jsonViewerEnabled;
    setStatus(`JSON 页面美化设置失败：${error?.message || "Chrome 未提供错误信息"}`, "error");
  } finally {
    // 操作结束后恢复交互，允许用户重试。
    elements.jsonViewerToggle.disabled = false;
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector(`input[name="theme"][value="${theme}"]`).checked = true;
}

function editorDraftKey(tabId = state.tabId) {
  // 草稿按标签页隔离，避免多个页面的参数互相覆盖。
  return `${EDITOR_DRAFT_PREFIX}${tabId}`;
}

function queueEditorDraftWrite(operation) {
  // 成功与失败都接续后续写入，单次异常不能阻塞整个保存队列。
  const run = async () => {
    try {
      await operation();
      return true;
    } catch {
      // 保存失败不改变编辑内容，只提示关闭弹窗可能丢失草稿。
      setStatus("草稿自动保存失败，关闭窗口会丢失未应用修改", "error");
      return false;
    }
  };
  // 同一个 Promise 链保证输入顺序与 session 最终状态一致。
  editorDraftWrite = editorDraftWrite.then(run, run);
  return editorDraftWrite;
}

function editorInputDraft() {
  // 采集尚未提交的新增与批量导入文本，避免只保存已进入列表的数据。
  const draft = {
    newKey: elements.newKey.value,
    newValue: elements.newValue.value,
    importInput: elements.importInput.value,
  };
  // 三个字段均为空时不写无意义草稿，便于后续删除存储项。
  return Object.values(draft).some(Boolean) ? draft : null;
}

function syncEditorDraft() {
  // 没有有效标签页时不产生带 null 标识的孤立草稿。
  if (!hasLoadedTab()) return Promise.resolve();
  const inputDraft = editorInputDraft();
  if (state.interfaceDraft) {
    // 接口草稿使用共享键，侧边栏和弹窗通过 tabId、URL 校验归属。
    const interfaceDraft = {
      tabId: state.tabId,
      url: state.originalUrl,
      ...(inputDraft || {}),
      ...(state.dirty ? { rows: state.rows.map((row) => ({ ...row })) } : {}),
    };
    return queueEditorDraftWrite(() => chrome.storage.session.set({ interfaceDraft }));
  }
  // 普通页面草稿使用标签页专属键，并记录页面原 URL 防止跨导航恢复。
  const key = editorDraftKey();
  const draft = state.dirty || inputDraft
    ? {
        pageUrl: state.pageUrl,
        rows: state.rows.map((row) => ({ ...row })),
        ...(inputDraft || {}),
      }
    : null;
  // 有内容时覆盖当前草稿，无内容时移除旧项，保持 session 占用可控。
  return queueEditorDraftWrite(() => draft
    ? chrome.storage.session.set({ [key]: draft })
    : chrome.storage.session.remove(key));
}

function clearEditorDraft() {
  // 应用成功后只删除当前标签页草稿；无标签页时保持无操作成功。
  if (typeof state.tabId !== "number") return Promise.resolve();
  const key = editorDraftKey();
  return queueEditorDraftWrite(() => chrome.storage.session.remove(key));
}

function validDraftRows(rows) {
  // session 数据可能来自旧版本或损坏状态，恢复前必须验证完整结构。
  if (!Array.isArray(rows)) return false;
  const ids = new Set();
  return rows.every((row) => {
    // 行 id、字段类型、启用态和唯一性共同保证后续 URL 计算可预测。
    if (!row
      || typeof row.id !== "string"
      || !/^row-\d+$/.test(row.id)
      || typeof row.key !== "string"
      || typeof row.value !== "string"
      || typeof row.enabled !== "boolean"
      || ids.has(row.id)) return false;
    // 仅在当前行通过校验后登记 id，供后续重复检测。
    ids.add(row.id);
    return true;
  });
}

function validEditorInputDraft(draft) {
  // 允许旧草稿缺少新增字段，但已存在字段必须保持字符串类型。
  return ["newKey", "newValue", "importInput"]
    .every((field) => draft[field] === undefined || typeof draft[field] === "string");
}

function restoreEditorInputDraft(draft) {
  // 输入草稿格式不可信时整体放弃，避免把对象值写入表单。
  if (!validEditorInputDraft(draft)) return false;
  // 缺失字段按空值回退，兼容较早版本保存的数据。
  elements.newKey.value = draft.newKey ?? "";
  elements.newValue.value = draft.newValue ?? "";
  elements.importInput.value = draft.importInput ?? "";
  if (elements.importInput.value) {
    // 批量导入优先展示，两个编辑区保持互斥以避免用户误判提交目标。
    closeAddForm();
    elements.importPanel.hidden = false;
    elements.importToggle.setAttribute("aria-expanded", "true");
  } else if (elements.newKey.value || elements.newValue.value) {
    // 没有导入内容时再恢复新增参数区。
    closeImportPanel();
    elements.addForm.hidden = false;
    elements.addToggle.setAttribute("aria-expanded", "true");
  }
  return Boolean(elements.newKey.value || elements.newValue.value || elements.importInput.value);
}

function validEditorDraft(draft, pageUrl) {
  // 只恢复同一页面生成且结构完整的草稿，页面导航后旧内容自动失效。
  return draft?.pageUrl === pageUrl
    && validDraftRows(draft.rows)
    && validEditorInputDraft(draft);
}

async function restoreEditorDraft(tab) {
  // 标签页 id 决定 session 键，页面 URL 再提供一次导航隔离。
  const key = editorDraftKey(tab.id);
  try {
    const stored = await chrome.storage.session.get(key);
    // 未保存过草稿属于正常路径，无需提示错误。
    if (!Object.hasOwn(stored, key)) return false;
    const draft = stored[key];
    if (!validEditorDraft(draft, tab.url)) {
      // 主动删除不兼容或跨页面草稿，避免每次打开重复失败。
      await chrome.storage.session.remove(key);
      return false;
    }

    // 深复制恢复参数，后续编辑不会直接修改 storage 返回对象。
    state.rows = draft.rows.map((row) => ({ ...row }));
    const inputRestored = restoreEditorInputDraft(draft);
    // 从原始行与草稿行的最大编号之后继续分配，避免新增 id 冲突。
    nextRowId = [...state.originalRows, ...state.rows].reduce((next, row) => {
      const id = Number.parseInt(row.id.slice("row-".length), 10);
      return Math.max(next, id + 1);
    }, 0);
    markDirty();
    renderRows();
    return state.dirty || inputRestored;
  } catch {
    // session 不可用时保留当前页面解析结果作为安全回退。
    setStatus("未应用参数草稿读取失败，已使用当前页面", "error");
    return false;
  }
}

function restoreInterfaceDraft(draft) {
  // 接口列表和待输入表单独立校验，任一有效内容都可以恢复。
  const rowsRestored = validDraftRows(draft.rows);
  if (rowsRestored) {
    // 仅在列表结构完整时替换当前参数并重新计算行号。
    state.rows = draft.rows.map((row) => ({ ...row }));
    nextRowId = [...state.originalRows, ...state.rows].reduce((next, row) => {
      const id = Number.parseInt(row.id.slice("row-".length), 10);
      return Math.max(next, id + 1);
    }, 0);
  }
  const inputRestored = restoreEditorInputDraft(draft);
  // 两部分都无效时保持刚加载的接口 URL，不制造空编辑状态。
  if (!rowsRestored && !inputRestored) return false;
  markDirty();
  renderRows();
  return state.dirty || inputRestored;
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
  elements.newKey.value = "";
  elements.newValue.value = "";
  elements.importError.textContent = "";
  elements.addError.textContent = "";
  elements.importInput.setAttribute("aria-invalid", "false");
  closeImportPanel();
  closeAddForm();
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
  // 普通页面草稿先恢复，接口侧边栏草稿若有效会在后续以更高优先级覆盖。
  const draftRestored = await restoreEditorDraft(tab);
  elements.searchInput.focus();

  let interfaceDraftRestored = false;
  try {
    // 接口草稿来自侧边栏，必须同时匹配标签页和受支持协议。
    const { interfaceDraft } = await chrome.storage.session.get("interfaceDraft");
    if (interfaceDraft?.tabId === tab.id && typeof interfaceDraft.url === "string") {
      const draftUrl = new URL(interfaceDraft.url);
      if (SUPPORTED_PROTOCOLS.has(draftUrl.protocol)) {
        // 接口 URL 成为当前编辑基线，再叠加它自身的未应用修改。
        loadEditorUrl(interfaceDraft.url, true);
        interfaceDraftRestored = restoreInterfaceDraft(interfaceDraft);
      }
    }
  } catch {
    setStatus("接口草稿读取失败，已打开当前页面参数", "error");
  }
  // 接口草稿优先提示，普通页面草稿仅在未切换基线时提示。
  if (interfaceDraftRestored) setStatus("已恢复未应用的接口草稿修改");
  else if (draftRestored && !state.interfaceDraft) setStatus("已恢复未应用的参数修改");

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
  // 打开期间锁定按钮，避免同一用户手势重复创建并发操作。
  elements.openCaptureButton.disabled = true;
  // 有未应用内容时先排队保存；空编辑态直接视为保存成功。
  const draftSaved = state.dirty || editorInputDraft()
    ? syncEditorDraft()
    : Promise.resolve(true);
  try {
    // 侧边栏打开必须直接源于点击；与草稿保存并行可保留用户手势资格。
    const panelOpened = chrome.sidePanel.open({ tabId: state.tabId });
    const [saved] = await Promise.all([draftSaved, panelOpened]);
    if (!saved) {
      // 保存失败时保留弹窗，避免关闭后丢失当前输入。
      elements.openCaptureButton.disabled = false;
      return;
    }
    // 侧边栏已接管流程且草稿已落盘，关闭弹窗减少重复界面。
    window.close();
  } catch (error) {
    // 打开失败恢复按钮，用户可在错误提示后重试。
    elements.openCaptureButton.disabled = false;
    setStatus(`接口抓取侧边栏打开失败：${error?.message || "Chrome 未提供错误信息"}`, "error");
  }
}

async function exitInterfaceDraft() {
  if (!state.interfaceDraft) return;
  // 接口草稿含未应用内容时显式确认，防止退出造成数据丢失。
  if ((state.dirty || editorInputDraft())
    && !window.confirm("退出会丢弃未应用的接口草稿修改，继续吗？")) {
    setStatus("已保留未应用的接口草稿");
    return;
  }
  try {
    // 等待此前自动保存结束，再删除共享草稿，避免迟到写入把它重新创建。
    await editorDraftWrite;
    await chrome.storage.session.remove("interfaceDraft");
  } catch {
    setStatus("接口草稿退出失败，请重试", "error");
    return;
  }
  // 退出后恢复页面 URL，并优先找回该页面自己尚未应用的草稿。
  loadEditorUrl(state.pageUrl);
  const draftRestored = await restoreEditorDraft({ id: state.tabId, url: state.pageUrl });
  setStatus(draftRestored ? "已退出接口草稿，已恢复页面参数修改" : "已退出接口草稿");
}

async function copyUrl() {
  if (!hasLoadedTab()) return;
  if (revealPendingEditorInput()) return;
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

function revealPendingEditorInput() {
  if (elements.importInput.value) {
    // 导入文本优先展示，阻止复制或应用遗漏尚未进入参数列表的内容。
    closeAddForm();
    elements.importPanel.hidden = false;
    elements.importToggle.setAttribute("aria-expanded", "true");
    elements.importInput.focus();
    setStatus("请先完成或清空批量导入内容", "error");
    return true;
  }
  // 新增区完全为空时允许主操作继续。
  if (!elements.newKey.value && !elements.newValue.value) return false;
  // 有任一新增字段时展开对应区域并聚焦，要求用户先处理。
  closeImportPanel();
  elements.addForm.hidden = false;
  elements.addToggle.setAttribute("aria-expanded", "true");
  elements.newKey.focus();
  setStatus("请先添加或清空新增参数内容", "error");
  return true;
}

async function applyUrl() {
  if (state.interfaceDraft || !hasLoadedTab() || !state.dirty) return;
  // 表单中未提交的文本不属于 URL 结果，先阻止应用避免静默丢失。
  if (revealPendingEditorInput()) return;
  try {
    // 提交前重读活动标签页，防止弹窗打开期间导航后覆盖错误页面。
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || tab.id !== state.tabId || tab.url !== state.pageUrl) {
      setStatus("页面地址已变化，修改未应用；请复制链接或重新打开 ParamEase", "error");
      return;
    }
    // 只有页面身份仍一致时才导航到当前参数模型生成的 URL。
    await chrome.tabs.update(state.tabId, { url: currentUrl() });
    // 导航成功后删除已消费草稿，避免下次打开再次恢复旧修改。
    await clearEditorDraft();
    window.close();
  } catch {
    setStatus("应用失败，修改内容已保留", "error");
  }
}

async function applyUrlShortcut(event) {
  // 只接管 Ctrl/Cmd+Enter，输入法、重复按键及禁用状态不触发应用。
  if (event.key !== "Enter"
    || (!event.ctrlKey && !event.metaKey)
    || event.altKey
    || event.shiftKey
    || event.repeat
    || event.isComposing
    || elements.applyButton.disabled) return;
  event.preventDefault();
  // 与按钮复用同一提交校验，快捷键不会绕过防丢失和页面身份检查。
  await applyUrl();
}

function bindEvents() {
  document.addEventListener("keydown", applyUrlShortcut);
  document.addEventListener("keydown", focusParamSearch);
  document.addEventListener("keydown", focusNextSearchResult);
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
  elements.searchInput.addEventListener("keydown", clearParamSearch);
  elements.searchInput.addEventListener("keydown", focusFirstSearchResult);
  elements.importToggle.addEventListener("click", () => {
    if (elements.importPanel.hidden) closeAddForm();
    elements.importPanel.hidden = !elements.importPanel.hidden;
    elements.importToggle.setAttribute("aria-expanded", String(!elements.importPanel.hidden));
    if (!elements.importPanel.hidden) elements.importInput.focus();
  });
  elements.importInput.addEventListener("input", () => {
    elements.importError.textContent = "";
    elements.importInput.setAttribute("aria-invalid", "false");
    // 输入尚未导入列表也要单独保存，关闭弹窗后可继续。
    void syncEditorDraft();
  });
  elements.importMergeButton.addEventListener("click", () => importRows("merge"));
  elements.importReplaceButton.addEventListener("click", () => importRows("replace"));
  elements.addToggle.addEventListener("click", () => {
    // 新增区展开时收起批量导入区，减少有限高度内的无关占用。
    const expanding = elements.addForm.hidden;
    if (expanding) closeImportPanel();
    elements.addForm.hidden = !expanding;
    elements.addToggle.setAttribute("aria-expanded", String(expanding));
    if (expanding) elements.newKey.focus();
  });
  elements.clearAllButton.addEventListener("click", clearAllRows);
  elements.newKey.addEventListener("input", syncEditorDraft);
  elements.newValue.addEventListener("input", syncEditorDraft);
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
  elements.jsonViewerToggle.addEventListener("change", updateJsonViewerSetting);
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
  // 主题与 JSON 开关互不依赖，并行读取以缩短弹窗初始化等待。
  const [themeWarning, jsonViewerWarning] = await Promise.all([readTheme(), readJsonViewerSetting()]);
  const captureWarning = await loadCurrentTab();
  // 按功能可用性优先展示警告：接口入口、主题回退、JSON 设置依次降级。
  if (captureWarning) setStatus(captureWarning, "error");
  else if (themeWarning) setStatus(themeWarning);
  else if (jsonViewerWarning) setStatus(jsonViewerWarning, "error");
}

init().catch(showLoadError);
