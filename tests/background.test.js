import test from "node:test";
import assert from "node:assert/strict";

let loadSequence = 0;

function createEvent() {
  const listeners = [];
  return {
    addListener(listener) { listeners.push(listener); },
    removeListener(listener) {
      const index = listeners.indexOf(listener);
      if (index !== -1) listeners.splice(index, 1);
    },
    async emit(...args) { return Promise.all(listeners.map((listener) => listener(...args))); },
    listeners,
  };
}

function createWebRequestEvent() {
  const registrations = [];
  return {
    addListener(listener, filter, extraInfoSpec) {
      registrations.push({ listener, filter, extraInfoSpec });
    },
    removeListener(listener) {
      const index = registrations.findIndex((registration) => registration.listener === listener);
      if (index !== -1) registrations.splice(index, 1);
    },
    async emit(details) {
      const matching = registrations.filter(({ filter }) => (
        (filter.tabId === undefined || filter.tabId === details.tabId)
        && (!filter.types || filter.types.includes(details.type || "xmlhttprequest"))
      ));
      return Promise.all(matching.map(({ listener }) => listener(details)));
    },
    get listeners() { return registrations.map(({ listener }) => listener); },
    registrations,
  };
}

function createDeferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

async function loadBackground(initialSession = {}, {
  hostPermissionGranted = true,
  jsonViewerEnabled = false,
  jsonViewerLocalGetGate = null,
} = {}) {
  const previousChrome = globalThis.chrome;
  const events = {
    message: createEvent(),
    connect: createEvent(),
    before: createWebRequestEvent(),
    headers: createWebRequestEvent(),
    completed: createWebRequestEvent(),
    error: createWebRequestEvent(),
    permissionRemoved: createEvent(),
    tabRemoved: createEvent(),
  };
  const session = structuredClone(initialSession);
  const sessionWrites = [];
  const sessionRemovals = [];
  const tabReloads = [];
  const sessionGetGates = [];
  const sessionSetGates = [];
  const sessionSetErrors = [];
  const local = { jsonViewerEnabled };
  const localGetGates = jsonViewerLocalGetGate ? [jsonViewerLocalGetGate] : [];
  const registeredScripts = [];
  const scriptingCalls = { register: [], unregister: [], update: [] };

  globalThis.chrome = {
    runtime: {
      onMessage: events.message,
      onConnect: events.connect,
    },
    permissions: {
      onRemoved: events.permissionRemoved,
      async contains() { return hostPermissionGranted; },
    },
    scripting: {
      async getRegisteredContentScripts({ ids }) {
        return registeredScripts.filter(({ id }) => ids.includes(id));
      },
      async registerContentScripts(configs) {
        scriptingCalls.register.push(structuredClone(configs));
        registeredScripts.push(...structuredClone(configs));
      },
      async updateContentScripts(configs) {
        scriptingCalls.update.push(structuredClone(configs));
        for (const config of configs) {
          const index = registeredScripts.findIndex(({ id }) => id === config.id);
          if (index !== -1) registeredScripts[index] = structuredClone(config);
        }
      },
      async unregisterContentScripts({ ids }) {
        scriptingCalls.unregister.push([...ids]);
        for (let index = registeredScripts.length - 1; index >= 0; index -= 1) {
          if (ids.includes(registeredScripts[index].id)) registeredScripts.splice(index, 1);
        }
      },
    },
    webRequest: {
      onBeforeRequest: events.before,
      onBeforeSendHeaders: events.headers,
      onCompleted: events.completed,
      onErrorOccurred: events.error,
    },
    tabs: {
      onRemoved: events.tabRemoved,
      async reload(tabId) { tabReloads.push(tabId); },
    },
    storage: {
      local: {
        async get(key) {
          const result = Object.hasOwn(local, key) ? { [key]: local[key] } : {};
          const gate = localGetGates.shift();
          if (gate) {
            gate.started.resolve();
            await gate.release.promise;
          }
          return result;
        },
        async set(values) { Object.assign(local, structuredClone(values)); },
        async remove(key) { delete local[key]; },
      },
      session: {
        async get(key) {
          const result = typeof key === "string"
            ? (Object.hasOwn(session, key) ? { [key]: structuredClone(session[key]) } : {})
            : structuredClone(session);
          const gate = sessionGetGates.shift();
          if (gate) {
            gate.started.resolve();
            await gate.release.promise;
          }
          return result;
        },
        async set(values) {
          sessionWrites.push(structuredClone(values));
          const setError = sessionSetErrors.shift();
          if (setError) throw setError;
          const gate = sessionSetGates.shift();
          if (gate) {
            gate.started.resolve();
            await gate.release.promise;
          }
          Object.assign(session, structuredClone(values));
        },
        async remove(key) {
          sessionRemovals.push(key);
          delete session[key];
        },
      },
    },
  };

  const restore = () => {
    if (previousChrome === undefined) {
      delete globalThis.chrome;
    } else {
      globalThis.chrome = previousChrome;
    }
  };

  try {
    await import(`../extension/background.js?test=${loadSequence++}`);
    await new Promise((resolve) => setImmediate(resolve));
  } catch (error) {
    restore();
    assert.fail(`background service must load: ${error.message}`);
  }

  return {
    events,
    local,
    registeredScripts,
    session,
    sessionWrites,
    scriptingCalls,
    sessionRemovals,
    tabReloads,
    restore,
    blockNextSessionGet() {
      const gate = { started: createDeferred(), release: createDeferred() };
      sessionGetGates.push(gate);
      return {
        started: gate.started.promise,
        release: () => gate.release.resolve(),
      };
    },
    blockNextSessionSet() {
      const gate = { started: createDeferred(), release: createDeferred() };
      sessionSetGates.push(gate);
      return {
        started: gate.started.promise,
        release: () => gate.release.resolve(),
      };
    },
    failNextSessionSet(error = new Error("QUOTA_BYTES quota exceeded")) {
      sessionSetErrors.push(error);
    },
    async sendMessage(message) {
      const responses = await events.message.emit(message, {});
      return responses.find((response) => response !== undefined);
    },
    async emitRequest(details) {
      await events.before.emit({
        requestId: "request-1",
        tabId: 7,
        type: "xmlhttprequest",
        method: "GET",
        url: "https://api.example.com/items",
        timeStamp: 1,
        ...details,
      });
    },
    connectPanel(tabId) {
      const port = {
        name: "capture-panel",
        onMessage: createEvent(),
        onDisconnect: createEvent(),
        messages: [],
        postMessage(message) { this.messages.push(structuredClone(message)); },
      };
      for (const listener of events.connect.listeners) {
        listener(port);
      }
      for (const listener of port.onMessage.listeners) {
        listener({ type: "capture:subscribe", tabId });
      }
      return port;
    },
  };
}

