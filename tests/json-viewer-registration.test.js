import test from "node:test";
import assert from "node:assert/strict";

import {
  JSON_VIEWER_ORIGINS,
  JSON_VIEWER_SCRIPT_ID,
  handleJsonViewerPermissionRemoved,
  reconcileJsonViewerRegistration,
  setJsonViewerEnabled,
} from "../extension/json-viewer-registration.js";

function createDeferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

function createChrome({
  enabled = false,
  granted = true,
  registered = [],
  failures = {},
  registrationGetGates = [],
} = {}) {
  const local = { jsonViewerEnabled: enabled };
  const scripts = structuredClone(registered);
  const calls = {
    contains: [], register: [], unregister: [], update: [], writes: [], removals: [],
  };
  const errorQueues = {
    register: [...(failures.register || [])],
    unregister: [...(failures.unregister || [])],
    update: [...(failures.update || [])],
    storageSetBefore: [...(failures.storageSetBefore || [])],
    storageSet: [...(failures.storageSet || [])],
  };
  return {
    calls,
    local,
    scripts,
    permissions: {
      async contains(permission) {
        calls.contains.push(structuredClone(permission));
        return granted;
      },
    },
    scripting: {
      async getRegisteredContentScripts({ ids }) {
        const result = scripts.filter(({ id }) => ids.includes(id));
        const gate = registrationGetGates.shift();
        if (gate) {
          gate.started.resolve();
          await gate.release.promise;
        }
        return result;
      },
      async registerContentScripts(configs) {
        calls.register.push(structuredClone(configs));
        scripts.push(...structuredClone(configs));
        const error = errorQueues.register.shift();
        if (error) throw error;
      },
      async updateContentScripts(configs) {
        calls.update.push(structuredClone(configs));
        for (const config of configs) {
          const index = scripts.findIndex(({ id }) => id === config.id);
          if (index !== -1) scripts[index] = structuredClone(config);
        }
        const error = errorQueues.update.shift();
        if (error) throw error;
      },
      async unregisterContentScripts({ ids }) {
        calls.unregister.push([...ids]);
        for (let index = scripts.length - 1; index >= 0; index -= 1) {
          if (ids.includes(scripts[index].id)) scripts.splice(index, 1);
        }
        const error = errorQueues.unregister.shift();
        if (error) throw error;
      },
    },
    storage: {
      local: {
        async get(key) {
          return Object.hasOwn(local, key) ? { [key]: local[key] } : {};
        },
        async set(values) {
          calls.writes.push(structuredClone(values));
          const beforeError = errorQueues.storageSetBefore.shift();
          if (beforeError) throw beforeError;
          Object.assign(local, structuredClone(values));
          const error = errorQueues.storageSet.shift();
          if (error) throw error;
        },
        async remove(key) {
          calls.removals.push(key);
          delete local[key];
        },
      },
    },
  };
}

test("enabling registers one persistent top-frame isolated JSON viewer", async () => {
  const chrome = createChrome();

  const result = await setJsonViewerEnabled(chrome, true);

  assert.deepEqual(result, { ok: true, enabled: true });
  assert.deepEqual(chrome.calls.contains, [{ origins: JSON_VIEWER_ORIGINS }]);
  assert.equal(chrome.calls.register.length, 1);
  assert.deepEqual(chrome.calls.register[0], [{
    id: JSON_VIEWER_SCRIPT_ID,
    matches: JSON_VIEWER_ORIGINS,
    js: ["json-viewer-core.js", "json-viewer.js"],
    runAt: "document_idle",
    allFrames: false,
    persistAcrossSessions: true,
    world: "ISOLATED",
  }]);
  assert.equal(chrome.local.jsonViewerEnabled, true);
});

test("enabling without website access does not register or persist success", async () => {
  const chrome = createChrome({ granted: false });

  const result = await setJsonViewerEnabled(chrome, true);

  assert.deepEqual(result, { ok: false, enabled: false, error: "网站访问权限未授权" });
  assert.deepEqual(chrome.calls.register, []);
  assert.deepEqual(chrome.calls.writes, []);
});

test("re-enabling updates its own registration instead of duplicating it", async () => {
  const chrome = createChrome({ registered: [{ id: JSON_VIEWER_SCRIPT_ID, matches: ["https://old.example/*"] }] });

  await setJsonViewerEnabled(chrome, true);

  assert.equal(chrome.calls.register.length, 0);
  assert.equal(chrome.calls.update.length, 1);
  assert.equal(chrome.scripts.filter(({ id }) => id === JSON_VIEWER_SCRIPT_ID).length, 1);
});

test("disabling unregisters only ParamEase and keeps shared host permission", async () => {
  const chrome = createChrome({
    enabled: true,
    registered: [{ id: JSON_VIEWER_SCRIPT_ID }, { id: "another-feature" }],
  });

  const result = await setJsonViewerEnabled(chrome, false);

  assert.deepEqual(result, { ok: true, enabled: false });
  assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
  assert.deepEqual(chrome.scripts.map(({ id }) => id), ["another-feature"]);
  assert.deepEqual(chrome.calls.contains, []);
  assert.equal(chrome.local.jsonViewerEnabled, false);
});

