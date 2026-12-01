const { getDefaultHTMLDataProvider } = require("vscode-html-languageservice");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const MATHJAX_SCRIPT_SOURCE =
  "https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-chtml.js";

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

const HTML_DATA_PROVIDER = getDefaultHTMLDataProvider();
const HTML_TAGS = new Map(
  HTML_DATA_PROVIDER.provideTags().map((tag) => [tag.name.toLowerCase(), tag])
);

const ELEMENT_ATTRIBUTE_PATTERN =
  /^([ \t]*)\|([A-Za-z_][A-Za-z0-9_-]*)(?:=(?:"(?:\\.|[^"\\])*"|[^\s:"'=<>`|]+))?:?[ \t]*$/;
const COMMENT_CONTINUATION_PATTERN = /^[ \t]*\|[ \t]+/;

/**
 * Match a CSS stylesheet reference written as a Cheat href attribute.
 */
const CSS_HREF_PATTERN =
  /^[ \t]*\|href[ \t]*=[ \t]*(?:"([^"]+)"|'([^']+)'|([^\s:"'=<>`|]+))/i;

/**
 * Create an editor diagnostic for one source line.
 *
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @param {number} line Zero-based source line.
 * @param {number} start Zero-based start column.
 * @param {number} end Zero-based end column.
 * @param {string} message Diagnostic message.
 * @param {number} severity VS Code diagnostic severity.
 * @returns {vscode.Diagnostic} Diagnostic with the Cheat source label.
 */
function createDiagnostic(vscode, line, start, end, message, severity) {
  const diagnostic = new vscode.Diagnostic(
    new vscode.Range(line, start, line, end),
    message,
    severity
  );
  diagnostic.source = "Cheat";
  return diagnostic;
}

/**
 * Find syntax errors and likely unknown HTML elements in a Cheat document.
 *
 * @param {vscode.TextDocument} document Cheat document to inspect.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.Diagnostic[]} Errors and warnings for the document.
 */