function startCapture(env, urlFilter = "api.example.com") {
  return env.sendMessage({ type: "capture:start", tabId: 7, urlFilter });
}

test("background registers and unregisters the JSON viewer without touching capture", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);

  const enabled = await env.sendMessage({ type: "json-viewer:set-enabled", enabled: true });
  assert.deepEqual(enabled, { ok: true, enabled: true });
  assert.equal(env.registeredScripts[0].id, "paramease-json-viewer");
  assert.equal(env.local.jsonViewerEnabled, true);

  const disabled = await env.sendMessage({ type: "json-viewer:set-enabled", enabled: false });
  assert.deepEqual(disabled, { ok: true, enabled: false });
  assert.deepEqual(env.registeredScripts, []);
  assert.equal(env.local.jsonViewerEnabled, false);
  assert.equal(env.events.before.registrations.length, 0);
});

test("a setting message waits for delayed startup JSON viewer reconciliation", async (t) => {
  const gate = { started: createDeferred(), release: createDeferred() };
  const env = await loadBackground({}, {
    jsonViewerEnabled: true,
    jsonViewerLocalGetGate: gate,
  });
  t.after(env.restore);
  await gate.started.promise;

  let messageSettled = false;
  const disable = env.sendMessage({ type: "json-viewer:set-enabled", enabled: false })
    .then((response) => {
      messageSettled = true;
      return response;
    });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(messageSettled, false);
  assert.deepEqual(env.registeredScripts, []);
  assert.equal(env.local.jsonViewerEnabled, true);

  gate.release.resolve();
  assert.deepEqual(await disable, { ok: true, enabled: false });
  assert.deepEqual(env.registeredScripts, []);
  assert.equal(env.local.jsonViewerEnabled, false);
  assert.equal(env.scriptingCalls.register.length, 1);
  assert.deepEqual(env.scriptingCalls.unregister, [["paramease-json-viewer"]]);
});

