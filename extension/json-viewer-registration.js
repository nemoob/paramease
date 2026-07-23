export const JSON_VIEWER_SCRIPT_ID = "paramease-json-viewer";
export const JSON_VIEWER_STORAGE_KEY = "jsonViewerEnabled";
export const JSON_VIEWER_ORIGINS = ["http://*/*", "https://*/*"];

const transitions = new WeakMap();

const registration = () => ({
  // 固定 id 让注册、更新、注销和恢复都指向同一条动态脚本记录。
  id: JSON_VIEWER_SCRIPT_ID,
  // 可选 host 权限获批后覆盖 HTTP(S)，脚本自身仍会严格判断响应与页面结构。
  matches: JSON_VIEWER_ORIGINS,
  // 核心解析器必须先注入，页面脚本只消费其冻结接口。
  js: ["json-viewer-core.js", "json-viewer.js"],
  runAt: "document_idle",
  allFrames: false,
  persistAcrossSessions: true,
  world: "ISOLATED",
});

function enqueueTransition(chromeApi, transition) {
  // 每个 Chrome API 实例单独维护串行队列，避免快速切换导致注册状态乱序。
  const previous = transitions.get(chromeApi) ?? Promise.resolve();
  // 上一个操作失败也继续执行新意图，错误仍由各自调用方收到。
  const next = previous.catch(() => undefined).then(transition);
  transitions.set(chromeApi, next);
  return next.finally(() => {
    // 仅由队尾任务清理映射，避免旧任务误删仍在运行的新队列。
    if (transitions.get(chromeApi) === next) transitions.delete(chromeApi);
  });
}

function removesJsonViewerOrigin(removedPermissions) {
  // 仅响应 JSON Viewer 自己依赖的可选站点权限，忽略其他共享权限的变化。
  const removedOrigins = Array.isArray(removedPermissions?.origins)
    ? removedPermissions.origins
    : [];
  // 任一必需来源被撤销后，完整页面 JSON 自动美化都应立即视为关闭。
  return removedOrigins.some((origin) => JSON_VIEWER_ORIGINS.includes(origin));
}

async function getRegistration(chromeApi) {
  // 只查询 ParamEase 自己的脚本 id，不读取或修改其他扩展注册。
  return chromeApi.scripting.getRegisteredContentScripts({ ids: [JSON_VIEWER_SCRIPT_ID] });
}

async function applyRegistration(chromeApi, enabled, existing) {
  if (!enabled) {
    // 关闭时仅在确有注册记录后注销，避免无意义 API 调用。
    if (existing.length > 0) {
      await chromeApi.scripting.unregisterContentScripts({ ids: [JSON_VIEWER_SCRIPT_ID] });
    }
    return;
  }
  if (existing.length > 0) {
    // 已注册时原位更新配置，使版本升级后的文件或匹配范围立即生效。
    await chromeApi.scripting.updateContentScripts([registration()]);
  } else {
    // 首次开启创建持久注册，浏览器重启后无需后台重复注入。
    await chromeApi.scripting.registerContentScripts([registration()]);
  }
}

async function restoreRegistration(chromeApi, previous) {
  // 失败回滚前重新读取现状，因为注册操作可能已部分成功。
  const current = await getRegistration(chromeApi);
  if (previous.length === 0) {
    // 先前没有注册时恢复为空状态。
    if (current.length > 0) {
      await chromeApi.scripting.unregisterContentScripts({ ids: [JSON_VIEWER_SCRIPT_ID] });
    }
    return;
  }
  if (current.length > 0) {
    // 先前有记录时优先更新当前项，保持原配置内容。
    await chromeApi.scripting.updateContentScripts(previous);
  } else {
    // 当前项已被删除时重新注册原记录。
    await chromeApi.scripting.registerContentScripts(previous);
  }
}

async function restoreStoredSetting(chromeApi, previous) {
  // 保存前已有键时精确恢复其旧值，兼容非布尔历史数据。
  if (Object.hasOwn(previous, JSON_VIEWER_STORAGE_KEY)) {
    await chromeApi.storage.local.set({
      [JSON_VIEWER_STORAGE_KEY]: previous[JSON_VIEWER_STORAGE_KEY],
    });
  } else {
    // 保存前没有键时删除新增项，回到真正的缺省状态。
    await chromeApi.storage.local.remove(JSON_VIEWER_STORAGE_KEY);
  }
}