function createDiagnostics(document, vscode) {
  const lines = document.getText().split(/\r?\n/);
  const diagnostics = [];
  const indentationLevels = [0];
  const inlineElementIndents = [];
  let previousStatement;
  let attributeOwner;
  let previousComment = false;

  const checkIndentation = (indent, lineNumber, line) => {
    while (
      inlineElementIndents.length > 0 &&
      inlineElementIndents[inlineElementIndents.length - 1] >= indent
    ) {
      inlineElementIndents.pop();
    }

    if (inlineElementIndents.length > 0) {
      diagnostics.push(
        createDiagnostic(
          vscode,
          lineNumber,
          0,
          line.length,
          "Inline text and indented content are mutually exclusive. Use &#10; for an explicit line break.",
          vscode.DiagnosticSeverity.Error
        )
      );
    }

    if (!previousStatement) {
      if (indent > 0) {
        diagnostics.push(
          createDiagnostic(
            vscode,
            lineNumber,
            0,
            line.length,
            "Top-level statements cannot be indented.",
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    } else if (indent > previousStatement.indent) {
      if (!previousStatement.opensChildren) {
        diagnostics.push(
          createDiagnostic(
            vscode,
            lineNumber,
            0,
            line.length,
            "Indentation can only increase beneath an element ending with ':'.",
            vscode.DiagnosticSeverity.Error
          )
        );
      }
      if (!indentationLevels.includes(indent)) {
        indentationLevels.push(indent);
      }
    } else if (indent < previousStatement.indent) {
      if (!indentationLevels.includes(indent)) {
        diagnostics.push(
          createDiagnostic(
            vscode,
            lineNumber,
            0,
            line.length,
            "This dedent does not match an earlier indentation level.",
            vscode.DiagnosticSeverity.Error
          )
        );
      } else {
        while (
          indentationLevels.length > 1 &&
          indentationLevels[indentationLevels.length - 1] > indent
        ) {
          indentationLevels.pop();
        }
      }
    }
  };

  for (let lineNumber = 0; lineNumber < lines.length; lineNumber += 1) {
    const line = lines[lineNumber];
    if (line.trim().length === 0) {
      continue;
    }

    if (previousComment && COMMENT_CONTINUATION_PATTERN.test(line)) {
      continue;
    }
    previousComment = false;

    const indent = indentationWidth(line);
    const trimmed = line.slice(indent);
    if (trimmed.startsWith("#:")) {
      checkIndentation(indent, lineNumber, line);
      previousStatement = { indent, opensChildren: false };
      attributeOwner = undefined;
      previousComment = true;
      continue;
    }

    const elementMatch = ELEMENT_PATTERN.exec(line);
    if (elementMatch) {
      checkIndentation(indent, lineNumber, line);
      const tagMatch = /^#([A-Za-z][A-Za-z0-9-]*)/.exec(elementMatch[2]);
      const tag = tagMatch[1];
      const tagStart = indent + 1;
      if (!HTML_TAGS.has(tag.toLowerCase()) && !tag.includes("-")) {
        diagnostics.push(
          createDiagnostic(
            vscode,
            lineNumber,
            tagStart,
            tagStart + tag.length,
            `Unknown HTML element <${tag}>.`,
            vscode.DiagnosticSeverity.Warning
          )
        );
      }
      const opensChildren = elementMatch[3] === ":";
      const inlineBodyStart = indent + elementMatch[2].length + 1;
      const hasInlineBody =
        opensChildren && line.slice(inlineBodyStart).trim().length > 0;
      if (hasInlineBody) {
        inlineElementIndents.push(indent);
      }
      previousStatement = { indent, opensChildren };
      attributeOwner = {
        indent,
        attributes: new Set(),
      };
      continue;
    }

    if (trimmed.startsWith("#")) {
      diagnostics.push(
        createDiagnostic(
          vscode,
          lineNumber,
          indent,
          line.length,
          "Invalid element declaration. Expected #tag[.class][: content].",
          vscode.DiagnosticSeverity.Error
        )
      );
      previousStatement = { indent, opensChildren: false };
      attributeOwner = undefined;
      continue;
    }

    const attributeMatch = ELEMENT_ATTRIBUTE_PATTERN.exec(line);
    if (attributeMatch) {
      const attributeIndent = indentationWidth(attributeMatch[1]);
      const name = attributeMatch[2];
      const nameStart = attributeIndent + 1;
      if (!attributeOwner || attributeOwner.indent !== attributeIndent) {
        diagnostics.push(
          createDiagnostic(
            vscode,
            lineNumber,
            attributeIndent,
            line.length,
            "An attribute must follow an element declaration at the same indentation.",
            vscode.DiagnosticSeverity.Error
          )
        );
      } else if (name.toLowerCase() !== "class") {
        if (attributeOwner.attributes.has(name.toLowerCase())) {
          diagnostics.push(
            createDiagnostic(
              vscode,
              lineNumber,
              nameStart,
              nameStart + name.length,
              `Duplicate attribute '${name}'.`,
              vscode.DiagnosticSeverity.Warning
            )
          );
        }
        attributeOwner.attributes.add(name.toLowerCase());
      }
      continue;
    }

    if (trimmed.startsWith("|")) {
      diagnostics.push(
        createDiagnostic(
          vscode,
          lineNumber,
          indent,
          line.length,
          "Invalid attribute. Expected |name, |name=\"value\", or |name=value.",
          vscode.DiagnosticSeverity.Error
        )
      );
      continue;
    }

    checkIndentation(indent, lineNumber, line);
    previousStatement = { indent, opensChildren: false };
    attributeOwner = undefined;
  }

  return diagnostics;
}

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
 * Only lines that match an element header become symbols. Inline text is
 * appended to the symbol name; standalone text, comments, and attributes are
 * excluded from the outline.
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
    const inlineText =
      match[3] === ":" ? line.slice(headerEnd + 1).trim() : "";
    const inlinePreview =
      inlineText.length > 80 ? `${inlineText.slice(0, 80)}...` : inlineText;
    const symbol = new vscode.DocumentSymbol(
      inlinePreview ? `${match[2]}: ${inlinePreview}` : match[2],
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
 * Convert HTML data-provider descriptions and references to Markdown.
 *
 * @param {object} item HTML tag, attribute, or value data.
 * @returns {string|undefined} Documentation text, if available.
 */
function getHTMLDocumentation(item) {
  const description =
    typeof item.description === "string"
      ? item.description
      : item.description?.value;
  const references = (item.references || []).map(
    (reference) => `[${reference.name}](${reference.url})`
  );
  return [description, references.join(" | ")].filter(Boolean).join("\n\n") || undefined;
}

/**
 * Find the tag whose declaration owns an attribute line.
 *
 * @param {vscode.TextDocument} document Cheat document being inspected.
 * @param {number} lineNumber Attribute line number.
 * @param {number} indent Visual indentation of the attribute.
 * @returns {string} Owning tag name, or an empty string when unavailable.
 */
function getAttributeTag(document, lineNumber, indent) {
  for (let index = lineNumber - 1; index >= 0; index -= 1) {
    const line = document.lineAt(index).text;
    if (line.trim().length === 0) {
      continue;
    }

    const previousAttribute = ELEMENT_ATTRIBUTE_PATTERN.exec(line);
    if (
      previousAttribute &&
      indentationWidth(previousAttribute[1]) === indent
    ) {
      continue;
    }

    const element = ELEMENT_PATTERN.exec(line);
    if (element && indentationWidth(element[1]) === indent) {
      const tag = /^#([A-Za-z][A-Za-z0-9-]*)/.exec(element[2]);
      return tag ? tag[1] : "";
    }
    break;
  }
  return "";
}

/**
 * Identify an attribute name or value under the cursor.
 *
 * @param {vscode.TextDocument} document Cheat document being inspected.
 * @param {vscode.Position} position Cursor position.
 * @returns {{name: string, tag: string, kind: "attribute"|"value"}|undefined}
 *   Attribute context under the cursor.
 */
function getAttributeAtPosition(document, position) {
  const line = document.lineAt(position.line).text;
  const match = /^([ \t]*)\|([A-Za-z_][A-Za-z0-9_-]*)/.exec(line);
  if (!match) {
    return undefined;
  }

  const name = match[2];
  const nameStart = match[1].length + 1;
  const nameEnd = nameStart + name.length;
  const tag = getAttributeTag(
    document,
    position.line,
    indentationWidth(match[1])
  );
  if (position.character >= nameStart && position.character < nameEnd) {
    return { name, tag, kind: "attribute" };
  }

  const equals = line.indexOf("=", nameEnd);
  if (equals < 0) {
    return undefined;
  }
  let valueStart = equals + 1;
  let valueEnd = valueStart;
  if (line[valueStart] === '"') {
    valueStart += 1;
    valueEnd = line.indexOf('"', valueStart);
    if (valueEnd < 0) {
      valueEnd = line.length;
    }
  } else {
    while (
      valueEnd < line.length &&
      !/[\s:]/.test(line[valueEnd])
    ) {
      valueEnd += 1;
    }
  }

  if (position.character >= valueStart && position.character <= valueEnd) {
    return {
      name: line.slice(valueStart, valueEnd),
      tag,
      kind: "value",
    };
  }
  return undefined;
}

/**
 * Find one HTML attribute or value entry by name.
 *
 * @param {object[]} entries HTML data-provider entries.
 * @param {string} name Entry name to find.
 * @returns {object|undefined} Matching entry, if present.
 */
function findHTMLDataEntry(entries, name) {
  return entries.find(
    (entry) => entry.name.toLowerCase() === name.toLowerCase()
  );
}

/**
 * Create hover information from the default HTML data provider.
 *
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.HoverProvider} Hover provider for HTML tags and attributes.
 */
function createHoverProvider(vscode) {
  return {
    /**
     * Show HTML reference documentation under the cursor.
     *
     * @param {vscode.TextDocument} document Cheat document being inspected.
     * @param {vscode.Position} position Cursor position.
     * @returns {vscode.Hover|undefined} HTML documentation, if available.
     */
    provideHover(document, position) {
      const target = getSelectorAtPosition(document, position);
      if (target && target.kind === "tag") {
        const tagData = HTML_TAGS.get(target.name.toLowerCase());
        const documentation = tagData && getHTMLDocumentation(tagData);
        if (documentation) {
          return new vscode.Hover(new vscode.MarkdownString(documentation));
        }
      }

      const attribute = getAttributeAtPosition(document, position);
      if (!attribute) {
        return undefined;
      }

      const entries =
        attribute.kind === "attribute"
          ? HTML_DATA_PROVIDER.provideAttributes(attribute.tag)
          : HTML_DATA_PROVIDER.provideValues(attribute.tag, attribute.name);
      const data = findHTMLDataEntry(entries, attribute.name);
      const documentation = data && getHTMLDocumentation(data);
      return documentation
        ? new vscode.Hover(new vscode.MarkdownString(documentation))
        : undefined;
    },
  };
}

/**
 * Create static, context-aware completions for Cheat source.
 *
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @returns {vscode.CompletionItemProvider} Tag, attribute, and value suggestions.
 */
function createCompletionProvider(vscode) {
  const createItems = (entries, kind, fallback) =>
    entries.map((entry) => {
      const item = new vscode.CompletionItem(entry.name, kind);
      item.insertText = entry.name;
      item.documentation = new vscode.MarkdownString(
        getHTMLDocumentation(entry) || fallback
      );
      return item;
    });

  return {
    /**
     * Suggest HTML tags, attributes, or common attribute values.
     *
     * @param {vscode.TextDocument} document Cheat document being edited.
     * @param {vscode.Position} position Cursor position.
     * @returns {vscode.CompletionItem[]} Matching suggestions.
     */
    provideCompletionItems(document, position) {
      const line = document.lineAt(position.line).text;
      const prefix = line.slice(0, position.character);
      if (/^[ \t]*#(?:[A-Za-z][A-Za-z0-9-]*)?$/.test(prefix)) {
        return createItems(
          HTML_DATA_PROVIDER.provideTags(),
          vscode.CompletionItemKind.Keyword,
          "HTML element"
        );
      }

      const attributeValueMatch =
        /^[ \t]*\|([A-Za-z_][A-Za-z0-9_-]*)=(?:"[^"]*|[^\s"]*)$/.exec(prefix);
      if (attributeValueMatch) {
        const attribute = /^[ \t]*\|([A-Za-z_][A-Za-z0-9_-]*)/.exec(prefix)[1];
        const tag = getAttributeTag(
          document,
          position.line,
          indentationWidth(line)
        );
        return createItems(
          HTML_DATA_PROVIDER.provideValues(tag, attribute),
          vscode.CompletionItemKind.Value,
          `Common values for the ${attribute} attribute`
        );
      }

      if (/^[ \t]*\|(?:[A-Za-z_][A-Za-z0-9_-]*)?$/.test(prefix)) {
        const tag = getAttributeTag(
          document,
          position.line,
          indentationWidth(line)
        );
        return createItems(
          HTML_DATA_PROVIDER.provideAttributes(tag),
          vscode.CompletionItemKind.Property,
          `Attribute supported by ${tag || "HTML"}`
        );
      }

      return [];
    },
  };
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
 * Convert Cheat source to HTML with the project's Python renderer.
 *
 * @param {string} source Cheat source document.
 * @param {string} extensionPath Absolute path to the extension.
 * @param {string} pythonPath Executable used to run the Python renderer.
 * @returns {Promise<string>} Rendered HTML.
 * @throws {Error} If Python or the Cheat rendering dependencies are unavailable,
 *   or if the source cannot be parsed and rendered.
 */
function renderCheatToHtml(source, extensionPath, pythonPath) {
  return new Promise((resolve, reject) => {
    const localPythonSource = path.resolve(
      extensionPath,
      "..",
      "python-lib",
      "src"
    );
    const env = { ...process.env };

    if (fs.existsSync(path.join(localPythonSource, "cheat", "__init__.py"))) {
      const pythonPathKey = Object.keys(env).find(
        (key) => key.toLowerCase() === "pythonpath"
      );
      const currentPythonPath = pythonPathKey ? env[pythonPathKey] : undefined;
      env[pythonPathKey || "PYTHONPATH"] = [localPythonSource, currentPythonPath]
        .filter(Boolean)
        .join(path.delimiter);
    }

    const childProcess = spawn(
      pythonPath,
      [
        "-c",
        "import sys; from cheat.html import to_html; sys.stdout.write(to_html(sys.stdin.read()))",
      ],
      { cwd: extensionPath, env, windowsHide: true }
    );
    let output = "";
    let errors = "";

    childProcess.stdout.setEncoding("utf8");
    childProcess.stderr.setEncoding("utf8");
    childProcess.stdout.on("data", (chunk) => {
      output += chunk;
    });
    childProcess.stderr.on("data", (chunk) => {
      errors += chunk;
    });
    childProcess.on("error", reject);
    childProcess.stdin.on("error", reject);
    childProcess.on("close", (code) => {
      if (code === 0) {
        resolve(output);
      } else {
        reject(
          new Error(
            errors.trim() ||
              `Python renderer exited with code ${code}.`
          )
        );
      }
    });
    childProcess.stdin.end(source, "utf8");
  });
}

/**
 * Escape text for insertion into a webview HTML attribute or text node.
 *
 * @param {string} value Text to escape.
 * @returns {string} HTML-escaped text.
 */
function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Add a base URL, inline CSS, and explicit local stylesheet links.
 *
 * @param {string} html Rendered HTML document or fragment.
 * @param {string} baseUrl Webview URL for the source directory.
 * @param {string[]} stylesheetContents Source contents of linked stylesheets.
 * @param {string[]} stylesheetUrls Webview URLs for local CSS resources.
 * @returns {string} HTML with a base element in its head.
 */
function addPreviewResources(
  html,
  baseUrl,
  stylesheetContents,
  stylesheetUrls
) {
  const base = `<base href="${escapeHtml(baseUrl)}">`;
  const inlineStyles = stylesheetContents
    .map((css) => `<style>${css.replace(/</g, "\\3C ")}</style>`)
    .join("");
  const stylesheets = stylesheetUrls
    .map(
      (url) =>
        `<link rel="stylesheet" href="${escapeHtml(url)}">`
    )
    .join("");
  const resources = `${base}${inlineStyles}${stylesheets}`;
  const head = /<head(?:\s[^>]*)?>/i;
  if (head.test(html)) {
    return html.replace(head, (match) => `${match}${resources}`);
  }
  return `<head>${resources}</head>${html}`;
}

/**
 * Build the rendered/source webview for a Cheat document.
 *
 * @param {vscode.Webview} webview Preview panel webview.
 * @param {string} html Rendered HTML document.
 * @param {string} baseUrl Webview URL for the source directory.
 * @param {string[]} stylesheetContents Source contents of linked stylesheets.
 * @param {string[]} stylesheetUrls Webview URLs for linked local stylesheets.
 * @param {string} nonce Nonce for the webview's toggle script.
 * @param {string} cspSource Webview resource source for the CSP.
 * @returns {string} Complete webview HTML.
 */
function createPreviewHtml(
  webview,
  html,
  baseUrl,
  stylesheetContents,
  stylesheetUrls,
  nonce,
  cspSource
) {
  const previewDocument = addPreviewResources(
    html,
    baseUrl,
    stylesheetContents,
    stylesheetUrls
  );
  const encodedHtml = JSON.stringify(previewDocument).replace(/</g, "\\u003c");
  const escapedSource = escapeHtml(html);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'self'; img-src ${cspSource} https: data:; style-src ${cspSource} 'unsafe-inline' https:; font-src ${cspSource} https: data:; script-src 'nonce-${nonce}' ${MATHJAX_SCRIPT_SOURCE}">
  <title>HTML Preview</title>
  <style nonce="${nonce}">
    body { margin: 0; color: var(--vscode-editor-foreground); background: var(--vscode-editor-background); font-family: var(--vscode-font-family); }
    button { position: fixed; z-index: 1; top: 8px; right: 12px; padding: 3px 6px; color: var(--vscode-descriptionForeground); background: var(--vscode-editor-background); border: 1px solid var(--vscode-panel-border); border-radius: 3px; cursor: pointer; font: inherit; font-size: 11px; opacity: 0.35; transition: opacity 120ms ease; }
    button:hover, button:focus-visible { opacity: 1; }
    iframe { display: block; width: 100%; min-height: 100vh; border: 0; background: white; }
    pre { overflow: auto; min-height: 100vh; box-sizing: border-box; margin: 0; padding: 44px 16px 16px; color: var(--vscode-editor-foreground); background: var(--vscode-textCodeBlock-background); }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <button id="toggle" type="button" title="Show HTML source" aria-label="Show HTML source" aria-pressed="false">Code</button>
  <iframe id="rendered" title="Rendered HTML preview"></iframe>
  <pre id="source" hidden><code>${escapedSource}</code></pre>
  <script nonce="${nonce}">
    const rendered = document.getElementById("rendered");
    const source = document.getElementById("source");
    const toggle = document.getElementById("toggle");
    rendered.srcdoc = ${encodedHtml};
    toggle.addEventListener("click", () => {
      const showSource = rendered.hidden === false;
      rendered.hidden = showSource;
      source.hidden = !showSource;
      toggle.textContent = showSource ? "Preview" : "Code";
      toggle.title = showSource ? "Show rendered HTML" : "Show HTML source";
      toggle.setAttribute("aria-label", toggle.title);
      toggle.setAttribute("aria-pressed", String(showSource));
    });
  </script>
</body>
</html>`;
}

/**
 * Load rendered HTML and its linked local stylesheet resources.
 *
 * @param {vscode.TextDocument} document Cheat document to render.
 * @param {typeof import("vscode")} vscode VS Code API module.
 * @param {string} extensionPath Absolute path to the extension.
 * @returns {Promise<object>} Rendered content and its allowed resource roots.
 */
async function loadPreviewData(document, vscode, extensionPath) {
  const pythonPath = vscode.workspace
    .getConfiguration("cheat")
    .get("pythonPath", "python");
  const html = await renderCheatToHtml(
    document.getText(),
    extensionPath,
    pythonPath
  );
  const stylesheetUris = getStylesheetReferences(document, vscode);
  const stylesheetContents = await Promise.all(
    stylesheetUris.map(async (uri) =>
      Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8")
    )
  );
  const sourceDirectory =
    document.uri.scheme === "file"
      ? vscode.Uri.file(path.dirname(document.uri.fsPath))
      : vscode.workspace.workspaceFolders?.[0]?.uri ||
        vscode.Uri.file(extensionPath);
  const workspaceRoots = (vscode.workspace.workspaceFolders || []).map(
    (folder) => folder.uri
  );
  const stylesheetRoots = stylesheetUris
    .filter((uri) => uri.scheme === "file")
    .map((uri) => vscode.Uri.file(path.dirname(uri.fsPath)));

  return {
    html,
    sourceDirectory,
    stylesheetUris,
    stylesheetContents,
    localResourceRoots: [
      sourceDirectory,
      ...stylesheetRoots,
      ...workspaceRoots,
    ],
  };
}

/**
 * Render preview data into a webview using its resource URLs and CSP source.
 *
 * @param {vscode.Webview} webview Preview panel webview.
 * @param {object} preview Loaded Cheat HTML and stylesheet data.
 * @returns {void}
 */
function updatePreviewWebview(webview, preview) {
  const nonce = require("node:crypto").randomBytes(16).toString("base64");
  const baseUrl = `${webview
    .asWebviewUri(preview.sourceDirectory)
    .toString()
    .replace(/\/$/, "")}/`;
  const stylesheetUrls = preview.stylesheetUris.map((uri) =>
    webview.asWebviewUri(uri).toString()
  );

  webview.html = createPreviewHtml(
    webview,
    preview.html,
    baseUrl,
    preview.stylesheetContents,
    stylesheetUrls,
    nonce,
    webview.cspSource
  );
}

/**
 * Register Cheat diagnostics, completions, hovers, outline, and definitions.
 *
 * @param {vscode.ExtensionContext} context Extension lifecycle context.
 * @returns {void}
 * @throws {Error} Propagates registration errors from the VS Code API.
 */
function activate(context) {
  const vscode = require("vscode");
  const diagnostics = vscode.languages.createDiagnosticCollection("cheat");
  let previewPanel;
  let previewDocument;
  let previewGeneration = 0;

  const renderPreview = async (document, createIfMissing, revealExisting) => {
    const sameDocument =
      previewPanel &&
      previewDocument?.uri.toString() === document.uri.toString();
    if (!sameDocument && !createIfMissing) {
      return;
    }

    const generation = ++previewGeneration;
    const preview = await loadPreviewData(
      document,
      vscode,
      context.extensionPath
    );
    if (generation !== previewGeneration) {
      return;
    }

    if (sameDocument) {
      updatePreviewWebview(previewPanel.webview, preview);
      previewDocument = document;
      if (revealExisting) {
        previewPanel.reveal(vscode.ViewColumn.Beside);
      }
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "cheatHtmlPreview",
      "HTML Preview",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        localResourceRoots: preview.localResourceRoots,
      }
    );
    const previousPanel = previewPanel;
    previewPanel = panel;
    previewDocument = document;
    panel.onDidDispose(() => {
      if (previewPanel === panel) {
        previewPanel = undefined;
        previewDocument = undefined;
        previewGeneration += 1;
      }
    });
    updatePreviewWebview(panel.webview, preview);
    context.subscriptions.push(panel);
    previousPanel?.dispose();
  };

  const showPreviewError = async (error) => {
    await vscode.window.showErrorMessage(
      `Unable to preview Cheat as HTML. Ensure the Cheat Python package is installed in the selected Python environment. ${error.message}`
    );
  };

  const previewCommand = vscode.commands.registerCommand(
    "cheat.previewHtml",
    async () => {
      const document = vscode.window.activeTextEditor?.document;
      if (!document || document.languageId !== "cheat") {
        await vscode.window.showInformationMessage(
          "Open a Cheat document to preview its HTML."
        );
        return;
      }

      try {
        await renderPreview(document, true, true);
      } catch (error) {
        await showPreviewError(error);
      }
    }
  );
  const refreshPreviewCommand = vscode.commands.registerCommand(
    "cheat.refreshHtmlPreview",
    async () => {
      if (!previewPanel || !previewDocument) {
        await vscode.window.showInformationMessage(
          "Open an HTML preview before refreshing it."
        );
        return;
      }

      try {
        await renderPreview(previewDocument, false);
      } catch (error) {
        await showPreviewError(error);
      }
    }
  );
  const updateDiagnostics = (document) => {
    if (document.languageId === "cheat") {
      diagnostics.set(document.uri, createDiagnostics(document, vscode));
    }
  };

  context.subscriptions.push(
    diagnostics,
    previewCommand,
    refreshPreviewCommand,
    vscode.workspace.onDidSaveTextDocument(async (document) => {
      if (
        previewDocument &&
        previewDocument.uri.toString() === document.uri.toString()
      ) {
        try {
          await renderPreview(document, false);
        } catch (error) {
          await showPreviewError(error);
        }
      }
    }),
    vscode.workspace.onDidOpenTextDocument(updateDiagnostics),
    vscode.workspace.onDidChangeTextDocument((event) =>
      updateDiagnostics(event.document)
    ),
    vscode.workspace.onDidCloseTextDocument((document) =>
      diagnostics.delete(document.uri)
    ),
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
    ),
    vscode.languages.registerHoverProvider(
      { language: "cheat" },
      createHoverProvider(vscode)
    ),
    vscode.languages.registerCompletionItemProvider(
      { language: "cheat" },
      createCompletionProvider(vscode),
      "#",
      "|",
      "="
    )
  );

  for (const document of vscode.workspace.textDocuments) {
    updateDiagnostics(document);
  }
}

module.exports = { activate };