test("startup reconciles stored state with permissions and registration", async () => {
  const enabled = createChrome({ enabled: true, granted: true });
  await reconcileJsonViewerRegistration(enabled);
  assert.equal(enabled.calls.register.length, 1);
  assert.equal(enabled.local.jsonViewerEnabled, true);

  const revoked = createChrome({
    enabled: true,
    granted: false,
    registered: [{ id: JSON_VIEWER_SCRIPT_ID }],
  });
  await reconcileJsonViewerRegistration(revoked);
  assert.deepEqual(revoked.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
  assert.equal(revoked.local.jsonViewerEnabled, false);
});

test("serializes a delayed startup reconcile before a newer user setting", async () => {
  const gate = { started: createDeferred(), release: createDeferred() };
  const chrome = createChrome({
    enabled: true,
    granted: true,
    registrationGetGates: [gate],
  });

  const startup = reconcileJsonViewerRegistration(chrome);
  await gate.started.promise;
  const disable = setJsonViewerEnabled(chrome, false);
  await Promise.resolve();

  assert.equal(chrome.calls.unregister.length, 0);
  assert.equal(chrome.local.jsonViewerEnabled, true);

  gate.release.resolve();
  await Promise.all([startup, disable]);

  assert.deepEqual(chrome.scripts, []);
  assert.equal(chrome.local.jsonViewerEnabled, false);
  assert.equal(chrome.calls.register.length, 1);
  assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
});

test("restores the previous registration when an update fails after mutating", async () => {
  const previous = {
    id: JSON_VIEWER_SCRIPT_ID,
    matches: ["https://old.example/*"],
    js: ["old-viewer.js"],
  };
  const chrome = createChrome({
    registered: [previous],
    failures: { update: [new Error("update failed")] },
  });

  await assert.rejects(setJsonViewerEnabled(chrome, true), /update failed/);

  assert.deepEqual(chrome.scripts, [previous]);
  assert.equal(chrome.local.jsonViewerEnabled, false);
  assert.equal(chrome.calls.update.length, 2);
  assert.deepEqual(chrome.calls.writes, []);
});

test("restores registration and stored setting when persistence fails", async () => {
  const chrome = createChrome({
    failures: { storageSet: [new Error("storage failed")] },
  });

  await assert.rejects(setJsonViewerEnabled(chrome, true), /storage failed/);

  assert.deepEqual(chrome.scripts, []);
  assert.equal(chrome.local.jsonViewerEnabled, false);
  assert.equal(chrome.calls.register.length, 1);
  assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
  assert.deepEqual(chrome.calls.writes, [
    { jsonViewerEnabled: true },
    { jsonViewerEnabled: false },
  ]);
});

test("runtime JSON viewer origin removal persists disabled and unregisters only ParamEase", async () => {
  const chrome = createChrome({
    enabled: true,
    registered: [{ id: JSON_VIEWER_SCRIPT_ID }, { id: "shared-capture-helper" }],
  });

  const handled = await handleJsonViewerPermissionRemoved(chrome, {
    origins: [JSON_VIEWER_ORIGINS[1]],
    permissions: ["webRequest"],
  });

  assert.equal(handled, true);
  assert.equal(chrome.local.jsonViewerEnabled, false);
  assert.deepEqual(chrome.calls.writes, [{ jsonViewerEnabled: false }]);
  assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
  assert.deepEqual(chrome.scripts.map(({ id }) => id), ["shared-capture-helper"]);
  assert.deepEqual(chrome.calls.contains, []);
});

test("unrelated permission removal leaves JSON viewer and shared features unchanged", async () => {
  const registration = { id: JSON_VIEWER_SCRIPT_ID, matches: JSON_VIEWER_ORIGINS };
  const chrome = createChrome({
    enabled: true,
    registered: [registration, { id: "shared-capture-helper" }],
  });

  const handled = await handleJsonViewerPermissionRemoved(chrome, {
    origins: ["https://example.com/*"],
    permissions: ["webRequest"],
  });

  assert.equal(handled, false);
  assert.equal(chrome.local.jsonViewerEnabled, true);
  assert.deepEqual(chrome.scripts, [registration, { id: "shared-capture-helper" }]);
  assert.deepEqual(chrome.calls.writes, []);
  assert.deepEqual(chrome.calls.unregister, []);
});

test("runtime revocation keeps each safe cleanup result when the other operation fails", async (t) => {
  await t.test("keeps the setting disabled when unregistering reports a failure", async () => {
    const chrome = createChrome({
      enabled: true,
      registered: [{ id: JSON_VIEWER_SCRIPT_ID }],
      failures: { unregister: [new Error("unregister failed")] },
    });

    await assert.rejects(
      handleJsonViewerPermissionRemoved(chrome, { origins: JSON_VIEWER_ORIGINS }),
      /unregister failed/,
    );

    assert.equal(chrome.local.jsonViewerEnabled, false);
    assert.deepEqual(chrome.calls.writes, [{ jsonViewerEnabled: false }]);
    assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
    assert.deepEqual(chrome.calls.register, []);
  });

  await t.test("still unregisters the viewer when persistence reports a failure", async () => {
    const chrome = createChrome({
      enabled: true,
      registered: [{ id: JSON_VIEWER_SCRIPT_ID }],
      failures: { storageSetBefore: [new Error("storage failed")] },
    });

    await assert.rejects(
      handleJsonViewerPermissionRemoved(chrome, { origins: JSON_VIEWER_ORIGINS }),
      /storage failed/,
    );

    assert.equal(chrome.local.jsonViewerEnabled, true);
    assert.deepEqual(chrome.calls.writes, [{ jsonViewerEnabled: false }]);
    assert.deepEqual(chrome.calls.unregister, [[JSON_VIEWER_SCRIPT_ID]]);
    assert.deepEqual(chrome.scripts, []);
  });
});