test("runtime site-access revocation disables only JSON viewer and keeps capture running", async (t) => {
  const env = await loadBackground({}, { jsonViewerEnabled: true });
  t.after(env.restore);
  await startCapture(env);

  const responses = await env.events.permissionRemoved.emit({
    origins: ["https://*/*"],
    permissions: ["webRequest"],
  });

  assert.deepEqual(responses, [true]);
  assert.equal(env.local.jsonViewerEnabled, false);
  assert.deepEqual(env.registeredScripts, []);
  assert.deepEqual(env.scriptingCalls.unregister, [["paramease-json-viewer"]]);
  assert.equal(env.events.before.registrations.length, 1);
  assert.equal(env.session["capture:7"].running, true);
});

test("unrelated runtime permission removal does not change JSON viewer or capture", async (t) => {
  const env = await loadBackground({}, { jsonViewerEnabled: true });
  t.after(env.restore);
  await startCapture(env);

  const responses = await env.events.permissionRemoved.emit({
    origins: ["https://example.com/*"],
    permissions: ["webRequest"],
  });

  assert.deepEqual(responses, [false]);
  assert.equal(env.local.jsonViewerEnabled, true);
  assert.equal(env.registeredScripts[0].id, "paramease-json-viewer");
  assert.deepEqual(env.scriptingCalls.unregister, []);
  assert.equal(env.events.before.registrations.length, 1);
  assert.equal(env.session["capture:7"].running, true);
});

test("rejects an empty capture URL filter", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);

  const response = await startCapture(env, "   ");

  assert.equal(response.ok, false);
  assert.equal(Object.hasOwn(env.session, "capture:7"), false);
});

test("stores the normalized URL filter", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);

  const response = await startCapture(env, "  API/Orders  ");

  assert.equal(response.state.urlFilter, "API/Orders");
  assert.equal(env.session["capture:7"].urlFilter, "API/Orders");
});

test("captures only matching URLs and does not create records from later events", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env, "API/Orders");

  await env.emitRequest({ requestId: "matching", url: "https://example.com/api/orders/42" });
  await env.emitRequest({ requestId: "ignored", url: "https://example.com/api/customers/42" });
  await env.events.completed.emit({
    requestId: "orphan",
    tabId: 7,
    url: "https://example.com/api/orders/99",
    timeStamp: 10,
    statusCode: 200,
  });

  const state = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.deepEqual(state.records.map(({ requestId }) => requestId), ["matching"]);
});

test("keeps history for the same normalized filter and clears it when the filter changes", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env, "API/Orders");
  await env.emitRequest({ requestId: "old", url: "https://example.com/api/orders/1" });

  const sameFilter = await startCapture(env, "  API/Orders  ");
  assert.deepEqual(sameFilter.state.records.map(({ requestId }) => requestId), ["old"]);

  const differentFilter = await startCapture(env, "API/Customers");
  assert.equal(differentFilter.state.urlFilter, "API/Customers");
  assert.deepEqual(differentFilter.state.records, []);
  assert.equal(differentFilter.state.omittedRecords, 0);
});

test("stops and clears a v0.4.0 state without a URL filter", async (t) => {
  const env = await loadBackground({
    "capture:7": {
      tabId: 7,
      running: true,
      startedAt: 100,
      omittedRecords: 2,
      records: [{ requestId: "legacy" }],
    },
  });
  t.after(env.restore);

  const state = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;

  assert.deepEqual(state, {
    tabId: 7,
    running: false,
    startedAt: null,
    urlFilter: "",
    omittedRecords: 0,
    records: [],
  });
});

