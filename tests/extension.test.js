const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path").posix;
const { readFile } = require("node:fs/promises");
const test = require("node:test");

class MockUri {
  constructor(uriPath) {
    this.path = uriPath;
  }

  with(changes) {
    return new MockUri(changes.path);
  }

  static joinPath(base, ...segments) {
    return new MockUri(path.resolve(base.path, ...segments));
  }
}

class MockPosition {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class MockLocation {
  constructor(uri, position) {
    this.uri = uri;
    this.position = position;
  }
}

class MockRange {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.startLine = startLine;
    this.startCharacter = startCharacter;
    this.endLine = endLine;
    this.endCharacter = endCharacter;
  }
}

class MockDocumentSymbol {
  constructor(name, detail, kind, range, selectionRange) {
    Object.assign(this, { name, detail, kind, range, selectionRange });
    this.children = [];
  }
}

const providers = {};
const stylesheetUri = new MockUri("/workspace/examples/article.css");
const vscode = {
  Location: MockLocation,
  Position: MockPosition,
  Range: MockRange,
  DocumentSymbol: MockDocumentSymbol,
  SymbolKind: { Struct: "Struct" },
  Uri: MockUri,
  languages: {
    registerDefinitionProvider(_selector, provider) {
      providers.definitions = provider;
      return { dispose() {} };
    },
    registerDocumentSymbolProvider(_selector, provider) {
      providers.symbols = provider;
      return { dispose() {} };
    },
  },
  workspace: {
    workspaceFolders: [{ uri: new MockUri("/workspace") }],
    async findFiles() {
      return [stylesheetUri];
    },
    fs: {
      async readFile(uri) {
        assert.equal(uri.path, stylesheetUri.path);
        return readFile(path.join(process.cwd(), "examples", "article.css"));
      },
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "vscode") {
    return vscode;
  }
  return originalLoad.call(this, request, parent, isMain);
};

try {
  require("../extension.js").activate({ subscriptions: [] });
} finally {
  Module._load = originalLoad;
}

/**
 * Create the minimal document API required by the definition provider.
 *
 * @returns {Promise<{document: object, lines: string[]}>} Cheat source and
 *   line lookup API backed by the article example.
 */
async function createArticleDocument() {
  const source = await readFile(
    path.join(process.cwd(), "examples", "article.cheat"),
    "utf8"
  );
  const lines = source.split(/\r?\n/);
  const document = {
    uri: new MockUri("/workspace/examples/article.cheat"),
    getText() {
      return source;
    },
    lineAt(line) {
      return { text: lines[line] };
    },
  };
  return { document, lines };
}

test("element and class names navigate to selectors in linked CSS", async () => {
  const { document, lines } = await createArticleDocument();
  const tagLine = lines.findIndex((line) => line.includes("#h1:"));
  const classLine = lines.findIndex((line) => line.includes(".brand:"));

  const tagLocations = await providers.definitions.provideDefinition(
    document,
    new MockPosition(tagLine, lines[tagLine].indexOf("#h1") + 1),
    { isCancellationRequested: false }
  );
  const classLocations = await providers.definitions.provideDefinition(
    document,
    new MockPosition(classLine, lines[classLine].indexOf(".brand") + 1),
    { isCancellationRequested: false }
  );

  assert.ok(tagLocations?.length);
  assert.ok(classLocations?.length);
  assert.ok(classLocations.every((location) => location.uri.path === stylesheetUri.path));
});

test("plain text does not resolve to a CSS definition", async () => {
  const { document, lines } = await createArticleDocument();
  const textLine = lines.findIndex((line) => line.includes("Field Journal"));

  const locations = await providers.definitions.provideDefinition(
    document,
    new MockPosition(textLine, lines[textLine].indexOf("Field")),
    { isCancellationRequested: false }
  );

  assert.equal(locations, undefined);
});

test("the sticky outline contains nested elements but no text or attributes", async () => {
  const { document } = await createArticleDocument();
  const roots = providers.symbols.provideDocumentSymbols(document);
  const flatten = (symbols) =>
    symbols.flatMap((symbol) => [symbol, ...flatten(symbol.children)]);
  const symbols = flatten(roots);

  assert.ok(symbols.some((symbol) => symbol.name === "#article.post"));
  assert.ok(symbols.some((symbol) => symbol.name === "#header.post-header"));
  assert.ok(symbols.every((symbol) => symbol.name.startsWith("#")));
});

test("language configuration keeps the first Enter and indents on the second", async () => {
  const config = JSON.parse(
    await readFile(
      path.join(process.cwd(), "language-configuration.json"),
      "utf8"
    )
  );
  const [keepHeader, keepAttribute, indentChild] = config.onEnterRules;

  assert.equal(keepHeader.action.indent, "none");
  assert.equal(keepAttribute.action.indent, "none");
  assert.equal(indentChild.action.indent, "indent");
  assert.ok(new RegExp(indentChild.previousLineText).test("    |width=100"));
  assert.ok(new RegExp(indentChild.previousLineText).test("    #div:"));
});
