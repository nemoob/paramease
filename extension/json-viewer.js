(() => {
  "use strict";

  // 核心脚本由动态注册先注入；环境或核心缺失时保持页面原样。
  const core = globalThis.ParamEaseJsonViewerCore;
  if (!core || typeof document === "undefined" || typeof location === "undefined") return;

  // 检测阶段校验顶层协议、响应类型、原始结构、大小和 JSON 语法。
  const inspected = core.inspectPage({ document, location });
  if (!inspected) return;

  // 超过可交互树阈值时仍显示安全格式化文本，但关闭高成本树操作。
  const MAX_TREE_NODES = 20_000;
  // 接管前保存原始节点引用，用户恢复时可无损放回浏览器页面。
  const originalPre = document.body.firstElementChild;
  const originalNodes = [...document.body.childNodes];
  const { ast, formatted, nodeCount, source } = inspected;

  function element(tagName, className = "", text = "") {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(text, className = "") {
    const node = element("button", className, text);
    node.type = "button";
    return node;
  }

  function token(type, text) {
    return element("span", `token token-${type}`, text);
  }

  function formatBytes(text) {
    // 按 UTF-8 实际字节数展示响应大小，避免中文字符按 JS 长度低估。
    const bytes = new TextEncoder().encode(text).byteLength;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function nodeSearchText(node) {
    // 搜索只索引标量值；集合内容由各后代行分别索引。
    if (node.type === "string") return node.value;
    if (node.type === "number" || node.type === "boolean" || node.type === "null") return node.raw;
    return "";
  }

  function appendKey(line, key) {
    // 数组元素没有键；对象键沿用解析器保留的原始转义文本。
    if (!key) return;
    line.append(token("key", key.raw), token("punctuation", ": "));
  }

  function renderNode(node, key, path, depth, trailingComma) {
    // 路径与搜索文本使用解码键，视觉 token 继续保留 JSON 原文。
    const keyText = key?.value || "";
    const comma = trailingComma ? "," : "";
    const isCollection = node.type === "object" || node.type === "array";

    if (!isCollection) {
      // 标量渲染为单行，并记录搜索索引及面包屑路径。
      const line = element("div", "json-line");
      line.dataset.search = `${keyText} ${nodeSearchText(node)}`.toLocaleLowerCase();
      line.dataset.path = path;
      appendKey(line, key);
      line.append(token(node.type, node.raw), token("punctuation", comma));
      return line;
    }

    const entries = node.type === "object" ? node.entries : node.items;
    if (entries.length === 0) {
      // 空集合保持单行，仍带路径、键和上级要求的尾逗号。
      const line = element("div", "json-line");
      line.dataset.search = keyText.toLocaleLowerCase();
      line.dataset.path = path;
      appendKey(line, key);
      line.append(token("punctuation", `${node.type === "object" ? "{}" : "[]"}${comma}`));
      return line;
    }

    // 非空集合用原生 details 提供折叠；默认只展开前两层控制首屏体积。
    const branch = element("details", "json-branch");
    branch.open = depth < 2;
    const summary = element("summary", "json-line");
    summary.dataset.search = keyText.toLocaleLowerCase();
    summary.dataset.path = path;
    appendKey(summary, key);
    summary.append(
      token("punctuation", node.type === "object" ? "{" : "["),
      element("span", "collection-meta", `${entries.length} ${node.type === "object" ? "项" : "个元素"}`),
    );

    // 子项严格沿 AST 顺序递归，重复对象键不会被合并或覆盖。
    const children = element("div", "json-children");
    entries.forEach((entry, index) => {
      const last = index === entries.length - 1;
      if (node.type === "object") {
        // 对象路径追加解码后的键，渲染时继续携带原始 key token。
        children.append(renderNode(
          entry.value,
          entry.key,
          `${path}.${entry.key.value}`,
          depth + 1,
          !last,
        ));
      } else {
        // 数组路径使用稳定索引，便于定位嵌套元素。
        children.append(renderNode(entry, null, `${path}[${index}]`, depth + 1, !last));
      }
    });

    // 闭合行继承集合路径，点击时仍可回到当前容器位置。
    const closing = element("div", "json-line json-closing");
    closing.dataset.path = path;
    closing.append(token("punctuation", `${node.type === "object" ? "}" : "]"}${comma}`));
    branch.append(summary, children, closing);
    return branch;
  }

  // 所有界面都放入 Shadow DOM，隔离接口页面或其他扩展的样式。
  const host = element("div");
  host.id = "paramease-json-viewer";
  host.dataset.parameaseJsonViewer = "active";
  host.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:block;min-width:320px;min-height:100vh;";
  const shadow = host.attachShadow({ mode: "open" });

  const style = element("style");
  style.textContent = `
    :host {
      --page: #f5f7fb;
      --surface: #ffffff;
      --surface-soft: #f1f4f9;
      --text: #172033;
      --muted: #697386;
      --line: #dfe4ec;
      --accent: #654feb;
      --accent-soft: #eeeaff;
      --code: #111c2e;
      --code-line: #223149;
      --code-text: #e8edf7;
      --key: #79d5ff;
      --string: #a8e879;
      --number: #ffc66d;
      --boolean: #d9a4ff;
      --null: #9ba9bc;
      color-scheme: light;
      font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    :host([data-theme="aurora"]), :host([data-theme="command"]) {
      --page: #0d111b;
      --surface: #161c29;
      --surface-soft: #202838;
      --text: #f2f4fa;
      --muted: #a3acbd;
      --line: #2a3446;
      --accent: #8e75ff;
      --accent-soft: #292243;
      --code: #09111f;
      --code-line: #1e2a40;
      color-scheme: dark;
    }
    * { box-sizing: border-box; }
    button, input { font: inherit; }
    button:focus-visible, input:focus-visible, summary:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    [hidden] { display: none !important; }
    .app { display: grid; grid-template-rows: auto auto minmax(0, 1fr); width: 100%; height: 100vh; background: var(--page); color: var(--text); }
    .topbar { display: flex; align-items: center; gap: 18px; padding: 14px 20px; border-bottom: 1px solid var(--line); background: var(--surface); box-shadow: 0 8px 28px rgb(31 39 68 / 7%); }
    .brand { display: flex; align-items: center; gap: 10px; flex: none; }
    .brand-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 10px; color: #fff; background: linear-gradient(145deg, #785af2, #4dc9d7); font-weight: 800; box-shadow: 0 7px 18px rgb(101 79 235 / 25%); }
    .brand-copy { display: grid; gap: 1px; }
    .brand-copy strong { font-size: 15px; }
    .brand-copy span { color: var(--muted); font-size: 11px; }
    .meta { display: flex; align-items: center; gap: 8px; min-width: 0; color: var(--muted); font-size: 12px; }
    .status-chip { flex: none; padding: 5px 9px; border-radius: 999px; color: #18794e; background: #e7f8ef; font-weight: 700; }
    .actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; margin-left: auto; }
    .search { display: grid; grid-template-columns: minmax(120px, 220px) auto; align-items: center; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-soft); }
    .search input { min-width: 0; padding: 9px 10px; border: 0; outline: 0; color: var(--text); background: transparent; }
    .search output { padding-right: 10px; color: var(--muted); font-size: 11px; }
    .tool-button, .mode-button, .menu > summary { min-height: 38px; padding: 0 11px; border: 1px solid var(--line); border-radius: 9px; color: var(--text); background: var(--surface); cursor: pointer; white-space: nowrap; }
    .tool-button:hover, .mode-button:hover, .menu > summary:hover { border-color: var(--accent); }
    .tool-button:disabled { cursor: not-allowed; opacity: .45; }
    .modes { display: flex; padding: 3px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-soft); }
    .mode-button { min-height: 30px; padding: 0 10px; border: 0; background: transparent; }
    .mode-button.is-active { color: #fff; background: var(--accent); }
    .menu { position: relative; }
    .menu > summary { display: grid; place-items: center; width: 38px; padding: 0; list-style: none; font-size: 20px; }
    .menu > summary::-webkit-details-marker { display: none; }
    .menu-panel { position: absolute; top: 46px; right: 0; z-index: 4; display: grid; width: 224px; padding: 8px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); box-shadow: 0 20px 50px rgb(20 28 48 / 18%); }
    .menu-panel button { padding: 10px 12px; border: 0; border-radius: 8px; color: var(--text); background: transparent; text-align: left; cursor: pointer; }
    .menu-panel button:hover { background: var(--surface-soft); }
    .menu-panel small { padding: 8px 12px 4px; border-top: 1px solid var(--line); color: var(--muted); line-height: 1.5; }
    .breadcrumb { min-height: 38px; padding: 11px 24px; border-bottom: 1px solid var(--line); color: var(--accent); background: var(--surface); font: 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .code-shell { position: relative; min-height: 0; margin: 16px; border: 1px solid #26344a; border-radius: 14px; overflow: hidden; background: var(--code); box-shadow: 0 18px 48px rgb(16 28 48 / 18%); }
    .tree, .raw, .large-json { width: 100%; height: 100%; margin: 0; padding: 18px 22px 68px; overflow: auto; color: var(--code-text); background: var(--code); font: 13px/1.65 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; tab-size: 2; }
    .large-json { white-space: pre; }
    .tree { counter-reset: line; }
    .json-line { position: relative; min-height: 22px; padding-left: 56px; padding-right: 10px; white-space: pre-wrap; overflow-wrap: anywhere; cursor: default; }
    .json-line::before { position: absolute; left: 0; width: 40px; padding-right: 12px; border-right: 1px solid var(--code-line); color: #718096; counter-increment: line; content: counter(line); text-align: right; user-select: none; }
    summary.json-line { cursor: pointer; list-style: none; }
    summary.json-line::-webkit-details-marker { display: none; }
    summary.json-line::after { position: absolute; left: 46px; color: #8291a8; content: "▸"; transform: rotate(90deg); transition: transform .12s ease; }
    details:not([open]) > summary.json-line::after { transform: rotate(0); }
    details:not([open]) > .json-children, details:not([open]) > .json-closing { display: none; }
    .json-children { margin-left: 20px; border-left: 1px solid var(--code-line); }
    .json-line.is-match { border-radius: 5px; background: rgb(255 207 92 / 16%); box-shadow: inset 3px 0 #ffcf5c; }
    .collection-meta { margin-left: 10px; color: #75869e; font: 11px ui-sans-serif, system-ui, sans-serif; }
    .token-key { color: var(--key); }
    .token-string { color: var(--string); }
    .token-number { color: var(--number); }
    .token-boolean { color: var(--boolean); }
    .token-null { color: var(--null); }
    .token-punctuation { color: #d8e0ee; }
    .toast { position: absolute; right: 18px; bottom: 16px; z-index: 3; max-width: min(420px, calc(100% - 36px)); padding: 10px 13px; border: 1px solid #394862; border-radius: 10px; color: #f5f7fb; background: #1d2a40; box-shadow: 0 12px 30px rgb(0 0 0 / 30%); font-size: 12px; }
    .toast.is-error { border-color: #8d4050; background: #5b2632; }
    @media (max-width: 980px) {
      .topbar { align-items: flex-start; flex-wrap: wrap; }
      .actions { width: 100%; justify-content: flex-start; overflow-x: auto; }
      .search { margin-left: 0; }
    }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
  `;

  // 工具栏、路径栏和内容区都先在内存中构建，最终校验通过后一次接管页面。
  const app = element("main", "app");
  const topbar = element("header", "topbar");
  const brand = element("div", "brand");
  const mark = element("span", "brand-mark", "P");
  const brandCopy = element("span", "brand-copy");
  brandCopy.append(element("strong", "", "ParamEase"), element("span", "", "JSON 查看器"));
  brand.append(mark, brandCopy);

  const meta = element("div", "meta");
  meta.append(
    element("span", "status-chip", "已自动美化"),
    element("span", "", `${document.contentType || "JSON"} · ${formatBytes(source)}`),
  );

  const actions = element("div", "actions");
  const search = element("label", "search");
  const searchInput = element("input");
  searchInput.type = "search";
  searchInput.placeholder = "搜索键或值";
  searchInput.setAttribute("aria-label", "搜索 JSON 键或值");
  const matchCount = element("output", "", "0");
  search.append(searchInput, matchCount);

  const expandButton = button("全部展开", "tool-button");
  const collapseButton = button("全部折叠", "tool-button");
  const copyButton = button("复制 JSON", "tool-button");
  const modes = element("div", "modes");
  const prettyButton = button("美化", "mode-button is-active");
  const rawButton = button("原始", "mode-button");
  prettyButton.setAttribute("aria-pressed", "true");
  rawButton.setAttribute("aria-pressed", "false");
  modes.append(prettyButton, rawButton);

  const menu = element("details", "menu");
  const menuSummary = element("summary", "", "⋯");
  menuSummary.setAttribute("aria-label", "JSON 查看器菜单");
  const menuPanel = element("div", "menu-panel");
  const restoreButton = button("恢复原始页面");
  menuPanel.append(
    restoreButton,
    element("small", "", "检测到其他 JSON 查看器时，ParamEase 不会自动接管页面。"),
  );
  menu.append(menuSummary, menuPanel);
  actions.append(search, expandButton, collapseButton, copyButton, modes, menu);
  topbar.append(brand, meta, actions);

  const breadcrumb = element("div", "breadcrumb", "root");
  breadcrumb.setAttribute("aria-live", "polite");
  const codeShell = element("section", "code-shell");
  codeShell.setAttribute("aria-label", "格式化 JSON 内容");
  const tree = element("div", "tree");
  // 原始模式直接复用响应文本，不经过重新序列化。
  const raw = element("pre", "raw");
  raw.textContent = source;
  raw.hidden = true;
  const toast = element("p", "toast");
  toast.setAttribute("role", "status");
  toast.hidden = true;

  if (nodeCount <= MAX_TREE_NODES) {
    // 常规响应渲染可折叠树，并开放搜索与批量展开操作。
    tree.append(renderNode(ast, null, "root", 0, false));
  } else {
    // 超大响应退化为预格式化文本，避免创建过多 DOM 节点卡死页面。
    tree.className = "large-json";
    tree.textContent = formatted;
    expandButton.disabled = true;
    collapseButton.disabled = true;
    searchInput.disabled = true;
    searchInput.placeholder = "超大 JSON 已关闭搜索";
  }
  codeShell.append(tree, raw, toast);
  app.append(topbar, breadcrumb, codeShell);
  shadow.append(style, app);

  let toastTimer = null;
  function showToast(message, error = false) {
    // 新提示覆盖旧计时器，避免较早定时器提前隐藏当前结果。
    if (toastTimer !== null) clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.toggle("is-error", error);
    toast.hidden = false;
    // 短暂展示后自动收起，不阻断键盘或鼠标操作。
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2200);
  }

  function setMode(mode) {
    // 非 pretty 值统一按原始模式处理，界面按钮与 aria 状态同步更新。
    const pretty = mode === "pretty";
    tree.hidden = !pretty;
    raw.hidden = pretty;
    prettyButton.classList.toggle("is-active", pretty);
    rawButton.classList.toggle("is-active", !pretty);
    prettyButton.setAttribute("aria-pressed", String(pretty));
    rawButton.setAttribute("aria-pressed", String(!pretty));
    // 树相关功能仅在美化模式且节点量安全时开放。
    expandButton.disabled = !pretty || nodeCount > MAX_TREE_NODES;
    collapseButton.disabled = !pretty || nodeCount > MAX_TREE_NODES;
    searchInput.disabled = !pretty || nodeCount > MAX_TREE_NODES;
  }

  function updateSearch() {
    // 搜索忽略首尾空白和大小写，与渲染时生成的小写索引一致。
    const query = searchInput.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const line of tree.querySelectorAll(".json-line")) {
      // 空查询清除全部命中；有查询时只匹配当前行的键和值。
      const matched = Boolean(query && line.dataset.search?.includes(query));
      line.classList.toggle("is-match", matched);
      if (!matched) continue;
      matches += 1;
      // 自动展开命中项的全部祖先，确保高亮结果实际可见。
      let branch = line.parentElement?.closest("details");
      while (branch) {
        branch.open = true;
        branch = branch.parentElement?.closest("details");
      }
    }
    // 无关键词时固定归零，避免残留上一次统计。
    matchCount.textContent = query ? String(matches) : "0";
  }

  async function copyJson() {
    try {
      // 优先使用现代异步剪贴板 API，复制保留数字和重复键的格式化原文。
      await navigator.clipboard.writeText(formatted);
      showToast("JSON 已复制");
    } catch {
      // 剪贴板 API 不可用时创建屏幕外文本框，尝试兼容旧页面能力。
      const fallback = element("textarea");
      fallback.value = formatted;
      fallback.style.cssText = "position:fixed;left:-9999px;top:0;";
      try {
        // 临时节点必须进入当前文档才能选择并执行 copy。
        document.body.append(fallback);
        fallback.select();
        const copied = document.execCommand("copy");
        if (copied) showToast("JSON 已复制");
        else showToast("复制失败，请切换到原始模式手动复制", true);
      } catch {
        showToast("复制失败，请切换到原始模式手动复制", true);
      } finally {
        fallback.remove();
        // 无论复制成功与否，清理后的接口页面都不会残留辅助复制节点。
      }
    }
  }

  searchInput.addEventListener("input", updateSearch);
  tree.addEventListener("click", (event) => {
    // 点击 token 时向上定位所属行，再用预存路径更新面包屑。
    const line = event.target.closest(".json-line");
    if (line?.dataset.path) breadcrumb.textContent = line.dataset.path;
  });
  expandButton.addEventListener("click", () => {
    tree.querySelectorAll("details").forEach((branch) => { branch.open = true; });
  });
  collapseButton.addEventListener("click", () => {
    tree.querySelectorAll("details").forEach((branch) => { branch.open = false; });
  });
  copyButton.addEventListener("click", copyJson);
  prettyButton.addEventListener("click", () => setMode("pretty"));
  rawButton.addEventListener("click", () => setMode("raw"));
  restoreButton.addEventListener("click", () => {
    // 恢复前取消提示计时器并移除根标记，避免页面继续被识别为已接管。
    if (toastTimer !== null) clearTimeout(toastTimer);
    delete document.documentElement.dataset.parameaseJsonViewer;
    // 放回接管前保存的原始节点引用，保留其文本与浏览器行为。
    document.body.replaceChildren(...originalNodes);
  });

  // 构建 UI 期间页面可能被其他脚本修改；接管前再次核验原 pre 完全未变。
  const stillOriginal = document.body.children.length === 1
    && document.body.firstElementChild === originalPre
    && originalPre.childElementCount === 0
    && originalPre.textContent === source
    && !document.documentElement.dataset.parameaseJsonViewer;
  // 检测到竞争修改或其他查看器标记时放弃，不覆盖对方页面。
  if (!stillOriginal) return;

  // 先写冲突标记再原子替换 body，后续注入能立即识别已接管状态。
  document.documentElement.dataset.parameaseJsonViewer = "active";
  document.body.replaceChildren(host);
  // 主题从扩展本地设置读取；只有深色主题需要覆盖默认浅色变量。
  chrome.storage?.local?.get("theme").then(({ theme }) => {
    if (["aurora", "command"].includes(theme)) host.dataset.theme = theme;
  }).catch(() => undefined);
})();