test("normalizes other stored tab states during persistence", async (t) => {
  const env = await loadBackground({
    "capture:8": {
      tabId: 8,
      running: true,
      startedAt: 100,
      omittedRecords: 1,
      records: [{ requestId: "legacy" }],
    },
    "capture:9": {
      tabId: 9,
      running: true,
      startedAt: 200,
      urlFilter: "  API/Other  ",
      omittedRecords: 0,
      records: [],
    },
  });
  t.after(env.restore);

  await startCapture(env);

  assert.deepEqual(env.session["capture:8"], {
    tabId: 8,
    running: false,
    startedAt: null,
    urlFilter: "",
    omittedRecords: 0,
    records: [],
  });
  assert.equal(env.session["capture:9"].urlFilter, "API/Other");
  assert.equal(env.session["capture:9"].running, true);
});

test("captures only explicitly started tab ids", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  await env.events.before.emit({ requestId: "kept", tabId: 7, type: "xmlhttprequest", method: "GET", url: "https://api.example.com/kept", timeStamp: 1 });
  await env.events.before.emit({ requestId: "ignored", tabId: 8, type: "xmlhttprequest", method: "GET", url: "https://api.example.com/ignored", timeStamp: 2 });
  const response = await env.sendMessage({ type: "capture:get-state", tabId: 7 });
  assert.deepEqual(response.state.records.map(({ requestId }) => requestId), ["kept"]);
});

test("registers webRequest listeners only for a successfully started tab", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);

  assert.equal(env.events.before.registrations.length, 0);
  await startCapture(env, "   ");
  assert.equal(env.events.before.registrations.length, 0);

  await startCapture(env);

  for (const event of [env.events.before, env.events.headers, env.events.completed, env.events.error]) {
    assert.equal(event.registrations.length, 1);
    assert.deepEqual(event.registrations[0].filter, {
      tabId: 7,
      urls: ["<all_urls>"],
      types: ["xmlhttprequest"],
    });
  }
  assert.deepEqual(env.events.before.registrations[0].extraInfoSpec, ["requestBody"]);
  assert.deepEqual(env.events.headers.registrations[0].extraInfoSpec, ["requestHeaders", "extraHeaders"]);
});

test("pause and tab removal detach listeners while clear keeps a running capture attached", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);

  await env.sendMessage({ type: "capture:clear", tabId: 7 });
  assert.equal(env.events.before.registrations.length, 1);

  await env.sendMessage({ type: "capture:pause", tabId: 7 });
  assert.equal(env.events.before.registrations.length, 0);

  await startCapture(env);
  await env.events.tabRemoved.emit(7);
  assert.equal(env.events.before.registrations.length, 0);
});

test("panel disconnect pauses capture and detaches its tab listeners", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const port = env.connectPanel(7);

  await port.onDisconnect.emit();

  assert.equal(env.events.before.registrations.length, 0);
});

test("merges request body, headers, and completion into one record", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  await env.events.before.emit({
    requestId: "post",
    tabId: 7,
    type: "xmlhttprequest",
    method: "POST",
    url: "https://api.example.com/items",
    timeStamp: 10,
    requestBody: { formData: { query: ["visible"], token: ["secret"] } },
  });
  await env.events.headers.emit({
    requestId: "post",
    tabId: 7,
    url: "https://api.example.com/items",
    requestHeaders: [{ name: "Accept", value: "application/json" }],
  });
  await env.events.completed.emit({
    requestId: "post",
    tabId: 7,
    url: "https://api.example.com/items",
    timeStamp: 25,
    statusCode: 201,
    fromCache: false,
  });

  const { records } = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.equal(records.length, 1);
  assert.equal(records[0].requestBody.kind, "form");
  assert.match(records[0].requestBody.text, /"query": \[/);
  assert.match(records[0].requestBody.text, /\[已隐藏\]/);
  assert.deepEqual(records[0].requestHeaders, [{ name: "Accept", value: "application/json", redacted: false }]);
  assert.equal(records[0].statusCode, 201);
  assert.equal(records[0].duration, 15);
});

