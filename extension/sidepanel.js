import { buildSanitizedCurl, matchesRequest } from "./request-capture.js";

export const CAPTURE_ORIGINS = ["http://*/*", "https://*/*"];
export const SUPPORTED_PROTOCOLS = new Set(["http:", "https:"]);
const THEMES = new Set(["precision", "aurora", "command"]);
const CAPTURE_HEARTBEAT_MS = 20_000;
let capturePort = null;
let heartbeatTimer = null;

function syncCaptureHeartbeat() {
  const active = state.connected && state.capture.running && capturePort;
  if (!active) {
    if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    return;
  }
  if (heartbeatTimer !== null) return;
  const sendHeartbeat = () => capturePort?.postMessage({ type: "capture:heartbeat", tabId: state.tabId });
  sendHeartbeat();
  heartbeatTimer = setInterval(sendHeartbeat, CAPTURE_HEARTBEAT_MS);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = THEMES.has(theme) ? theme : "precision";
}

async function initializeTheme() {
  try {
    const { theme } = await chrome.storage.local.get("theme");
    applyTheme(theme);
  } catch {
    applyTheme("precision");
  }
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes.theme) applyTheme(changes.theme.newValue);
});

export function captureElements(root = document) {
  return Object.fromEntries([
    ["openParameterTool", "open-parameter-tool"], ["captureStatus", "capture-status"],
    ["captureFilter", "capture-filter"], ["captureFilterHelp", "capture-filter-help"],
    ["startCapture", "start-capture"], ["refreshCapture", "refresh-capture"],
    ["pauseCapture", "pause-capture"], ["clearCapture", "clear-capture"],
    ["permissionState", "permission-state"], ["requestSearch", "request-search"],
    ["statusFilter", "status-filter"],
    ["requestCount", "request-count"], ["requestList", "request-list"],
    ["emptyState", "empty-state"], ["requestDetail", "request-detail"],
    ["requestDetailContent", "request-detail-content"], ["copyRequestUrl", "copy-request-url"],
    ["copyRequestCurl", "copy-request-curl"], ["editRequestParams", "edit-request-params"],
    ["notice", "notice"],
  ].map(([name, id]) => [name, root.getElementById(id)]));
}

const elements = captureElements();
const state = {
  tabId: null,
  supported: false,
  connected: false,
  permissionDenied: false,
  capture: { tabId: null, running: false, startedAt: null, urlFilter: "", records: [] },
  urlFilterDraft: "",
  urlFilterTouched: false,
  selectedRequestId: null,
  search: "",
  statusFilter: "all",
};

function setNotice(message, kind = "info") {
  elements.notice.textContent = message;
  elements.notice.dataset.kind = kind;
}

function setPermissionState(message = "") {
  elements.permissionState.textContent = message;
  elements.permissionState.hidden = !message;
}

function selectedRecord() {
  return state.capture.records.find(({ requestId }) => requestId === state.selectedRequestId) || null;
}

function hasStatus(record, filter) {
  if (filter === "all") return true;
  if (filter === "failed") return Boolean(record.error);
  if (record.error || !Number.isFinite(record.statusCode)) return false;
  const group = Math.floor(record.statusCode / 100);
  return filter === `${group}xx`;
}

function visibleRecords() {
  return state.capture.records
    .filter((record) => matchesRequest(record, state.search) && hasStatus(record, state.statusFilter))
    .slice()
    .reverse();
}

