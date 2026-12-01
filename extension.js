/**
 * Match a Cheat element header and capture its indentation, selector text, and
 * child-content marker. The expression intentionally excludes plain-text lines.
 */
const ELEMENT_PATTERN =
  /^([ \t]*)(#[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z_][A-Za-z0-9_-]*)*)(:|[ \t]*)(?:[ \t].*)?$/;

/**
 * Match the tag and class tokens inside a validated Cheat element header.
 */
const ELEMENT_TOKEN_PATTERN =
  /#([A-Za-z][A-Za-z0-9-]*)|\.([A-Za-z_][A-Za-z0-9_-]*)/g;

/**
 * Match a CSS stylesheet reference written as a Cheat href attribute.
 */
const CSS_HREF_PATTERN =
  /^[ \t]*\|href[ \t]*=[ \t]*(?:"([^"]+)"|'([^']+)'|([^\s:"'=<>`|]+))/i;

/**
 * Calculate the visual indentation column of a source line.
 *
 * Tabs advance to the next four-column stop, matching the Cheat parser and the
 * extension's language-specific editor defaults.
 *
 * @param {string} line Source line whose leading whitespace is measured.
 * @returns {number} Visual column of the first non-whitespace character.
 */
function indentationWidth(line) {
  let width = 0;
  for (const character of line) {
    if (character === " ") {
      width += 1;
    } else if (character === "\t") {
      width += 4 - (width % 4);
    } else {
      break;
    }
  }
  return width;
}

/**
 * Build a nested VS Code outline from Cheat element declarations.
 *
 * Only lines that match an element header become symbols. Plain-text content,
 * comments, and attributes are excluded so Sticky Scroll can use the outline
 * without pinning document text.
 *
 * @param {vscode.TextDocument} document Cheat document to inspect.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.DocumentSymbol[]} Top-level symbols with nested elements.
 */
function createDocumentSymbols(document, vscode) {
  const lines = document.getText().split(/\r?\n/);
  const entries = [];

  for (let lineNumber = 0; lineNumber < lines.length; lineNumber += 1) {
    const line = lines[lineNumber];
    const match = ELEMENT_PATTERN.exec(line);
    if (!match) {
      continue;
    }

    const indent = indentationWidth(match[1]);
    const headerStart = match[1].length;
    const headerEnd = headerStart + match[2].length;
    const symbol = new vscode.DocumentSymbol(
      match[2],
      "",
      vscode.SymbolKind.Struct,
      new vscode.Range(lineNumber, 0, lineNumber, line.length),
      new vscode.Range(lineNumber, headerStart, lineNumber, headerEnd)
    );

    entries.push({
      indent,
      lineNumber,
      opensChildren: match[3] === ":",
      symbol,
    });
  }

  const roots = [];
  const stack = [];

  for (const entry of entries) {
    while (stack.length > 0 && stack[stack.length - 1].indent >= entry.indent) {
      stack.pop();
    }

    if (stack.length > 0) {
      stack[stack.length - 1].symbol.children.push(entry.symbol);
    } else {
      roots.push(entry.symbol);
    }

    if (entry.opensChildren) {
      stack.push(entry);
    }
  }

  for (const entry of entries) {
    let endLine = entry.lineNumber;

    for (let lineNumber = entry.lineNumber + 1; lineNumber < lines.length; lineNumber += 1) {
      const line = lines[lineNumber];
      if (line.trim().length === 0) {
        continue;
      }

      const isAttribute = /^[ \t]*\|/.test(line);
      if (!isAttribute && indentationWidth(line) <= entry.indent) {
        break;
      }

      endLine = lineNumber;
    }

    entry.symbol.range = new vscode.Range(
      entry.lineNumber,
      0,
      endLine,
      lines[endLine].length
    );
  }

  return roots;
}

/**
 * Identify the tag or class under the cursor in an element declaration.
 *
 * @param {vscode.TextDocument} document Cheat document containing the cursor.
 * @param {vscode.Position} position Cursor position to inspect.
 * @returns {{kind: "tag"|"class", name: string}|undefined} Selector component,
 *   or undefined when the cursor is not on a tag or class name.
 */
function getSelectorAtPosition(document, position) {
  const line = document.lineAt(position.line).text;
  const elementMatch = ELEMENT_PATTERN.exec(line);
  if (!elementMatch) {
    return undefined;
  }

  const headerStart = elementMatch[1].length;
  const header = elementMatch[2];
  let tokenMatch;
  ELEMENT_TOKEN_PATTERN.lastIndex = 0;

  while ((tokenMatch = ELEMENT_TOKEN_PATTERN.exec(header)) !== null) {
    const tokenStart = headerStart + tokenMatch.index;
    const nameStart = tokenStart + 1;
    const nameEnd = tokenStart + tokenMatch[0].length;

    if (position.character < nameStart || position.character >= nameEnd) {
      continue;
    }

    return tokenMatch[1]
      ? { kind: "tag", name: tokenMatch[1] }
      : { kind: "class", name: tokenMatch[2] };
  }

  return undefined;
}