test("keeps only the latest 200 records", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  for (let index = 0; index < 201; index += 1) {
    await env.emitRequest({ requestId: `r${index}`, timeStamp: index });
  }
  const { records } = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.equal(records.length, 200);
  assert.equal(records[0].requestId, "r1");
  assert.equal(records.at(-1).requestId, "r200");
  assert.equal((await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state.omittedRecords, 1);
});

test("recovers from a session quota rejection without diverging UI state", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const port = env.connectPanel(7);
  env.failNextSessionSet();

  await env.emitRequest({ requestId: "after-quota", requestBody: { raw: [{ bytes: new TextEncoder().encode("visible").buffer }] } });

  const state = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.deepEqual(state, env.session["capture:7"]);
  assert.deepEqual(port.messages.at(-1).state, state);
  assert.equal(state.records.at(-1).requestId, "after-quota");
});

test("queued tab updates cannot restore records removed by the session budget", async (t) => {
  const largeBody = "x".repeat(64 * 1024);
  const makeRecord = (requestId, startedAt) => ({
    requestId,
    tabId: requestId.startsWith("a") ? 7 : 8,
    method: "POST",
    url: `https://api.example.com/${requestId}`,
    domain: "api.example.com",
    path: `/${requestId}`,
    query: [],
    requestHeaders: [],
    requestBody: { kind: "raw", text: largeBody, truncated: false, unsafeRaw: true },
    startedAt,
  });
  const initialSession = {
    "capture:7": {
      tabId: 7, running: true, startedAt: 1, urlFilter: "api.example.com", omittedRecords: 0,
      records: Array.from({ length: 40 }, (_, index) => makeRecord(`a${index}`, 100 + index)),
    },
    "capture:8": {
      tabId: 8, running: true, startedAt: 1, urlFilter: "api.example.com", omittedRecords: 0,
      records: Array.from({ length: 40 }, (_, index) => makeRecord(`b${index}`, index)),
    },
  };
  const env = await loadBackground(initialSession);
  t.after(env.restore);
  await env.sendMessage({ type: "capture:get-state", tabId: 7 });
  await env.sendMessage({ type: "capture:get-state", tabId: 8 });
  const gate = env.blockNextSessionSet();

  const firstUpdate = env.emitRequest({ requestId: "a-new", tabId: 7, timeStamp: 1_000 });
  await gate.started;
  const queuedUpdate = env.emitRequest({ requestId: "b-new", tabId: 8, timeStamp: 1_001 });
  gate.release();
  await Promise.all([firstUpdate, queuedUpdate]);

  const tab8 = env.session["capture:8"];
  const captureStates = Object.fromEntries(Object.entries(env.session)
    .filter(([key]) => key.startsWith("capture:")));
  const bytes = new TextEncoder().encode(JSON.stringify(captureStates)).byteLength;
  assert.ok(bytes <= 4 * 1024 * 1024);
  assert.ok(tab8.omittedRecords > 0);
  assert.equal(tab8.records.some(({ requestId }) => requestId === "b0"), false);
  assert.equal(tab8.records.some(({ requestId }) => requestId === "b-new"), true);
});

