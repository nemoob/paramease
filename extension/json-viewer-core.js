(function exposeJsonViewerCore(global) {
  "use strict";

  // 解析上限约束页面内存和递归成本，超过任一阈值时保持浏览器原始页面。
  const MAX_SOURCE_LENGTH = 5 * 1024 * 1024;
  const MAX_AST_NODES = 100_000;
  const MAX_NESTING_DEPTH = 256;
  const hasOwn = Object.prototype.hasOwnProperty;

  function normalizedContentType(contentType) {
    // Content-Type 可能包含 charset；仅保留小写媒体类型用于白名单判断。
    return String(contentType || "").split(";", 1)[0].trim().toLowerCase();
  }

  function isJsonContentType(contentType) {
    // 接受标准 JSON 和 RFC 约定的 +json 派生类型，不接受宽泛脚本类型。
    return /^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)$/.test(normalizedContentType(contentType));
  }

  function parseJson(source, {
    maxNodes = MAX_AST_NODES,
    maxDepth = MAX_NESTING_DEPTH,
  } = {}) {
    // 调用方必须提供原始文本，避免隐式字符串转换破坏数字或重复键。
    if (typeof source !== "string") {
      throw new TypeError("JSON source must be a string");
    }
    // 自定义阈值也必须有效，防止关闭资源保护或造成负递归边界。
    if (!Number.isInteger(maxNodes) || maxNodes < 1 || !Number.isInteger(maxDepth) || maxDepth < 0) {
      throw new RangeError("JSON parser limits are invalid");
    }

    // JSON 文本允许开头存在 BOM；游标从首个实际字符开始。
    let position = source.charCodeAt(0) === 0xfeff ? 1 : 0;
    let parsedNodes = 0;

    function fail(message) {
      // 所有语法错误附带当前游标，便于测试和调用方定位失败位置。
      throw new SyntaxError(`${message} at position ${position}`);
    }

    function skipWhitespace() {
      // 仅跳过 JSON 规范允许的四类空白，其他 Unicode 空格仍按语法错误处理。
      while (
        source[position] === " " ||
        source[position] === "\t" ||
        source[position] === "\n" ||
        source[position] === "\r"
      ) {
        position += 1;
      }
    }

    function node(value) {
      // 每个值节点统一计数，数组/对象本身也占一个节点。
      parsedNodes += 1;
      if (parsedNodes > maxNodes) {
        fail("JSON node limit exceeded");
      }
      return value;
    }

    function parseString() {
      // 保存引号起点，最终保留原始转义文本并额外提供解码值。
      const start = position;
      position += 1;

      while (position < source.length) {
        const code = source.charCodeAt(position);

        if (code === 0x22) {
          // 遇到未转义引号后交给原生 JSON.parse 解码，保持规范一致性。
          position += 1;
          const raw = source.slice(start, position);
          return node({ type: "string", raw, value: JSON.parse(raw) });
        }

        if (code === 0x5c) {
          // 反斜杠后的字符必须属于 JSON 定义的短转义或 Unicode 转义。
          position += 1;
          const escape = source[position];

          if ('"\\/bfnrt'.includes(escape)) {
            // 合法短转义直接越过两个字符，原始文本稍后统一解码。
            position += 1;
            continue;
          }

          if (escape === "u") {
            // Unicode 转义固定读取四个十六进制字符，缺失或非法时立即失败。
            for (let offset = 1; offset <= 4; offset += 1) {
              if (!/[0-9a-f]/i.test(source[position + offset] || "")) {
                fail("Invalid Unicode escape");
              }
            }
            position += 5;
            continue;
          }

          fail("Invalid string escape");
        }

        if (code <= 0x1f) {
          // JSON 字符串禁止直接出现控制字符，必须使用转义形式。
          fail("Unescaped control character");
        }

        position += 1;
      }

      fail("Unterminated string");
    }

    function parseNumber() {
      // 保留数字原文而不转成 Number，避免超大整数和精度敏感小数失真。
      const start = position;

      if (source[position] === "-") {
        position += 1;
      }

      if (source[position] === "0") {
        // 整数部分为零时只能消费单个 0，后续多余数字会在尾部校验中失败。
        position += 1;
      } else if (/[1-9]/.test(source[position] || "")) {
        position += 1;
        while (/[0-9]/.test(source[position] || "")) {
          position += 1;
        }
      } else {
        fail("Invalid number");
      }

      if (source[position] === ".") {
        // 小数点后至少需要一位数字，再消费完整小数部分。
        position += 1;
        if (!/[0-9]/.test(source[position] || "")) {
          fail("Invalid number fraction");
        }
        while (/[0-9]/.test(source[position] || "")) {
          position += 1;
        }
      }

      if (source[position] === "e" || source[position] === "E") {
        // 指数允许可选符号，但至少包含一位数字。
        position += 1;
        if (source[position] === "+" || source[position] === "-") {
          position += 1;
        }
        if (!/[0-9]/.test(source[position] || "")) {
          fail("Invalid number exponent");
        }
        while (/[0-9]/.test(source[position] || "")) {
          position += 1;
        }
      }

      return node({ type: "number", raw: source.slice(start, position) });
    }

    function parseLiteral(raw, type, value) {
      // true、false、null 按完整字面量匹配，避免接受相同前缀。
      if (source.slice(position, position + raw.length) !== raw) {
        fail(`Invalid ${type}`);
      }
      position += raw.length;
      return node({ type, raw, value });
    }

    function parseArray(depth) {
      // 消费左方括号后跳过空白，数组项严格按出现顺序保存。
      position += 1;
      skipWhitespace();
      const items = [];

      if (source[position] === "]") {
        // 空数组直接结束，同时仍计入一个集合节点。
        position += 1;
        return node({ type: "array", items });
      }

      while (position < source.length) {
        // 子值深度递增，解析完成后只接受逗号或右方括号。
        items.push(parseValue(depth + 1));
        skipWhitespace();

        if (source[position] === "]") {
          position += 1;
          return node({ type: "array", items });
        }
        if (source[position] !== ",") {
          fail("Expected comma or closing bracket");
        }
        position += 1;
        skipWhitespace();
      }

      fail("Unterminated array");
    }

    function parseObject(depth) {
      // 对象使用 entry 数组而非普通对象，完整保留重复键及原始顺序。
      position += 1;
      skipWhitespace();
      const entries = [];

      if (source[position] === "}") {
        // 空对象直接结束，同时仍计入一个集合节点。
        position += 1;
        return node({ type: "object", entries });
      }

      while (position < source.length) {
        // 对象成员必须以带引号字符串作为键。
        if (source[position] !== '"') {
          fail("Expected object key");
        }
        const key = parseString();
        skipWhitespace();
        // 键与值之间只接受标准冒号分隔。
        if (source[position] !== ":") {
          fail("Expected colon");
        }
        position += 1;
        skipWhitespace();
        // 每个成员独立追加，不覆盖同名键。
        entries.push({ key, value: parseValue(depth + 1) });
        skipWhitespace();

        if (source[position] === "}") {
          position += 1;
          return node({ type: "object", entries });
        }
        if (source[position] !== ",") {
          fail("Expected comma or closing brace");
        }
        position += 1;
        skipWhitespace();
      }

      fail("Unterminated object");
    }

    function parseValue(depth = 0) {
      skipWhitespace();
      // 深度在分派前检查，确保任何值类型都受统一边界约束。
      if (depth > maxDepth) {
        fail("JSON nesting depth exceeded");
      }

      // 首字符决定解析器；数字单独支持负号，其余字符均拒绝。
      switch (source[position]) {
        case "{":
          return parseObject(depth);
        case "[":
          return parseArray(depth);
        case '"':
          return parseString();
        case "t":
          return parseLiteral("true", "boolean", true);
        case "f":
          return parseLiteral("false", "boolean", false);
        case "n":
          return parseLiteral("null", "null", null);
        default:
          if (source[position] === "-" || /[0-9]/.test(source[position] || "")) {
            return parseNumber();
          }
          fail("Expected JSON value");
      }
    }

    // 根节点解析完成后只允许尾随规范空白。
    const ast = parseValue();
    skipWhitespace();
    if (position !== source.length) {
      fail("Unexpected trailing data");
    }
    return ast;
  }

  function formatJson(ast) {
    function formatNode(node, depth) {
      if (node.type === "object") {
        // 空对象保持单行；非空对象按 entry 顺序和两空格缩进输出。
        if (node.entries.length === 0) {
          return "{}";
        }
        const indentation = "  ".repeat(depth + 1);
        const entries = node.entries.map(
          ({ key, value }) => `${indentation}${key.raw}: ${formatNode(value, depth + 1)}`,
        );
        return `{\n${entries.join(",\n")}\n${"  ".repeat(depth)}}`;
      }

      if (node.type === "array") {
        // 空数组保持单行；非空数组递归格式化且不改变元素顺序。
        if (node.items.length === 0) {
          return "[]";
        }
        const indentation = "  ".repeat(depth + 1);
        const items = node.items.map((item) => `${indentation}${formatNode(item, depth + 1)}`);
        return `[\n${items.join(",\n")}\n${"  ".repeat(depth)}]`;
      }

      if (["string", "number", "boolean", "null"].includes(node.type)) {
        // 标量直接复用原文，避免重编码字符串或改变高精度数字。
        return node.raw;
      }

      // AST 只能来自受控解析器；未知类型代表调用方传入了损坏数据。
      throw new TypeError("Unknown JSON AST node");
    }

    // 根节点从零层缩进开始，生成用于展示和复制的稳定文本。
    return formatNode(ast, 0);
  }

  function countNodes(ast) {
    if (ast.type === "object") {
      // 对象本身计一，再累计所有成员值；键不是独立展示节点。
      return 1 + ast.entries.reduce((total, entry) => total + countNodes(entry.value), 0);
    }
    if (ast.type === "array") {
      // 数组本身计一，再累计每个元素。
      return 1 + ast.items.reduce((total, item) => total + countNodes(item), 0);
    }
    return 1;
  }

  function hasViewerMarker(document) {
    // 优先检查根节点标记，识别 ParamEase 已完成的页面接管。
    const dataset = document.documentElement && document.documentElement.dataset;
    if (dataset && hasOwn.call(dataset, "parameaseJsonViewer")) {
      return true;
    }
    // 再检查页面内通用标记，发现其他查看器时同样放弃接管以避免冲突。
    return Boolean(document.body.querySelector("[data-paramease-json-viewer]"));
  }

  function getOriginalPre(document) {
    // Chrome 原生 JSON 页面应只有一个 pre 且没有额外文本节点。
    const body = document && document.body;
    if (!body || !body.children || !body.childNodes || body.children.length !== 1 || body.childNodes.length !== 1) {
      return null;
    }

    // firstElementChild 在测试替身缺失时回退到 children[0]。
    const pre = body.firstElementChild || body.children[0];
    if (body.childNodes[0] !== pre || String(pre.localName || pre.tagName).toLowerCase() !== "pre") {
      return null;
    }
    return pre;
  }

  function inspectPage({
    document = global.document,
    location = global.location,
    isTopFrame = global.top === global.self,
    maxLength = MAX_SOURCE_LENGTH,
    maxNodes = MAX_AST_NODES,
    maxDepth = MAX_NESTING_DEPTH,
  } = {}) {
    // 仅处理顶层 HTTP(S) 文档，iframe、本地页及缺失环境全部保持原样。
    if (!document || !location || !isTopFrame || !["http:", "https:"].includes(String(location.protocol).toLowerCase())) {
      return null;
    }

    // 响应类型来自浏览器文档；只接受 JSON 或待进一步校验的纯文本。
    const contentType = normalizedContentType(document.contentType);
    if (!isJsonContentType(contentType) && contentType !== "text/plain") {
      return null;
    }

    // 页面结构必须仍是浏览器原始 pre，且没有任何查看器接管标记。
    const pre = getOriginalPre(document);
    if (!pre || hasViewerMarker(document)) {
      return null;
    }

    // 直接读取 pre 原文并执行空值与大小保护，不做 trim 以保留真实响应。
    const source = pre.textContent;
    if (typeof source !== "string" || source.length === 0 || source.length > maxLength) {
      return null;
    }

    try {
      // 自有解析器同时保留重复键、顺序和数字原文，解析失败即安全放弃。
      const ast = parseJson(source, { maxNodes, maxDepth });
      if (contentType === "text/plain" && ast.type !== "object" && ast.type !== "array") {
        // 纯文本仅接管对象或数组，避免把普通数字、布尔值或字符串误判为接口页面。
        return null;
      }
      // 返回渲染所需的原文、AST、格式化文本和复杂度统计。
      return {
        ast,
        source,
        formatted: formatJson(ast),
        nodeCount: countNodes(ast),
      };
    } catch {
      // 非法 JSON、超深或超节点内容都回退浏览器原始页面。
      return null;
    }
  }

  // 只暴露纯解析与检测能力，并冻结接口防止页面脚本替换实现。
  global.ParamEaseJsonViewerCore = Object.freeze({
    MAX_AST_NODES,
    MAX_NESTING_DEPTH,
    MAX_SOURCE_LENGTH,
    countNodes,
    formatJson,
    inspectPage,
    isJsonContentType,
    parseJson,
  });
})(globalThis);
