const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path").posix;
const { readFile } = require("node:fs/promises");
const test = require("node:test");
const fsPath = require("node:path");
const extensionRoot = fsPath.resolve(__dirname, "..");
const examplesRoot = fsPath.join(extensionRoot, "examples");

class MockUri {
  constructor(uriPath) {
    this.path = uriPath;
    this.fsPath = uriPath;
    this.scheme = "file";
  }

  toString() {
    return `file://${this.path}`;
  }

  with(changes) {
    return new MockUri(changes.path);
  }

  static file(uriPath) {
    return new MockUri(uriPath);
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

class MockDiagnostic {
  constructor(range, message, severity) {
    Object.assign(this, { range, message, severity });
  }
}

class MockCompletionItem {
  constructor(label, kind) {
    Object.assign(this, { label, kind });
  }
}

class MockMarkdownString {
  constructor(value) {
    this.value = value;
  }
}

class MockHover {
  constructor(contents) {
    this.contents = [contents];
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
providers.spawn = (_command, _args, options) => {
  providers.pythonCommand = _command;
  providers.pythonOptions = options;
  const child = new (require("node:events").EventEmitter)();
  child.stdout = new (require("node:events").EventEmitter)();
  child.stderr = new (require("node:events").EventEmitter)();
  child.stdout.setEncoding = () => {};
  child.stderr.setEncoding = () => {};
  child.stdin = {
    on() {},
    end(source) {
      providers.pythonSource = source;
      setImmediate(() => {
        child.stdout.emit("data", providers.renderedHtml);
        child.emit("close", 0);
      });
    },
  };
  return child;
};
const stylesheetUri = new MockUri("/workspace/examples/article.css");
const diagnosticCollection = {
  items: new Map(),
  set(uri, diagnostics) {
    this.items.set(uri, diagnostics);
  },
  delete(uri) {
    this.items.delete(uri);
  },
  dispose() {},
};
const vscode = {
  CompletionItem: MockCompletionItem,
  CompletionItemKind: {
    Keyword: "Keyword",
    Property: "Property",
    Value: "Value",
  },
  Diagnostic: MockDiagnostic,
  DiagnosticSeverity: { Error: "Error", Warning: "Warning" },
  Hover: MockHover,
  MarkdownString: MockMarkdownString,
  Location: MockLocation,
  Position: MockPosition,
  Range: MockRange,
  DocumentSymbol: MockDocumentSymbol,
  SymbolKind: { Struct: "Struct" },
  Uri: MockUri,
  ViewColumn: { Beside: "Beside" },
  commands: {
    registerCommand(command, callback) {
      providers.commands = providers.commands || {};
      providers.commands[command] = callback;
      if (command === "cheat.previewHtml") {
        providers.previewCommand = callback;
      }
      if (command === "cheat.refreshHtmlPreview") {
        providers.refreshPreviewCommand = callback;
      }
      return { dispose() {} };
    },
  },
  window: {
    activeTextEditor: undefined,
    async showInformationMessage(message) {
      providers.informationMessage = message;
    },
    async showErrorMessage(message) {
      providers.errorMessage = message;
    },
    createWebviewPanel(...args) {
      const panel = {
        args,
        webview: {
          cspSource: "vscode-webview-resource:",
          asWebviewUri(uri) {
            return {
              toString: () =>
                `https://webview/${uri.path.replace(/^\/+/, "")}`,
            };
          },
        },
        dispose() {},
        onDidDispose(listener) {
          this.disposalListener = listener;
          return { dispose() {} };
        },
        reveal() {
          this.reveals = (this.reveals || 0) + 1;
        },
      };
      providers.previewPanel = panel;
      return panel;
    },
  },
  languages: {
    createDiagnosticCollection() {
      providers.diagnostics = diagnosticCollection;
      return diagnosticCollection;
    },
    registerCompletionItemProvider(_selector, provider) {
      providers.completions = provider;
      return { dispose() {} };
    },
    registerDefinitionProvider(_selector, provider) {
      providers.definitions = provider;
      return { dispose() {} };
    },
    registerHoverProvider(_selector, provider) {
      providers.hovers = provider;
      return { dispose() {} };
    },
    registerDocumentSymbolProvider(_selector, provider) {
      providers.symbols = provider;
      return { dispose() {} };
    },
  },
  workspace: {
    workspaceFolders: [{ uri: new MockUri("/workspace") }],
    textDocuments: [],
    onDidChangeTextDocument(listener) {
      providers.documentChanged = listener;
      return { dispose() {} };
    },
    onDidCloseTextDocument(listener) {
      providers.documentClosed = listener;
      return { dispose() {} };
    },
    onDidOpenTextDocument(listener) {
      providers.documentOpened = listener;
      return { dispose() {} };
    },
    onDidSaveTextDocument(listener) {
      providers.documentSaved = listener;
      return { dispose() {} };
    },
    async findFiles() {
      return [stylesheetUri];
    },
    getConfiguration() {
      return {
        get(_setting, defaultValue) {
          return defaultValue;
        },
      };
    },
    fs: {
      async readFile(uri) {
        assert.equal(uri.path, stylesheetUri.path);
        return readFile(fsPath.join(examplesRoot, "article.css"));
      },
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "vscode") {
    return vscode;
  }
  if (request === "node:child_process") {
    return {
      ...originalLoad.call(this, request, parent, isMain),
      spawn: providers.spawn,
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

try {
  require("../src/legacyExtension.js").activate({
    extensionPath: extensionRoot,
    subscriptions: [],
  });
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
    fsPath.join(examplesRoot, "article.cheat"),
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

/**
 * Create a minimal Cheat text document for language-provider tests.
 *
 * @param {string} source Document contents.
 * @param {string} [documentPath] Mock document path.
 * @returns {object} Text-document API backed by the supplied source.
 */
function createDocument(source, documentPath = "/workspace/test.cheat") {
  const lines = source.split(/\r?\n/);
  return {
    languageId: "cheat",
    uri: new MockUri(documentPath),
    getText() {
      return source;
    },
    lineAt(line) {
      return { text: lines[line] };
    },
  };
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

test("the sticky outline includes and truncates inline text", () => {
  const longText = "x".repeat(90);
  const document = createDocument(
    `#section: Overview\n#h2: ${longText}\n#div:\n`
  );
  const symbols = providers.symbols.provideDocumentSymbols(document);

  assert.equal(symbols[0].name, "#section: Overview");
  assert.equal(symbols[1].name, `#h2: ${"x".repeat(80)}...`);
  assert.equal(symbols[2].name, "#div");
});

test("syntax errors and unknown elements produce error and warning diagnostics", () => {
  const document = createDocument("#main:\n    #broken?\n#paragraf: text\n");
  providers.documentOpened(document);

  const diagnostics = providers.diagnostics.items.get(document.uri);
  assert.ok(
    diagnostics.some(
      (diagnostic) =>
        diagnostic.severity === vscode.DiagnosticSeverity.Error &&
        diagnostic.message.includes("Invalid element declaration")
    )
  );
  assert.ok(
    diagnostics.some(
      (diagnostic) =>
        diagnostic.severity === vscode.DiagnosticSeverity.Warning &&
        diagnostic.message.includes("<paragraf>")
    )
  );

  const correctedDocument = createDocument("#main:\n    #p: Ready\n");
  correctedDocument.uri = document.uri;
  providers.documentChanged({ document: correctedDocument });
  assert.deepEqual(
    providers.diagnostics.items.get(document.uri),
    []
  );
});

test("malformed and unattached attributes produce error diagnostics", () => {
  const document = createDocument("|orphan\n#main:\n    |not valid\n");
  providers.documentOpened(document);

  const diagnostics = providers.diagnostics.items.get(document.uri);
  assert.ok(
    diagnostics.some((diagnostic) =>
      diagnostic.message.includes("must follow an element declaration")
    )
  );
  assert.ok(
    diagnostics.some((diagnostic) =>
      diagnostic.message.includes("Invalid attribute")
    )
  );
});

test("indentation beneath an element without a colon is an error", () => {
  const document = createDocument("#main:\n    #p\n        text\n");
  providers.documentOpened(document);

  const diagnostics = providers.diagnostics.items.get(document.uri);
  assert.ok(
    diagnostics.some(
      (diagnostic) =>
        diagnostic.severity === vscode.DiagnosticSeverity.Error &&
        diagnostic.message.includes("Indentation can only increase")
    )
  );
});

test("inline text and indented content are mutually exclusive", () => {
  const mixedDocument = createDocument("#p: inline text\n    #strong: child\n");
  providers.documentOpened(mixedDocument);

  const mixedDiagnostics = providers.diagnostics.items.get(mixedDocument.uri);
  assert.ok(
    mixedDiagnostics.some(
      (diagnostic) =>
        diagnostic.severity === vscode.DiagnosticSeverity.Error &&
        diagnostic.message.includes("mutually exclusive")
    )
  );

  const escapedBreakDocument = createDocument("#p: first&#10;second\n");
  providers.documentOpened(escapedBreakDocument);
  assert.deepEqual(
    providers.diagnostics.items.get(escapedBreakDocument.uri),
    []
  );
});

test("hovering an element name shows its description", () => {
  const document = createDocument("#article.post:\n");
  const hover = providers.hovers.provideHover(
    document,
    new MockPosition(0, 2)
  );

  assert.match(hover.contents[0].value, /article element represents/);
  assert.match(
    hover.contents[0].value,
    /developer\.mozilla\.org\/docs\/Web\/HTML\/Reference\/Elements\/article/
  );
  assert.equal(
    providers.hovers.provideHover(document, new MockPosition(0, 10)),
    undefined
  );

  const attributeDocument = createDocument('#a\n|href="/about"\n');
  const attributeHover = providers.hovers.provideHover(
    attributeDocument,
    new MockPosition(1, 3)
  );
  assert.match(attributeHover.contents[0].value, /URL/);
  assert.match(attributeHover.contents[0].value, /developer\.mozilla\.org/);
});

test("completion suggests tags, attributes, and common attribute values", () => {
  const tagDocument = createDocument("#ma");
  const tagItems = providers.completions.provideCompletionItems(
    tagDocument,
    new MockPosition(0, 3)
  );
  assert.ok(tagItems.some((item) => item.label === "main"));
  const articleItem = tagItems.find((item) => item.label === "article");
  assert.match(articleItem.documentation.value, /self-contained/);
  assert.match(articleItem.documentation.value, /developer\.mozilla\.org/);

  const attributeDocument = createDocument("#input\n|ty");
  const attributeItems = providers.completions.provideCompletionItems(
    attributeDocument,
    new MockPosition(1, 3)
  );
  assert.ok(attributeItems.some((item) => item.label === "type"));

  const hrefDocument = createDocument("#a\n|h");
  const hrefItems = providers.completions.provideCompletionItems(
    hrefDocument,
    new MockPosition(1, 2)
  );
  const hrefItem = hrefItems.find((item) => item.label === "href");
  assert.match(hrefItem.documentation.value, /URL/);
  assert.match(hrefItem.documentation.value, /developer\.mozilla\.org/);

  const valueDocument = createDocument('#input\n|type="te');
  const valueItems = providers.completions.provideCompletionItems(
    valueDocument,
    new MockPosition(1, valueDocument.lineAt(1).text.length)
  );
  assert.ok(valueItems.some((item) => item.label === "text"));
});

test("checked-in Cheat examples have no syntax error diagnostics", async () => {
  for (const file of [
    "article.cheat",
    "hello.cheat",
    "letter.cheat",
    "scientific-paper.cheat",
    "simple-page.cheat",
  ]) {
    const source = await readFile(
      fsPath.join(examplesRoot, file),
      "utf8"
    );
    const document = createDocument(source, `/workspace/examples/${file}`);
    providers.documentOpened(document);

    const diagnostics = providers.diagnostics.items.get(document.uri);
    assert.ok(
      diagnostics.every(
        (diagnostic) =>
          diagnostic.severity !== vscode.DiagnosticSeverity.Error
      ),
      `${file} should not report syntax errors`
    );
  }
});

test("the test document has no syntax error diagnostics", async () => {
  const source = await readFile(fsPath.join(examplesRoot, "test.cheat"), "utf8");
  const document = createDocument(source, "/workspace/test.cheat");
  providers.documentOpened(document);

  const diagnostics = providers.diagnostics.items.get(document.uri);
  assert.ok(
    diagnostics.every(
      (diagnostic) => diagnostic.severity !== vscode.DiagnosticSeverity.Error
    )
  );
});

test("language configuration keeps the first Enter and indents on the second", async () => {
  const config = JSON.parse(
    await readFile(
      fsPath.join(extensionRoot, "language-configuration.json"),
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

test("Cheat documents wrap long lines with an extra indentation level", async () => {
  const manifest = JSON.parse(
    await readFile(fsPath.join(extensionRoot, "package.json"), "utf8")
  );
  const defaults = manifest.contributes.configurationDefaults["[cheat]"];

  assert.equal(defaults["editor.wordWrap"], "on");
  assert.equal(defaults["editor.wrappingIndent"], "indent");
});

test("the HTML preview uses the configured Python executable", async () => {
  const source = "#p: Preview me\n";
  const document = createDocument(source, "/workspace/preview.cheat");
  const manifest = JSON.parse(
    await readFile(fsPath.join(extensionRoot, "package.json"), "utf8")
  );
  assert.equal(
    manifest.contributes.configuration.properties["cheat.pythonPath"].default,
    "python"
  );
  vscode.workspace.getConfiguration = () => ({
    get(setting, defaultValue) {
      assert.equal(setting, "pythonPath");
      assert.equal(defaultValue, "python");
      return "C:\\Python\\python.exe";
    },
  });
  providers.renderedHtml = "<p>Preview me</p>\n";
  vscode.window.activeTextEditor = { document };

  const originalPythonPath = process.env.PYTHONPATH;
  process.env.PYTHONPATH = "existing-python-path";
  try {
    await providers.previewCommand();
  } finally {
    if (originalPythonPath === undefined) {
      delete process.env.PYTHONPATH;
    } else {
      process.env.PYTHONPATH = originalPythonPath;
    }
  }

  assert.equal(providers.pythonCommand, "C:\\Python\\python.exe");
  assert.equal(providers.pythonOptions.cwd, extensionRoot);
  assert.deepEqual(
    providers.pythonOptions.env.PYTHONPATH.split(fsPath.delimiter),
    [
      fsPath.resolve(extensionRoot, "..", "python-lib", "src"),
      "existing-python-path",
    ]
  );
});

test("the HTML preview button renders and refreshes the active Cheat document", async () => {
  let source =
    '#html:\n    #head:\n        #link\n        |rel="stylesheet"\n        |href="article.css"\n    #body:\n        #p: Preview me\n';
  const document = createDocument(source, "/workspace/examples/preview.cheat");
  document.getText = () => source;
  providers.renderedHtml =
    '<html><head><link rel="stylesheet" href="article.css"/><script defer src="https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js"></script></head><body><p>Preview me</p></body></html>\n';
  vscode.window.activeTextEditor = { document };

  await providers.previewCommand();

  assert.equal(providers.pythonSource, source);
  assert.equal(providers.previewPanel.args[0], "cheatHtmlPreview");
  assert.equal(providers.previewPanel.args[2], vscode.ViewColumn.Beside);
  assert.match(providers.previewPanel.webview.html, /<iframe id="rendered"/);
  assert.match(providers.previewPanel.webview.html, />Code<\/button>/);
  assert.match(providers.previewPanel.webview.html, /opacity: 0\.35/);
  assert.match(
    providers.previewPanel.webview.html,
    /script-src 'nonce-[^']+' https:\/\/cdn\.jsdelivr\.net\/npm\/mathjax@3\.2\.2\/es5\/tex-chtml\.js(?:;|")/
  );
  assert.match(
    providers.previewPanel.webview.html,
    /https:\/\/webview\/workspace\/examples\/article\.css/
  );
  assert.match(providers.previewPanel.webview.html, /\.site-header/);
  assert.match(
    providers.previewPanel.webview.html,
    /rendered\.srcdoc = .*Preview me/
  );
  assert.match(providers.previewPanel.webview.html, /<pre id="source" hidden>/);

  source = "#p: Updated\n";
  providers.renderedHtml = "<p>Updated</p>\n";
  const panel = providers.previewPanel;
  await providers.documentSaved(document);
  assert.equal(panel.reveals || 0, 0);

  await providers.refreshPreviewCommand();

  assert.equal(providers.previewPanel, panel);
  assert.equal(panel.reveals || 0, 0);
  assert.equal(providers.pythonSource, source);
  assert.match(providers.previewPanel.webview.html, /rendered\.srcdoc = .*Updated/);
});

test("Ctrl+S refreshes the preview webview without overriding editor save", async () => {
  const manifest = JSON.parse(
    await readFile(fsPath.join(extensionRoot, "package.json"), "utf8")
  );
  const binding = manifest.contributes.keybindings.find(
    (item) => item.command === "cheat.refreshHtmlPreview"
  );

  assert.equal(binding.key, "ctrl+s");
  assert.equal(binding.mac, "cmd+s");
  assert.equal(
    binding.when,
    "activeWebviewPanelId == cheatHtmlPreview"
  );
});

test("Cheat themes target only source.cheat token scopes", async () => {
  const manifest = JSON.parse(
    await readFile(fsPath.join(extensionRoot, "package.json"), "utf8")
  );
  const darkTheme = JSON.parse(
    await readFile(
      fsPath.join(extensionRoot, "themes", "cheat-dark-theme.json"),
      "utf8"
    )
  );
  const lightTheme = JSON.parse(
    await readFile(
      fsPath.join(extensionRoot, "themes", "cheat-light-theme.json"),
      "utf8"
    )
  );
  const grammar = JSON.parse(
    await readFile(
      fsPath.join(extensionRoot, "syntaxes", "cheat.tmLanguage.json"),
      "utf8"
    )
  );
  const tokenNames = JSON.stringify(grammar).match(
    /"(?:name)"\s*:\s*"[^"]+\.cheat[^"]*"/g
  );

  assert.ok(
    manifest.contributes.themes.every(
      (theme) => theme.path.includes("cheat") && theme.uiTheme
    )
  );
  for (const theme of [darkTheme, lightTheme]) {
    assert.ok(theme.colors.focusBorder);
    assert.ok(theme.tokenColors.length > 20);
    assert.ok(
      theme.tokenColors.every(({ scope }) => {
        if (!scope) {
          return true;
        }
        const names = typeof scope === "string" ? [scope] : scope;
        return names.every(
          (name) =>
            name.startsWith("source.cheat ") || !name.includes(".cheat")
        );
      })
    );
    assert.ok(
      theme.tokenColors
        .filter(({ scope }) => {
          if (!scope) {
            return false;
          }
          const names = typeof scope === "string" ? [scope] : scope;
          return names.some((name) => name.startsWith("source.cheat "));
        })
        .every(({ scope }) => {
          const names = typeof scope === "string" ? [scope] : scope;
          return names.every((name) => name.startsWith("source.cheat "));
        })
    );
  }
  assert.ok(tokenNames?.some((token) => token.includes("comment.line.cheat")));
  assert.ok(tokenNames?.some((token) => token.includes("keyword.operator")));
  assert.ok(tokenNames?.some((token) => token.includes("entity.name.tag.cheat")));
  assert.ok(
    tokenNames?.some((token) => token.includes("entity.name.class.cheat"))
  );
  assert.ok(
    tokenNames?.some((token) =>
      token.includes("variable.other.attribute-name.cheat")
    )
  );
  assert.ok(tokenNames?.some((token) => token.includes("string.unquoted.cheat")));
  const element = grammar.repository.element;
  assert.equal(
    element.endCaptures["1"].name,
    "keyword.operator.cheat.element-delimiter"
  );
  assert.ok(
    element.patterns.some(
      ({ captures }) =>
        captures?.["1"]?.name === "keyword.operator.cheat.class-separator"
    )
  );
  assert.ok(
    grammar.repository.attributeLine.patterns.some(
      ({ match, captures }) =>
        match === "(=)" &&
        captures?.["1"]?.name === "keyword.operator.cheat"
    )
  );

  const preview = await readFile(
    fsPath.join(extensionRoot, "static", "scientific-paper-preview.svg"),
    "utf8"
  );
  const paperStyles = await readFile(
    fsPath.join(examplesRoot, "scientific-paper.css"),
    "utf8"
  );
  assert.match(paperStyles, /\.scientific-paper p\s*\{[^}]*text-align:\s*justify;/);
  assert.match(paperStyles, /\.abstract p\s*\{[^}]*text-align:\s*justify;/);
  assert.match(preview, /\.code-comment\s*\{\s*fill:\s*#6A995580;/);
  assert.match(preview, /\.code-attribute\s*\{\s*fill:\s*#9CDCFEB3;/);
  assert.match(preview, /\.code-operator-strong\s*\{\s*fill:\s*#F09402FF;/);
  assert.match(preview, /#: HTML head setup skipped \(inline excerpt\)/);
  assert.match(preview, /class="code-line-number">\.\.\.<\/text>/);
  assert.doesNotMatch(preview, /class="code-comment">\.\.\.<\/text>/);
  assert.match(
    preview,
    /y="578"[^>]*><tspan class="code-marker">#<\/tspan><tspan class="code-tag">p<\/tspan><tspan class="code-operator-strong">:<\/tspan><\/text>\s*<text x="24" y="604" class="code-line-number">51<\/text><text x="172" y="604" class="code-text">This note illustrates the local convergence of Newton's method for<\/text>\s*<text x="24" y="630" class="code-line-number">52<\/text><text x="172" y="630" class="code-text">computing the square root of two\. Starting\.\.\.<\/text>/
  );
  assert.doesNotMatch(preview, /class="editor-guide"/);
  assert.equal(
    (preview.match(/<line[^>]*class="editor-gutter-border"/g) || []).length,
    1
  );
  assert.match(preview, /<rect x="0" y="70" width="720" height="690"/);
  assert.match(preview, /<rect x="752" y="70" width="656" height="690"/);
  assert.match(preview, /font-family="'STIX Two Text'/);
  assert.doesNotMatch(preview, /font-family="system-ui, sans-serif"/);
  assert.doesNotMatch(paperStyles, /\.eyebrow\s*\{[^}]*font-family:\s*system-ui/);
  assert.match(preview, /x="1080" y="195" text-anchor="middle"/);
  assert.match(preview, /<svg[^>]*x="800" y="638" width="560"/);
  assert.match(preview, /data-mml-node="mfrac"/);
  assert.ok(
    preview.includes(
      String.raw`data-latex="x_{k+1} = x_k - \frac{f(x_k)}{f'(x_k)}`
    )
  );
});