test("a delayed cross-tab load cannot overwrite a budget-trimmed state", async (t) => {
  const largeBody = "x".repeat(64 * 1024);
  const makeState = (tabId, prefix, startedAt) => ({
    tabId, running: true, startedAt: 1, urlFilter: "api.example.com", omittedRecords: 0,
    records: Array.from({ length: 40 }, (_, index) => ({
      requestId: `${prefix}${index}`,
      tabId,
      method: "POST",
      url: `https://api.example.com/${prefix}${index}`,
      requestHeaders: [],
      requestBody: { kind: "raw", text: largeBody, truncated: false, unsafeRaw: true },
      startedAt: startedAt + index,
    })),
  });
  const env = await loadBackground({
    "capture:7": makeState(7, "a", 100),
    "capture:8": makeState(8, "b", 0),
  });
  t.after(env.restore);
  await env.sendMessage({ type: "capture:get-state", tabId: 7 });
  const gate = env.blockNextSessionGet();

  const staleLoad = env.sendMessage({ type: "capture:get-state", tabId: 8 });
  await gate.started;
  await env.emitRequest({ requestId: "a-new", tabId: 7, timeStamp: 1_000 });
  gate.release();

  const loaded = (await staleLoad).state;
  assert.deepEqual(loaded, env.session["capture:8"]);
  assert.ok(loaded.omittedRecords > 0);
  assert.equal(loaded.records.some(({ requestId }) => requestId === "b0"), false);
});

test("pause retains, clear removes, and tab close deletes state", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  await env.emitRequest({ requestId: "r1", tabId: 7 });
  assert.equal((await env.sendMessage({ type: "capture:pause", tabId: 7 })).state.records.length, 1);
  assert.equal((await env.sendMessage({ type: "capture:clear", tabId: 7 })).state.records.length, 0);
  await env.events.tabRemoved.emit(7);
  assert.equal(env.sessionRemovals.includes("capture:7"), true);
});

test("panel receives updates and disconnect pauses its subscribed tab", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const port = env.connectPanel(7);
  await env.emitRequest({ requestId: "r1", tabId: 7 });
  assert.deepEqual(port.messages.at(-1).state.records.map(({ requestId }) => requestId), ["r1"]);
  await port.onDisconnect.emit();
  assert.equal((await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state.running, false);
});

test("disconnect followed by tab removal leaves no saved state", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const port = env.connectPanel(7);
  await port.onDisconnect.emit();
  await env.events.tabRemoved.emit(7);
  assert.equal(Object.hasOwn(env.session, "capture:7"), false);
});

test("tab removal followed by disconnect does not recreate state", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const port = env.connectPanel(7);
  await env.events.tabRemoved.emit(7);
  await port.onDisconnect.emit();
  assert.equal(Object.hasOwn(env.session, "capture:7"), false);
});

test("tab removal wins when disconnect loaded state before its delayed save", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  await env.emitRequest({ requestId: "old" });
  const port = env.connectPanel(7);
  const gate = env.blockNextSessionSet();

  const disconnect = port.onDisconnect.emit();
  await gate.started;
  const removal = env.events.tabRemoved.emit(7);
  gate.release();
  await Promise.all([disconnect, removal]);

  assert.equal(Object.hasOwn(env.session, "capture:7"), false);
  const restarted = await startCapture(env);
  assert.equal(restarted.state.running, true);
  assert.deepEqual(restarted.state.records, []);
});

test("tab removal wins when a request event has a delayed save", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const gate = env.blockNextSessionSet();

  const request = env.emitRequest({ requestId: "late" });
  await gate.started;
  const removal = env.events.tabRemoved.emit(7);
  await Promise.resolve();
  gate.release();
  await Promise.all([request, removal]);

  assert.equal(Object.hasOwn(env.session, "capture:7"), false);
});

for (const operation of ["pause", "clear"]) {
  test(`tab removal wins when capture:${operation} has a delayed save`, async (t) => {
    const env = await loadBackground();
    t.after(env.restore);
    await startCapture(env);
    await env.emitRequest({ requestId: "old" });
    const gate = env.blockNextSessionSet();

    const mutation = env.sendMessage({ type: `capture:${operation}`, tabId: 7 });
    await gate.started;
    const removal = env.events.tabRemoved.emit(7);
    await Promise.resolve();
    gate.release();
    await Promise.all([mutation, removal]);

    assert.equal(Object.hasOwn(env.session, "capture:7"), false);
  });
}

