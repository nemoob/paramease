import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const scriptPath = new URL("../extension/json-viewer-core.js", import.meta.url);

async function loadCore() {
  const source = await readFile(scriptPath, "utf8");
  const context = {};
  vm.runInNewContext(source, context, { filename: scriptPath.pathname });
  return { core: context.ParamEaseJsonViewerCore, source };
}

function createDocument({
  contentType = "application/json",
  source = "{}",
  tagName = "PRE",
  extraElement = false,
  extraText = false,
  rootMarker = false,
  bodyMarker = false,
} = {}) {
  const pre = { tagName, localName: tagName.toLowerCase(), textContent: source };
  const children = extraElement ? [pre, { tagName: "DIV", localName: "div", textContent: "" }] : [pre];
  const childNodes = extraText ? [{ nodeType: 3, textContent: "\n" }, ...children] : [...children];

  return {
    contentType,
    documentElement: {
      dataset: rootMarker ? { parameaseJsonViewer: "active" } : {},
    },
    body: {
      children,
      childNodes,
      firstElementChild: children[0],
      querySelector(selector) {
        return selector === "[data-paramease-json-viewer]" && bodyMarker ? {} : null;
      },
    },
  };
}

function inspect(core, options = {}) {
  return core.inspectPage({
    document: createDocument(options),
    location: { protocol: options.protocol ?? "https:" },
    isTopFrame: options.isTopFrame ?? true,
    ...(options.maxLength === undefined ? {} : { maxLength: options.maxLength }),
  });
}

test("classic script exposes a global API without DOM HTML injection", async () => {
  const { core, source } = await loadCore();

  assert.equal(typeof core.inspectPage, "function");
  assert.equal(typeof core.isJsonContentType, "function");
  assert.equal(typeof core.parseJson, "function");
  assert.equal(typeof core.formatJson, "function");
  assert.equal(typeof core.countNodes, "function");
  assert.doesNotMatch(source, /innerHTML/);
  assert.doesNotMatch(source, /\b(?:import|export)\b/);
});

test("recognizes application/json and structured +json media types", async () => {
  const { core } = await loadCore();

  assert.equal(core.isJsonContentType("application/json"), true);
  assert.equal(core.isJsonContentType("Application/JSON; Charset=UTF-8"), true);
  assert.equal(core.isJsonContentType("application/problem+json"), true);
  assert.equal(core.isJsonContentType("application/vnd.api+json; charset=utf-8"), true);
  assert.equal(core.isJsonContentType("text/plain"), false);
  assert.equal(core.isJsonContentType("text/json"), false);

  assert.equal(inspect(core, { contentType: "application/json", source: "null" }).ast.type, "null");
  assert.equal(
    inspect(core, { contentType: "application/problem+json", source: '{"title":"bad"}' }).ast.type,
    "object",
  );
});

test("text/plain fallback accepts only an object or array root", async () => {
  const { core } = await loadCore();

  assert.equal(inspect(core, { contentType: "text/plain", source: '{"ok":true}' }).ast.type, "object");
  assert.equal(inspect(core, { contentType: "text/plain; charset=utf-8", source: "[1,2]" }).ast.type, "array");

  for (const source of ['"text"', "1", "true", "null"]) {
    assert.equal(inspect(core, { contentType: "text/plain", source }), null);
  }
});

test("requires one untouched PRE as the whole body", async () => {
  const { core } = await loadCore();

  assert.ok(inspect(core));
  assert.equal(inspect(core, { tagName: "DIV" }), null);
  assert.equal(inspect(core, { extraElement: true }), null);
  assert.equal(inspect(core, { extraText: true }), null);

  const document = createDocument();
  document.body = null;
  assert.equal(core.inspectPage({ document, location: { protocol: "https:" }, isTopFrame: true }), null);
});