function element(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function requestStatus(record) {
  if (record.error) return `失败 ${record.error}`;
  if (record.statusCode !== null) return String(record.statusCode);
  return "进行中";
}

function requestStatusBadge(record) {
  if (record.error) return { label: "失败", kind: "error" };
  if (!Number.isFinite(record.statusCode)) return { label: "进行中", kind: "pending" };
  const group = Math.floor(record.statusCode / 100);
  if (group === 2) return { label: String(record.statusCode), kind: "success" };
  if (group === 3) return { label: String(record.statusCode), kind: "redirect" };
  return { label: String(record.statusCode), kind: "error" };
}

function renderRequestList({ focusRequestId = null, focusRole = "main" } = {}) {
  const records = visibleRecords();
  const focusTargets = new Map();
  const rows = records.map((record) => {
    const row = element("div", "request-row");
    const isSelected = record.requestId === state.selectedRequestId;
    const statusBadge = requestStatusBadge(record);
    row.dataset.requestId = record.requestId;
    row.dataset.selected = String(isSelected);
    const main = element("button", "request-row-main");
    main.type = "button";
    main.dataset.requestId = record.requestId;
    main.dataset.focusRole = "main";
    main.setAttribute("aria-pressed", String(isSelected));
    main.setAttribute("aria-label", `${record.method} ${requestStatus(record)} ${record.url}`);
    const method = element("span", "request-method-badge", record.method);
    method.dataset.method = record.method.toLocaleLowerCase();
    const status = element("span", "request-status-badge", statusBadge.label);
    status.dataset.status = statusBadge.kind;
    const path = element("span", "request-row-path", record.path || record.url);
    path.title = record.path || record.url;
    main.append(
      method,
      status,
      path,
      element("span", "request-row-meta", `${record.domain || ""}${record.duration === null ? "" : ` · ${record.duration} ms`}`),
    );
    main.addEventListener("click", () => {
      state.selectedRequestId = record.requestId;
      render({ focusRequestId: record.requestId });
    });
    const copy = element("button", "request-row-copy", "复制 URL");
    copy.type = "button";
    copy.dataset.requestId = record.requestId;
    copy.dataset.focusRole = "copy";
    copy.setAttribute("aria-label", `复制 ${record.path || record.url} 的 URL`);
    copy.addEventListener("click", () => copyText(
      record.url,
      record.urlRedacted ? "URL 已复制，敏感参数已隐藏。" : "URL 已复制，请确认敏感数据后再分享。",
    ));
    row.append(main, copy);
    focusTargets.set(`${record.requestId}:main`, main);
    focusTargets.set(`${record.requestId}:copy`, copy);
    return row;
  });
  elements.requestList.replaceChildren(...rows);
  elements.requestCount.textContent = String(records.length);
  elements.emptyState.hidden = records.length > 0;
  if (records.length === 0) {
    elements.emptyState.textContent = !state.urlFilterDraft.trim()
      ? "先填写 URL 关键词，再开始抓取。"
      : state.capture.records.length === 0
      ? "点击“开始抓取”后操作页面。"
      : "没有匹配的接口。";
  }
  if (focusRequestId) {
    focusTargets.get(`${focusRequestId}:${focusRole}`)?.focus();
  }
}

function detailLine(label, value, tagName = "p") {
  const line = element(tagName, "detail-line");
  line.append(element("strong", "detail-label", `${label} `), element("span", "detail-value", String(value)));
  return line;
}

function renderRequestDetail() {
  const record = selectedRecord();
  elements.requestDetail.hidden = !record;
  elements.copyRequestUrl.disabled = !record;
  elements.copyRequestCurl.disabled = !record;
  elements.editRequestParams.disabled = !record;
  if (!record) {
    elements.requestDetailContent.replaceChildren();
    return;
  }

  const query = element("section", "detail-query");
  query.append(element("h3", "detail-heading", "Query"));
  if ((record.query || []).length === 0) {
    query.append(element("p", "detail-empty", "无 Query 参数"));
  } else {
    for (const [name, value] of record.query) query.append(detailLine(name, value));
  }

  const headers = element("section", "detail-headers");
  headers.append(element("h3", "detail-heading", "请求头（已过滤敏感字段）"));
  if ((record.requestHeaders || []).length === 0) {
    headers.append(element("p", "detail-empty", "浏览器未提供请求头"));
  } else {
    for (const { name, value } of record.requestHeaders) headers.append(detailLine(name, value));
  }

  const body = element("section", "detail-body");
  body.append(element("h3", "detail-heading", "请求体"));
  body.append(element("pre", "detail-body-preview", record.requestBody?.text || "浏览器未提供请求体"));
  if (record.requestBody?.truncated) body.append(element("p", "detail-warning", "请求体过大，仅显示前 64 KiB。"));
  if (record.requestBody?.unsafeRaw) body.append(element("p", "detail-warning", "原始文本可能包含敏感数据，复制 cURL 时不会包含该请求体。"));

  elements.requestDetailContent.replaceChildren(
    detailLine("URL", record.url),
    detailLine("方法 / 状态", `${record.method} / ${requestStatus(record)}`),
    detailLine("开始时间", new Date(record.startedAt).toLocaleString()),
    detailLine("耗时", record.duration === null ? "尚未完成" : `${record.duration} ms`),
    query,
    headers,
    body,
  );
}

function renderControls() {
  const running = state.capture.running === true;
  const usable = state.supported && state.connected;
  if (!state.urlFilterTouched || running) {
    state.urlFilterDraft = state.capture.urlFilter || "";
    elements.captureFilter.value = state.urlFilterDraft;
  }
  const hasFilter = Boolean(state.urlFilterDraft.trim());
  const omitted = state.capture.omittedRecords || 0;
  const hasHistory = state.capture.records.length > 0 || omitted > 0;
  elements.captureFilter.disabled = running;
  elements.captureFilter.setAttribute("aria-invalid", String(!hasFilter));
  elements.startCapture.disabled = !usable || running || !hasFilter;
  elements.refreshCapture.disabled = !usable || !hasFilter;
  elements.pauseCapture.disabled = !usable || !running;
  elements.clearCapture.disabled = !usable || !hasHistory;
  let label = "未开始";
  if (!state.supported) label = "不支持此页面";
  else if (!state.connected) label = "连接已断开";
  else if (state.permissionDenied) label = "未授权";
  else if (running) label = "抓取中";
  else if (hasHistory) label = "已暂停";
  elements.captureStatus.textContent = `${label}${omitted ? ` · 已省略 ${omitted} 条` : ""}`;
}

function render(options) {
  const records = visibleRecords();
  if (!records.some(({ requestId }) => requestId === state.selectedRequestId)) {
    state.selectedRequestId = records[0]?.requestId || null;
  }
  renderControls();
  renderRequestList(options);
  renderRequestDetail();
}

async function ensureCapturePermission() {
  const permission = { origins: CAPTURE_ORIGINS };
  if (await chrome.permissions.contains(permission)) return true;
  return chrome.permissions.request(permission);
}

async function sendCaptureMessage(type, payload = {}) {
  const response = await chrome.runtime.sendMessage({ type, tabId: state.tabId, ...payload });
  if (!response?.ok) throw new Error(response?.error || "抓取服务没有响应");
  if (response.state) {
    state.capture = response.state;
    render();
    syncCaptureHeartbeat();
  }
  return response;
}

async function runAction(action) {
  try {
    await action();
  } catch (error) {
    elements.captureStatus.textContent = "操作失败";
    setNotice(`操作失败：${error.message || "请重试"}`, "error");
  }
}

async function requestPermissionFromClick() {
  const granted = await ensureCapturePermission();
  if (granted) {
    state.permissionDenied = false;
    setPermissionState();
    return true;
  }
  state.permissionDenied = true;
  elements.captureStatus.textContent = "未授权";
  setPermissionState("需要访问页面请求才能准确抓取接口。请再次点击开始并授权。");
  return false;
}

async function copyText(value, successMessage) {
  try {
    await navigator.clipboard.writeText(value);
    setNotice(successMessage);
    return true;
  } catch {
    setNotice("复制失败，请手动复制详情中的内容。", "error");
    return false;
  }
}

function requireSelectedHttpRequest() {
  const record = selectedRecord();
  if (!record || !SUPPORTED_PROTOCOLS.has(new URL(record.url).protocol)) {
    throw new Error("只支持 HTTP/HTTPS 接口");
  }
  return record;
}

elements.startCapture.addEventListener("click", () => runAction(async () => {
  const urlFilter = state.urlFilterDraft.trim();
  if (!state.supported || !urlFilter || !await requestPermissionFromClick()) return;
  await sendCaptureMessage("capture:start", { urlFilter });
  setNotice("已开始抓取当前标签页的 Fetch/XHR 请求。");
}));

elements.refreshCapture.addEventListener("click", () => runAction(async () => {
  const urlFilter = state.urlFilterDraft.trim();
  if (!state.supported || !urlFilter || !await requestPermissionFromClick()) return;
  await sendCaptureMessage("capture:clear");
  await sendCaptureMessage("capture:start", { urlFilter });
  await chrome.tabs.reload(state.tabId);
  setNotice("页面已刷新，正在抓取初始化请求。");
}));

elements.pauseCapture.addEventListener("click", () => runAction(async () => {
  await sendCaptureMessage("capture:pause");
  setNotice("抓取已暂停，现有记录已保留。");
}));

elements.clearCapture.addEventListener("click", () => runAction(async () => {
  if ((state.capture.records.length === 0 && !(state.capture.omittedRecords || 0))
    || !window.confirm("清空当前标签页的全部接口记录？")) return;
  await sendCaptureMessage("capture:clear");
  setNotice("接口记录已清空。");
}));

elements.captureFilter.addEventListener("input", () => {
  state.urlFilterDraft = elements.captureFilter.value;
  state.urlFilterTouched = true;
  render();
});

elements.requestSearch.addEventListener("input", () => {
  state.search = elements.requestSearch.value;
  render();
});

elements.statusFilter.addEventListener("change", () => {
  state.statusFilter = elements.statusFilter.value;
  render();
});

elements.copyRequestUrl.addEventListener("click", () => runAction(async () => {
  const record = requireSelectedHttpRequest();
  await copyText(record.url, record.urlRedacted ? "URL 已复制，敏感参数已隐藏。" : "URL 已复制，请确认敏感数据后再分享。");
}));

elements.copyRequestCurl.addEventListener("click", () => runAction(async () => {
  const result = buildSanitizedCurl(requireSelectedHttpRequest());
  const notes = [];
  if (result.redacted) notes.push("敏感字段已隐藏");
  if (result.omittedHeaders) notes.push("非必要请求头已省略");
  if (result.omittedRawBody) notes.push("原始请求体已省略");
  await copyText(result.command, `cURL (bash/zsh) 已复制${notes.length ? `，${notes.join("，")}` : ""}。`);
}));

elements.editRequestParams.addEventListener("click", () => runAction(async () => {
  const record = requireSelectedHttpRequest();
  await chrome.storage.session.set({ interfaceDraft: { tabId: state.tabId, url: record.url } });
  try {
    await chrome.action.openPopup();
  } catch {
    const copied = await copyText(record.url, "参数工具未能打开，URL 已复制，请手动打开 ParamEase。");
    if (!copied) setNotice("参数工具未能打开，请从详情中手动复制 URL。", "error");
  }
}));

elements.openParameterTool.addEventListener("click", () => runAction(async () => {
  try {
    await chrome.action.openPopup();
  } catch {
    setNotice("参数工具未能打开，请点击浏览器工具栏中的 ParamEase。", "error");
  }
}));

async function initializeSidePanel() {
  await initializeTheme();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  state.tabId = tab?.id ?? null;
  state.capture = { tabId: state.tabId, running: false, startedAt: null, urlFilter: "", records: [] };
  try {
    state.supported = Boolean(tab?.url && SUPPORTED_PROTOCOLS.has(new URL(tab.url).protocol));
  } catch {
    state.supported = false;
  }
  if (!state.supported) {
    state.connected = false;
    setPermissionState("仅支持 HTTP/HTTPS 页面；浏览器设置页和扩展页面无法抓取。");
    render();
    return;
  }

  const port = chrome.runtime.connect({ name: "capture-panel" });
  capturePort = port;
  state.connected = true;
  port.onMessage.addListener((message) => {
    if (message?.type !== "capture:state" || message.state?.tabId !== state.tabId) return;
    state.capture = message.state;
    render({
      focusRequestId: document.activeElement?.dataset?.requestId || null,
      focusRole: document.activeElement?.dataset?.focusRole || "main",
    });
    syncCaptureHeartbeat();
  });
  port.onDisconnect.addListener(() => {
    state.connected = false;
    state.capture = { ...state.capture, running: false };
    capturePort = null;
    syncCaptureHeartbeat();
    render();
    setNotice("抓取连接已断开；请重新打开接口抓取面板后继续。", "error");
  });
  port.postMessage({ type: "capture:subscribe", tabId: state.tabId });
  render();
}

void initializeSidePanel().catch((error) => {
  state.connected = false;
  setNotice(`初始化失败：${error.message || "请重新打开面板"}`, "error");
  renderControls();
  elements.captureStatus.textContent = "初始化失败";
});
