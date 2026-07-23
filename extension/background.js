import {
  MAX_CAPTURE_SESSION_BYTES,
  createRequestRecord,
  fitCaptureStatesForSession,
  matchesUrlFilter,
  mergeRequestEvent,
  normalizeUrlFilter,
  trimRequestRecords,
} from "./request-capture.js";
import {
  handleJsonViewerPermissionRemoved,
  reconcileJsonViewerRegistration,
  setJsonViewerEnabled,
} from "./json-viewer-registration.js";

const states = new Map();
const ports = new Map();
const stateLoads = new Map();
const tabTransitions = new Map();
const removedTabs = new Set();
const tabGenerations = new Map();
const requestListeners = new Map();
let storageTransition = Promise.resolve();
const storageKey = (tabId) => `capture:${tabId}`;
const emptyState = (tabId) => ({
  tabId,
  running: false,
  startedAt: null,
  urlFilter: "",
  omittedRecords: 0,
  records: [],
});
const requestFilter = (tabId) => ({ tabId, urls: ["<all_urls>"], types: ["xmlhttprequest"] });

function normalizeState(state, tabId) {
  const urlFilter = normalizeUrlFilter(state?.urlFilter);
  if (!urlFilter) return emptyState(tabId);
  return {
    ...state,
    tabId,
    urlFilter,
    omittedRecords: Number(state.omittedRecords) || 0,
    records: [...(state.records || [])],
  };
}

function tabGeneration(tabId) {
  return tabGenerations.get(tabId) ?? 0;
}