test("rejects empty, invalid, or already transformed pages without mutation", async () => {
  const { core } = await loadCore();

  for (const source of ["", "   \n", "{", '{"a":1,}', "undefined", "01"]) {
    assert.equal(inspect(core, { source }), null);
  }

  const rootMarked = createDocument({ rootMarker: true });
  const bodyMarked = createDocument({ bodyMarker: true });
  assert.equal(core.inspectPage({ document: rootMarked, location: { protocol: "https:" }, isTopFrame: true }), null);
  assert.equal(core.inspectPage({ document: bodyMarked, location: { protocol: "https:" }, isTopFrame: true }), null);
  assert.equal(rootMarked.documentElement.dataset.parameaseJsonViewer, "active");
  assert.equal(bodyMarked.body.children.length, 1);
});

test("only inspects top-level HTTP(S) documents", async () => {
  const { core } = await loadCore();

  assert.ok(inspect(core, { protocol: "http:" }));
  assert.ok(inspect(core, { protocol: "https:" }));
  assert.equal(inspect(core, { protocol: "file:" }), null);
  assert.equal(inspect(core, { protocol: "chrome-extension:" }), null);
  assert.equal(inspect(core, { isTopFrame: false }), null);
});

test("accepts a leading BOM and preserves the exact source for restore", async () => {
  const { core } = await loadCore();
  const source = '\uFEFF  {"name":"\u4e2d\u6587"}\n';
  const result = inspect(core, { source });

  assert.equal(result.source, source);
  assert.equal(result.ast.entries[0].key.value, "name");
  assert.equal(result.ast.entries[0].value.value, "中文");
  assert.equal(result.formatted, '{\n  "name": "\u4e2d\u6587"\n}');
});

test("enforces the source size limit before parsing", async () => {
  const { core } = await loadCore();
  const source = '{"value":"12345"}';

  assert.equal(inspect(core, { source, maxLength: source.length - 1 }), null);
  assert.ok(inspect(core, { source, maxLength: source.length }));
  assert.ok(core.MAX_SOURCE_LENGTH > 0);
});

test("AST and formatting preserve unsafe integers and duplicate object keys", async () => {
  const { core } = await loadCore();
  const source = '{"id":9007199254740993,"id":9007199254740994}';
  const result = inspect(core, { source });

  assert.equal(result.ast.entries.length, 2);
  assert.equal(result.ast.entries[0].key.value, "id");
  assert.equal(result.ast.entries[0].value.raw, "9007199254740993");
  assert.equal(result.ast.entries[1].value.raw, "9007199254740994");
  assert.equal(
    result.formatted,
    '{\n  "id": 9007199254740993,\n  "id": 9007199254740994\n}',
  );
});

test("counts value nodes and formats nested JSON with two-space indentation", async () => {
  const { core } = await loadCore();
  const result = inspect(core, { source: '{"a":[1,true,null],"b":{"c":"x"}}' });

  assert.equal(result.nodeCount, 7);
  assert.equal(core.countNodes(result.ast), 7);
  assert.equal(
    core.formatJson(result.ast),
    [
      "{",
      '  "a": [',
      "    1,",
      "    true,",
      "    null",
      "  ],",
      '  "b": {',
      '    "c": "x"',
      "  }",
      "}",
    ].join("\n"),
  );
});

test("parser rejects malformed strings, numbers, arrays, and trailing data", async () => {
  const { core } = await loadCore();

  for (const source of ['"unterminated', '"\\x"', "1.", "[1,]", "{} true"]) {
    assert.throws(() => core.parseJson(source), (error) => error.name === "SyntaxError");
  }
});

test("parser enforces node and nesting limits before building an oversized AST", async () => {
  const { core } = await loadCore();

  assert.throws(
    () => core.parseJson("[0,0,0]", { maxNodes: 3 }),
    /JSON node limit exceeded/,
  );
  assert.throws(
    () => core.parseJson("[[[0]]]", { maxDepth: 2 }),
    /JSON nesting depth exceeded/,
  );
  assert.equal(core.inspectPage({
    document: createDocument({ source: "[0,0,0]" }),
    location: { protocol: "https:" },
    isTopFrame: true,
    maxNodes: 3,
  }), null);
  assert.ok(core.MAX_AST_NODES > 0);
  assert.ok(core.MAX_NESTING_DEPTH > 0);
});