/**
 * Blank CSS comments while preserving every source offset and newline.
 *
 * Keeping offsets stable allows selector locations to map back to the original
 * stylesheet after comments are ignored during rule scanning.
 *
 * @param {string} text Original stylesheet contents.
 * @returns {string} CSS text with comment characters replaced by spaces.
 */
function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\r\n]/g, " ")
  );
}

/**
 * Find selector preludes for ordinary CSS rules.
 *
 * This lightweight scanner skips comments and quoted strings and returns the
 * selector text and its source offset. It is not a full CSS parser; nested
 * at-rules are traversed by scanning their inner blocks.
 *
 * @param {string} text CSS stylesheet source.
 * @returns {{selector: string, offset: number}[]} Selector rules and offsets.
 */
function findCssRules(text) {
  const source = stripCssComments(text);
  const rules = [];
  let boundary = 0;
  let quote;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];

    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === "\"" || character === "'") {
      quote = character;
    } else if (character === ";" || character === "}") {
      boundary = index + 1;
    } else if (character === "{") {
      const prelude = source.slice(boundary, index);
      const selector = prelude.trim();
      if (selector && !selector.startsWith("@")) {
        rules.push({
          selector,
          offset: boundary + prelude.search(/\S/),
        });
      }
      boundary = index + 1;
    }
  }

  return rules;
}

/**
 * Escape a literal string for safe insertion into a regular expression.
 *
 * @param {string} value Literal text to escape.
 * @returns {string} Regular-expression-safe representation of the input.
 */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Locate an exact tag or class selector component in a CSS selector list.
 *
 * Matching boundaries prevent a tag such as `p` from resolving to `picture`
 * and a class such as `card` from resolving to `card-large`.
 *
 * @param {string} selector CSS selector prelude to search.
 * @param {{kind: "tag"|"class", name: string}} target Cheat tag or class.
 * @returns {number} Character offset of the selector name, or -1 if absent.
 */
function findSelectorOffset(selector, target) {
  const name = escapeRegExp(target.name);
  const expression =
    target.kind === "class"
      ? new RegExp(`(^|[^A-Za-z0-9_-])(\\.)${name}(?![A-Za-z0-9_-])`)
      : new RegExp(
          `(^|[\\s>+~,(|])(${name})(?=$|[\\s>+~.#:[,)|])`,
          "i"
        );
  const match = expression.exec(selector);

  if (!match) {
    return -1;
  }

  return match.index + match[1].length + (target.kind === "class" ? 1 : 0);
}

/**
 * Convert a UTF-16 string offset into a VS Code document position.
 *
 * VS Code positions and JavaScript string indexes both use UTF-16 code units,
 * so the resulting character offset is compatible with the editor API.
 *
 * @param {string} text Full source text containing the offset.
 * @param {number} offset Zero-based UTF-16 offset in the source.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.Position} Zero-based line and character position.
 */
function positionAt(text, offset, vscode) {
  const prefix = text.slice(0, offset);
  const line = prefix.split(/\r\n|\r|\n/).length - 1;
  const lineStart = Math.max(prefix.lastIndexOf("\n"), prefix.lastIndexOf("\r")) + 1;
  return new vscode.Position(line, offset - lineStart);
}

/**
 * Normalize a file URI path for case-insensitive path comparisons.
 *
 * @param {vscode.Uri} uri File URI to normalize.
 * @returns {string} Lower-case path with trailing slashes removed.
 */
function uriPath(uri) {
  return uri.path.replace(/\/+$/, "").toLowerCase();
}

/**
 * Resolve relative CSS files referenced by Cheat href attributes.
 *
 * Remote URLs and non-CSS resources are intentionally ignored. Workspace-root
 * absolute paths are resolved against each configured workspace folder.
 *
 * @param {vscode.TextDocument} document Cheat document to inspect.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.Uri[]} Candidate local stylesheet URIs in source order.
 */