async function applyAndPersist(chromeApi, enabled, previousStorage, shouldPersist) {
  // 先快照脚本注册状态，后续任一步失败都以此作为回滚基线。
  const previousRegistration = await getRegistration(chromeApi);
  let registrationAttempted = false;
  let storageAttempted = false;
  try {
    // 先修改运行注册，成功后再保存用户设置，避免持久值领先于实际能力。
    registrationAttempted = true;
    await applyRegistration(chromeApi, enabled, previousRegistration);
    if (shouldPersist) {
      // 调和流程在设置未变化时可跳过写入，减少不必要存储变更。
      storageAttempted = true;
      await chromeApi.storage.local.set({ [JSON_VIEWER_STORAGE_KEY]: enabled });
    }
  } catch (error) {
    if (registrationAttempted) {
      // 注册阶段可能部分完成，尽力恢复原配置；回滚错误不覆盖首个根因。
      await restoreRegistration(chromeApi, previousRegistration).catch(() => undefined);
    }
    if (storageAttempted) {
      // 存储写入可能先落盘再报错，同样尽力恢复旧值。
      await restoreStoredSetting(chromeApi, previousStorage).catch(() => undefined);
    }
    // 将原始失败返回调用方，由弹窗展示可操作错误。
    throw error;
  }
}

async function setEnabled(chromeApi, enabled) {
  if (enabled) {
    // 后台再次核验可选权限，不能只信任来自弹窗的请求。
    const granted = await chromeApi.permissions.contains({ origins: JSON_VIEWER_ORIGINS });
    if (!granted) {
      // 缺少权限时保持关闭，且不修改注册或持久设置。
      return { ok: false, enabled: false, error: "网站访问权限未授权" };
    }
  }

  // 保存旧设置供原子回滚，注册与持久化全部成功后才返回开启结果。
  const stored = await chromeApi.storage.local.get(JSON_VIEWER_STORAGE_KEY);
  await applyAndPersist(chromeApi, enabled, stored, true);
  return { ok: true, enabled };
}

async function reconcile(chromeApi) {
  // 浏览器启动或权限变化时，以已保存意图作为调和起点。
  const stored = await chromeApi.storage.local.get(JSON_VIEWER_STORAGE_KEY);
  const requested = stored[JSON_VIEWER_STORAGE_KEY] === true;
  // 只有用户意图为开启时才查询权限，关闭路径无需额外 API 调用。
  const granted = requested
    ? await chromeApi.permissions.contains({ origins: JSON_VIEWER_ORIGINS })
    : false;
  const enabled = requested && granted;
  // 权限被撤销时同步注销脚本并把持久设置纠正为关闭。
  await applyAndPersist(chromeApi, enabled, stored, requested !== enabled);
  return enabled;
}

async function disableAfterPermissionRemoval(chromeApi) {
  // 权限已经由 Chrome 撤销，先独立持久化关闭状态，避免后续启动再次注册脚本。
  const persistDisabled = chromeApi.storage.local.set({ [JSON_VIEWER_STORAGE_KEY]: false });
  // 注销只检查并处理 ParamEase 自己的动态脚本，不触碰接口抓取或其他扩展能力。
  const unregisterViewer = (async () => {
    // 读取当前注册状态，避免对不存在的动态脚本发起无效注销。
    const existing = await getRegistration(chromeApi);
    // 根据当前状态注销 ParamEase JSON Viewer，保留其他动态脚本。
    await applyRegistration(chromeApi, false, existing);
  })();
  // 两项清理互不回滚，确保其中一项失败时另一项仍能把功能置于安全关闭状态。
  const results = await Promise.allSettled([persistDisabled, unregisterViewer]);
  // 将首个失败继续交给调用方记录，同时保留已经完成的安全清理结果。
  const failure = results.find(({ status }) => status === "rejected");
  // 清理不完整时显式失败，便于后台或测试识别异常并在下次启动继续校正。
  if (failure) throw failure.reason;
  // 返回已处理标记，便于事件层区分相关与无关权限变化。
  return true;
}

export function setJsonViewerEnabled(chromeApi, enabled) {
  // 用户切换通过同一实例队列串行化，最后一次操作决定最终状态。
  return enqueueTransition(chromeApi, () => setEnabled(chromeApi, enabled));
}

export function reconcileJsonViewerRegistration(chromeApi) {
  // 自动调和与用户切换共用队列，避免启动事件覆盖正在进行的选择。
  return enqueueTransition(chromeApi, () => reconcile(chromeApi));
}

export function handleJsonViewerPermissionRemoved(chromeApi, removedPermissions) {
  // 无关权限移除不进入状态队列，也不修改 JSON Viewer 或接口抓取状态。
  if (!removesJsonViewerOrigin(removedPermissions)) return Promise.resolve(false);
  // 与启动校正和用户切换共用队列，防止较早的开启操作覆盖运行时撤销结果。
  return enqueueTransition(chromeApi, () => disableAfterPermissionRemoval(chromeApi));
}