test("an old panel port cannot pause a fresh capture for a reused tab id", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  await startCapture(env);
  const oldPort = env.connectPanel(7);
  await env.events.tabRemoved.emit(7);
  await startCapture(env);
  await env.emitRequest({ requestId: "fresh" });

  await oldPort.onDisconnect.emit();

  const state = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.equal(state.running, true);
  assert.deepEqual(state.records.map(({ requestId }) => requestId), ["fresh"]);
});

test("a delayed get-state load cannot overwrite a fresh reused-tab capture", async (t) => {
  const oldState = { tabId: 7, running: true, startedAt: 1, urlFilter: "api.example.com", records: [{ requestId: "old" }] };
  const env = await loadBackground({ "capture:7": oldState });
  t.after(env.restore);
  const gate = env.blockNextSessionGet();

  const staleRead = env.sendMessage({ type: "capture:get-state", tabId: 7 });
  await gate.started;
  await env.events.tabRemoved.emit(7);
  const fresh = await startCapture(env);
  gate.release();

  assert.deepEqual((await staleRead).state, fresh.state);
  const finalState = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.equal(finalState.running, true);
  assert.deepEqual(finalState.records, []);
});

test("a delayed old panel subscription cannot attach to a reused tab", async (t) => {
  const oldState = { tabId: 7, running: true, startedAt: 1, urlFilter: "api.example.com", records: [{ requestId: "old" }] };
  const env = await loadBackground({ "capture:7": oldState });
  t.after(env.restore);
  const gate = env.blockNextSessionGet();

  const oldPort = env.connectPanel(7);
  await gate.started;
  await env.events.tabRemoved.emit(7);
  await startCapture(env);
  gate.release();
  await new Promise((resolve) => setImmediate(resolve));
  await env.emitRequest({ requestId: "fresh" });
  await oldPort.onDisconnect.emit();

  assert.deepEqual(oldPort.messages, []);
  const finalState = (await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state;
  assert.equal(finalState.running, true);
  assert.deepEqual(finalState.records.map(({ requestId }) => requestId), ["fresh"]);
});

test("restores a tab state from session storage after worker restart", async (t) => {
  const savedState = {
    tabId: 7,
    running: true,
    startedAt: 100,
    urlFilter: "api.example.com",
    omittedRecords: 0,
    records: [{ requestId: "saved" }],
  };
  const env = await loadBackground({ "capture:7": savedState });
  t.after(env.restore);
  assert.deepEqual((await env.sendMessage({ type: "capture:get-state", tabId: 7 })).state, savedState);
  await env.emitRequest({ requestId: "new" });
  const response = await env.sendMessage({ type: "capture:get-state", tabId: 7 });
  assert.deepEqual(response.state.records.map(({ requestId }) => requestId), ["saved", "new"]);
});

test("startup restores listeners only for valid running stored tab states", async (t) => {
  const env = await loadBackground({
    "capture:7": {
      tabId: 7, running: true, startedAt: 100, urlFilter: "api.example.com",
      omittedRecords: 0, records: [],
    },
    "capture:8": {
      tabId: 8, running: false, startedAt: 100, urlFilter: "api.example.com",
      omittedRecords: 0, records: [],
    },
    "capture:9": {
      tabId: 9, running: true, startedAt: 100, urlFilter: "   ",
      omittedRecords: 0, records: [],
    },
  });
  t.after(env.restore);

  assert.deepEqual(env.events.before.registrations.map(({ filter }) => filter.tabId), [7]);
  await env.events.before.emit({
    requestId: "restored", tabId: 7, type: "xmlhttprequest", method: "GET",
    url: "https://api.example.com/restored", timeStamp: 1,
  });
  await env.events.before.emit({
    requestId: "other", tabId: 8, type: "xmlhttprequest", method: "GET",
    url: "https://api.example.com/other", timeStamp: 1,
  });
  assert.deepEqual(env.session["capture:7"].records.map(({ requestId }) => requestId), ["restored"]);
  assert.deepEqual(env.session["capture:8"].records, []);
});

test("ignores unknown messages", async (t) => {
  const env = await loadBackground();
  t.after(env.restore);
  assert.equal(await env.sendMessage({ type: "capture:unknown", tabId: 7 }), undefined);
});