function enqueueTabTransition(tabId, transition) {
  const previous = tabTransitions.get(tabId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(transition);
  tabTransitions.set(tabId, next);
  return next.finally(() => {
    if (tabTransitions.get(tabId) === next) {
      tabTransitions.delete(tabId);
    }
  });
}

function enqueueStorageTransition(transition) {
  const next = storageTransition.catch(() => undefined).then(transition);
  storageTransition = next;
  return next.finally(() => {
    if (storageTransition === next) storageTransition = Promise.resolve();
  });
}

async function loadState(tabId) {
  if (states.has(tabId)) {
    return states.get(tabId);
  }
  const generation = tabGeneration(tabId);
  const pending = stateLoads.get(tabId);
  if (pending?.generation === generation) {
    return pending.promise;
  }

  const key = storageKey(tabId);
  const promise = (async () => {
    const stored = await chrome.storage.session.get(key);
    if (removedTabs.has(tabId) || tabGeneration(tabId) !== generation) {
      return states.get(tabId) ?? emptyState(tabId);
    }
    if (states.has(tabId)) {
      return states.get(tabId);
    }
    const state = normalizeState(stored[key], tabId);
    states.set(tabId, state);
    return state;
  })();
  const load = { generation, promise };
  stateLoads.set(tabId, load);
  try {
    return await promise;
  } finally {
    if (stateLoads.get(tabId) === load) {
      stateLoads.delete(tabId);
    }
  }
}

function broadcast(state) {
  for (const port of ports.get(state.tabId) ?? []) {
    port.postMessage({ type: "capture:state", state });
  }
}

async function persistState(state) {
  const stored = await chrome.storage.session.get(null);
  let captureStates = Object.fromEntries(Object.entries(stored)
    .filter(([key]) => key.startsWith("capture:"))
    .map(([key, storedState]) => [
      key,
      normalizeState(storedState, Number(key.slice("capture:".length))),
    ]));
  captureStates[storageKey(state.tabId)] = state;
  let budget = MAX_CAPTURE_SESSION_BYTES;

  while (true) {
    const fitted = fitCaptureStatesForSession(captureStates, budget);
    try {
      await chrome.storage.session.set(fitted);
      for (const [key, fittedState] of Object.entries(fitted)) {
        const tabId = Number(key.slice("capture:".length));
        if (!Number.isInteger(tabId) || removedTabs.has(tabId)) continue;
        states.set(tabId, fittedState);
        broadcast(fittedState);
      }
      return fitted[storageKey(state.tabId)] ?? emptyState(state.tabId);
    } catch (error) {
      if (!/quota|QUOTA_BYTES/i.test(error?.message || "") || budget <= 64 * 1024) throw error;
      captureStates = fitted;
      budget = Math.max(64 * 1024, Math.floor(budget / 2));
    }
  }
}

function updateState(tabId, updater, fallback = emptyState(tabId)) {
  return enqueueStorageTransition(() => {
    const current = states.get(tabId) ?? fallback;
    const next = updater(current);
    return next ? persistState(next) : current;
  });
}

function mergeEvent(details, eventName) {
  return enqueueTabTransition(details.tabId, () => updateState(details.tabId, (state) => {
    if (removedTabs.has(details.tabId) || state?.running !== true) return null;
    if (!matchesUrlFilter(details.url, state.urlFilter)) return null;
    const index = state.records.findIndex(({ requestId }) => requestId === details.requestId);
    if (index === -1 && eventName !== "body") return null;
    const existing = index === -1 ? createRequestRecord(details) : state.records[index];
    const record = mergeRequestEvent(existing, eventName, details);
    const records = [...state.records];
    if (index === -1) records.push(record);
    else records[index] = record;
    const trimmedRecords = trimRequestRecords(records);
    return {
      ...state,
      omittedRecords: (state.omittedRecords || 0) + records.length - trimmedRecords.length,
      records: trimmedRecords,
    };
  }));
}

function handleBeforeRequest(details) {
  return mergeEvent(details, "body");
}

function handleBeforeSendHeaders(details) {
  return mergeEvent(details, "headers");
}

function handleCompleted(details) {
  return mergeEvent(details, "completed");
}

function handleError(details) {
  return mergeEvent(details, "error");
}

function enableRequestListeners(tabId) {
  if (requestListeners.has(tabId)) return;
  const afterLoad = (handler) => async (details) => {
    await loadState(tabId);
    return handler(details);
  };
  const listeners = {
    before: afterLoad(handleBeforeRequest),
    headers: afterLoad(handleBeforeSendHeaders),
    completed: afterLoad(handleCompleted),
    error: afterLoad(handleError),
  };
  const filter = requestFilter(tabId);
  chrome.webRequest.onBeforeRequest.addListener(listeners.before, filter, ["requestBody"]);
  chrome.webRequest.onBeforeSendHeaders.addListener(listeners.headers, filter, ["requestHeaders", "extraHeaders"]);
  chrome.webRequest.onCompleted.addListener(listeners.completed, filter);
  chrome.webRequest.onErrorOccurred.addListener(listeners.error, filter);
  requestListeners.set(tabId, listeners);
}

function disableRequestListeners(tabId) {
  const listeners = requestListeners.get(tabId);
  if (!listeners) return;
  chrome.webRequest.onBeforeRequest.removeListener(listeners.before);
  chrome.webRequest.onBeforeSendHeaders.removeListener(listeners.headers);
  chrome.webRequest.onCompleted.removeListener(listeners.completed);
  chrome.webRequest.onErrorOccurred.removeListener(listeners.error);
  requestListeners.delete(tabId);
}

async function handleMessage(message) {
  if (message?.type === "json-viewer:set-enabled") {
    return setJsonViewerEnabled(chrome, message.enabled === true);
  }
  if (!["capture:get-state", "capture:start", "capture:pause", "capture:clear"].includes(message?.type)) {
    return undefined;
  }

  if (message.type === "capture:start") {
    const urlFilter = normalizeUrlFilter(message.urlFilter);
    if (!urlFilter) {
      return { ok: false, error: "URL filter is required" };
    }
    const state = await enqueueTabTransition(message.tabId, async () => {
      const reset = removedTabs.delete(message.tabId);
      const current = reset ? emptyState(message.tabId) : await loadState(message.tabId);
      const state = await updateState(message.tabId, (latest) => ({
        ...latest,
        running: true,
        startedAt: Date.now(),
        urlFilter,
        ...(latest.urlFilter === urlFilter ? {} : { omittedRecords: 0, records: [] }),
      }), current);
      enableRequestListeners(message.tabId);
      return state;
    });
    return { ok: true, state };
  }

  if (message.type === "capture:get-state") {
    const state = await loadState(message.tabId);
    return { ok: true, state };
  }
  const state = await enqueueTabTransition(message.tabId, async () => {
    if (removedTabs.has(message.tabId)) {
      return emptyState(message.tabId);
    }
    const current = await loadState(message.tabId);
    if (removedTabs.has(message.tabId)) {
      return emptyState(message.tabId);
    }
    const state = await updateState(message.tabId, (latest) => (message.type === "capture:pause"
      ? { ...latest, running: false }
      : { ...latest, omittedRecords: 0, records: [] }), current);
    if (message.type === "capture:pause") {
      disableRequestListeners(message.tabId);
    }
    return state;
  });
  return { ok: true, state };
}

function addPort(tabId, port) {
  const tabPorts = ports.get(tabId) ?? new Set();
  tabPorts.add(port);
  ports.set(tabId, tabPorts);
}

function removePort(tabId, port) {
  const tabPorts = ports.get(tabId);
  tabPorts?.delete(port);
  if (tabPorts?.size === 0) {
    ports.delete(tabId);
  }
}

chrome.runtime.onMessage.addListener(async (message) => {
  try {
    return await handleMessage(message);
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "capture-panel") {
    return;
  }

  let subscribedTabId = null;
  let subscribedGeneration = null;
  let disconnected = false;
  port.onMessage.addListener((message) => {
    if (message?.type !== "capture:subscribe") {
      return;
    }
    if (subscribedTabId !== null) {
      removePort(subscribedTabId, port);
    }
    subscribedTabId = message.tabId;
    subscribedGeneration = tabGeneration(subscribedTabId);
    const tabId = subscribedTabId;
    const generation = subscribedGeneration;

    const subscribe = (state) => {
      if (!disconnected
        && subscribedTabId === tabId
        && subscribedGeneration === generation
        && tabGeneration(tabId) === generation
        && !removedTabs.has(tabId)) {
        addPort(tabId, port);
        port.postMessage({ type: "capture:state", state });
      }
    };
    if (states.has(tabId)) {
      subscribe(states.get(tabId));
    } else {
      void loadState(tabId).then(subscribe);
    }
  });
  port.onDisconnect.addListener(() => {
    disconnected = true;
    if (subscribedTabId === null) {
      return;
    }
    const tabId = subscribedTabId;
    const generation = subscribedGeneration;
    removePort(tabId, port);
    return enqueueTabTransition(tabId, async () => {
      if (removedTabs.has(tabId) || tabGeneration(tabId) !== generation) {
        return;
      }
      const state = await loadState(tabId);
      if (removedTabs.has(tabId) || tabGeneration(tabId) !== generation) {
        return;
      }
      await updateState(tabId, (latest) => ({ ...latest, running: false }), state);
      disableRequestListeners(tabId);
    });
  });
});

chrome.permissions.onRemoved.addListener((removedPermissions) => {
  // 站点权限由 Chrome 在运行时撤销后，仅关闭并清理 JSON Viewer，保持接口抓取状态不变。
  return handleJsonViewerPermissionRemoved(chrome, removedPermissions).catch(() => undefined);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  removedTabs.add(tabId);
  tabGenerations.set(tabId, tabGeneration(tabId) + 1);
  disableRequestListeners(tabId);
  return enqueueTabTransition(tabId, async () => {
    states.delete(tabId);
    ports.delete(tabId);
    await enqueueStorageTransition(() => chrome.storage.session.remove(storageKey(tabId)));
  });
});

void enqueueStorageTransition(async () => {
  const stored = await chrome.storage.session.get(null);
  for (const [key, storedState] of Object.entries(stored)) {
    if (!key.startsWith("capture:")) continue;
    const tabId = Number(key.slice("capture:".length));
    if (!Number.isInteger(tabId)) continue;
    const state = normalizeState(storedState, tabId);
    if (state.running) enableRequestListeners(tabId);
  }
});

void reconcileJsonViewerRegistration(chrome).catch(() => undefined);