function getStylesheetReferences(document, vscode) {
  const references = [];

  for (const line of document.getText().split(/\r?\n/)) {
    const match = CSS_HREF_PATTERN.exec(line);
    if (!match) {
      continue;
    }

    const href = (match[1] || match[2] || match[3]).split(/[?#]/, 1)[0];
    if (!/\.css$/i.test(href) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
      continue;
    }

    if (href.startsWith("/")) {
      for (const folder of vscode.workspace.workspaceFolders || []) {
        references.push(vscode.Uri.joinPath(folder.uri, href.slice(1)));
      }
    } else {
      references.push(vscode.Uri.joinPath(document.uri, "..", href));
    }
  }

  return references;
}

/**
 * Prioritize linked stylesheets, then siblings and other workspace CSS files.
 *
 * @param {vscode.TextDocument} document Source Cheat document.
 * @param {vscode.Uri[]} stylesheets CSS files found in the workspace.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.Uri[][]} Non-empty stylesheet groups in search priority.
 */
function orderStylesheets(document, stylesheets, vscode) {
  const paths = new Set(stylesheets.map(uriPath));
  const linked = getStylesheetReferences(document, vscode)
    .filter((uri) => paths.has(uriPath(uri)));
  const documentFolder = uriPath(vscode.Uri.joinPath(document.uri, ".."));
  const siblingPath = uriPath(
    document.uri.with({
      path: document.uri.path.replace(/\.cheat$/i, ".css"),
    })
  );
  const sibling = stylesheets.filter((uri) => uriPath(uri) === siblingPath);
  const linkedPaths = new Set(linked.map(uriPath));
  const siblingPaths = new Set(sibling.map(uriPath));
  const rest = stylesheets.filter(
    (uri) => !linkedPaths.has(uriPath(uri)) && !siblingPaths.has(uriPath(uri))
  );

  return [
    linked,
    sibling,
    rest.filter((uri) => uriPath(uri).startsWith(`${documentFolder}/`)),
    rest.filter((uri) => !uriPath(uri).startsWith(`${documentFolder}/`)),
  ].filter((group) => group.length > 0);
}

/**
 * Return locations where a CSS stylesheet defines the requested selector.
 *
 * @param {string} text Contents of one stylesheet.
 * @param {{kind: "tag"|"class", name: string}} target Selector to resolve.
 * @param {vscode.Uri} uri URI of the stylesheet being searched.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.Location[]} Matching selector-name locations.
 */
function findDefinitionsInStylesheet(text, target, uri, vscode) {
  const locations = [];

  for (const rule of findCssRules(text)) {
    const matchOffset = findSelectorOffset(rule.selector, target);
    if (matchOffset < 0) {
      continue;
    }

    locations.push(
      new vscode.Location(
        uri,
        positionAt(text, rule.offset + matchOffset, vscode)
      )
    );
  }

  return locations;
}

/**
 * Create the definition provider for Cheat tags and classes.
 *
 * The provider searches CSS files inside the active workspace, prioritizing
 * stylesheets linked from the Cheat document. Cancellation is honored between
 * file reads, and I/O errors are allowed to surface to VS Code.
 *
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.DefinitionProvider} Provider for CSS selector definitions.
 */
function createDefinitionProvider(vscode) {
  return {
    /**
     * Resolve the tag or class at a cursor position to matching CSS selectors.
     *
     * @param {vscode.TextDocument} document Active Cheat document.
     * @param {vscode.Position} position Cursor position in the document.
     * @param {vscode.CancellationToken} token Cancellation state for the request.
     * @returns {Promise<vscode.Location[]|undefined>} CSS definitions, or
     *   undefined when the cursor is not on a selector or no CSS match exists.
     */
    async provideDefinition(document, position, token) {
      const target = getSelectorAtPosition(document, position);
      if (!target) {
        return undefined;
      }

      const stylesheets = await vscode.workspace.findFiles(
        "**/*.css",
        "**/{node_modules,.git}/**",
        undefined,
        token
      );

      for (const group of orderStylesheets(document, stylesheets, vscode)) {
        const definitions = [];

        for (const uri of group) {
          if (token.isCancellationRequested) {
            return undefined;
          }

          const contents = Buffer.from(
            await vscode.workspace.fs.readFile(uri)
          ).toString("utf8");
          definitions.push(
            ...findDefinitionsInStylesheet(contents, target, uri, vscode)
          );
        }

        if (definitions.length > 0) {
          return definitions;
        }
      }

      return undefined;
    },
  };
}

/**
 * Register Cheat outline and CSS definition providers with VS Code.
 *
 * @param {vscode.ExtensionContext} context Extension lifecycle context.
 * @returns {void}
 * @throws {Error} Propagates registration errors from the VS Code API.
 */
function activate(context) {
  const vscode = require("vscode");
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider(
      { language: "cheat" },
      {
        provideDocumentSymbols(document) {
          return createDocumentSymbols(document, vscode);
        },
      }
    ),
    vscode.languages.registerDefinitionProvider(
      { language: "cheat" },
      createDefinitionProvider(vscode)
    )
  );
}

module.exports = { activate };
