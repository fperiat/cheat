"""Parse Cheat source documents into a renderer-independent abstract syntax tree.

The module contains immutable node types, indentation handling for Lark, and
the public :func:`parse` entry point. Parsing validates syntax and constructs
an AST; it does not render HTML or validate HTML-specific semantics.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple, Union

from lark import Lark, Token, Transformer
from lark.indenter import Indenter


@dataclass(frozen=True)
class Attribute:
    """Represent an HTML attribute parsed from a Cheat document.

    Parameters
    ----------
    name : str
        Attribute name as written in the source.
    value : str or None, optional
        Parsed value. ``None`` represents a boolean attribute, such as
        ``|required``.

    Attributes
    ----------
    name : str
        The attribute name.
    value : str or None
        The attribute value, or ``None`` for a boolean attribute.
    """

    name: str
    value: Optional[str] = None


@dataclass(frozen=True)
class Text:
    """Represent literal text content in a Cheat document.

    Parameters
    ----------
    value : str
        Text as parsed from an inline element body or a plain-text line.

    Attributes
    ----------
    value : str
        The text content. The parser preserves its source whitespace according
        to the tokens produced by the Cheat grammar.
    """

    value: str


@dataclass(frozen=True)
class Comment:
    """Represent a Cheat comment and its continuation lines.

    Parameters
    ----------
    value : str
        Comment content with continuation lines joined by newline characters.

    Attributes
    ----------
    value : str
        Comment content without the ``#:`` marker or continuation prefixes.
    """

    value: str


@dataclass(frozen=True)
class Element:
    """Represent an element node in the parsed Cheat document.

    Parameters
    ----------
    tag : str
        Element name following the ``#`` marker.
    classes : tuple of str
        CSS-style classes written in the element head.
    attributes : tuple of Attribute
        Attributes declared on the element.
    children : tuple of Node
        Nested elements, text nodes, and comments in source order.

    Attributes
    ----------
    tag : str
        Element name without its leading ``#``.
    classes : tuple of str
        Classes without their leading ``.`` markers.
    attributes : tuple of Attribute
        Element attributes in source order.
    children : tuple of Node
        Nested content in source order.
    """

    tag: str
    classes: Tuple[str, ...]
    attributes: Tuple[Attribute, ...]
    children: Tuple["Node", ...]


# Node is the union of supported AST node types.
Node = Union[Element, Text, Comment]


@dataclass(frozen=True)
class _ElementHead:
    """Store an element tag and its classes during AST construction.

    Parameters
    ----------
    tag : str
        Element name without its leading ``#`` marker.
    classes : tuple of str
        Class names without their leading ``.`` markers.
    """

    tag: str
    classes: Tuple[str, ...]


class CheatIndenter(Indenter):
    """Translate source indentation into Lark ``INDENT`` and ``DEDENT`` tokens.

    Cheat uses indentation to express parent-child relationships. This class
    configures Lark's :class:`~lark.indenter.Indenter` for Cheat's newline,
    indentation, and delimiter token names.
    """

    @property
    def NL_type(self) -> str:
        """Return the token name used for logical newlines.

        Returns
        -------
        str
            The grammar token name ``"_NL"``.
        """
        return "_NL"

    @property
    def OPEN_PAREN_types(self) -> List[str]:
        """Return token names that open implicit indentation scopes.

        Returns
        -------
        list of str
            An empty list because Cheat has no indentation-opening delimiters.
        """
        return []

    @property
    def CLOSE_PAREN_types(self) -> List[str]:
        """Return token names that close implicit indentation scopes.

        Returns
        -------
        list of str
            An empty list because Cheat has no indentation-closing delimiters.
        """
        return []

    @property
    def INDENT_type(self) -> str:
        """Return the token name emitted when indentation increases.

        Returns
        -------
        str
            The grammar token name ``"_INDENT"``.
        """
        return "_INDENT"

    @property
    def DEDENT_type(self) -> str:
        """Return the token name emitted when indentation decreases.

        Returns
        -------
        str
            The grammar token name ``"_DEDENT"``.
        """
        return "_DEDENT"

    @property
    def tab_len(self) -> int:
        """Return the number of columns represented by a tab.

        Returns
        -------
        int
            Four columns, matching the editor defaults for Cheat files.
        """
        return 4


class _AstBuilder(Transformer):
    """Convert Lark parse-tree values into immutable Cheat AST nodes.

    The transformer is deliberately independent of HTML rendering. It handles
    only the grammatical structures defined in ``grammar.lark`` and raises
    ``TypeError`` when an internal parse-tree shape violates its assumptions.
    """

    def start(self, children: List[Node]) -> Tuple[Node, ...]:
        """Collect top-level syntax nodes in source order.

        Parameters
        ----------
        children : list of Node
            Nodes produced for the document's top-level statements.

        Returns
        -------
        tuple of Node
            Immutable sequence of the document's top-level nodes.
        """
        return tuple(children)

    def element_head(self, children: List[object]) -> _ElementHead:
        """Build the intermediate header from its tag and class names.

        Parameters
        ----------
        children : list of object
            The first item is the tag token; remaining items are class names.

        Returns
        -------
        _ElementHead
            Normalized tag and class names without their syntax markers.
        """
        return _ElementHead(
            tag=str(children[0]),
            classes=tuple(str(class_name) for class_name in children[1:]),
        )

    def class_modifier(self, children: List[Token]) -> str:
        """Return the class name represented by a class-modifier token.

        Parameters
        ----------
        children : list of lark.Token
            The single token containing the class name.

        Returns
        -------
        str
            Class name without the leading period.
        """
        return str(children[0])

    def attribute(self, children: List[Optional[Token]]) -> Attribute:
        """Convert an attribute parse-tree production into an AST value.

        Parameters
        ----------
        children : list of lark.Token or None
            Attribute-name token and optional value token. Quoted values are
            decoded as JSON strings so escaped characters become their literal
            values.

        Returns
        -------
        Attribute
            Parsed attribute; a missing value represents a boolean attribute.

        Raises
        ------
        TypeError
            If the parse tree does not contain an attribute-name token.
        json.JSONDecodeError
            If a quoted token cannot be decoded as a JSON string.
        """
        name_token = children[0]
        if name_token is None:
            raise TypeError("Expected an attribute name in the parsed tree")
        name = str(name_token)
        value_token = children[1] if len(children) > 1 else None
        if value_token is None:
            return Attribute(name=name)

        value = str(value_token)
        if value_token.type == "ESCAPED_STRING":
            value = json.loads(value)
        return Attribute(name=name, value=value)

    def attribute_line(self, children: List[Attribute]) -> Attribute:
        """Unwrap the attribute node produced by an attribute-line rule.

        Parameters
        ----------
        children : list of Attribute
            The attribute parsed from the line.

        Returns
        -------
        Attribute
            The line's single attribute.
        """
        return children[0]

    def inline_body(self, children: List[Token]) -> Text:
        """Convert an inline element body into a text node.

        Parameters
        ----------
        children : list of lark.Token
            The token containing the inline body.

        Returns
        -------
        Text
            Text node containing the inline body.
        """
        return Text(value=str(children[0]))

    def text(self, children: List[Token]) -> Text:
        """Convert a plain-text line into a text node.

        Parameters
        ----------
        children : list of lark.Token
            The token containing the source text.

        Returns
        -------
        Text
            Text node containing the line.
        """
        return Text(value=str(children[0]))

    def comment_continuation(self, children: List[Token]) -> str:
        """Remove surrounding whitespace from a comment continuation.

        Parameters
        ----------
        children : list of lark.Token
            The token containing continuation-line content.

        Returns
        -------
        str
            Trimmed continuation text.
        """
        return str(children[0]).strip()

    def comment(self, children: List[object]) -> Comment:
        """Join a comment and its continuation lines into one AST node.

        Parameters
        ----------
        children : list of object
            Optional first-line comment content followed by continuation text.

        Returns
        -------
        Comment
            Comment content with non-``None`` lines joined by newlines.
        """
        lines = (str(line).strip() for line in children if line is not None)
        return Comment(value="\n".join(lines))

    def element(self, children: List[object]) -> Element:
        """Assemble an element header, attributes, and nested content.

        Parameters
        ----------
        children : list of object
            Element header followed by parsed attributes, nested elements,
            text nodes, comments, and optional grammar placeholders.

        Returns
        -------
        Element
            Immutable element node preserving attribute and child order.

        Raises
        ------
        TypeError
            If the header or a child has an unexpected parse-tree type.
        """
        head = children[0]
        if not isinstance(head, _ElementHead):
            raise TypeError("Expected an element head in the parsed tree")

        attributes = []
        child_nodes = []
        for item in children[1:]:
            if item is None:
                continue
            if isinstance(item, Attribute):
                attributes.append(item)
            elif isinstance(item, (Element, Text, Comment)):
                child_nodes.append(item)
            else:
                raise TypeError("Unexpected value in the parsed element")

        return Element(
            tag=head.tag,
            classes=head.classes,
            attributes=tuple(attributes),
            children=tuple(child_nodes),
        )


_GRAMMAR = Path(__file__).with_name("grammar.lark").read_text(encoding="utf-8")
_PARSER = Lark(
    _GRAMMAR,
    parser="lalr",
    lexer="contextual",
    postlex=CheatIndenter(),
    start="start",
)
_AST_BUILDER = _AstBuilder()


def parse(source: str) -> Tuple[Node, ...]:
    """Parse a complete Cheat document into immutable AST nodes.

    The parser accepts element declarations, CSS-style classes, attributes,
    inline and block text, comments, and indentation-based nesting according
    to the grammar in ``cheat/grammar.lark``. A final newline is appended when
    absent because Lark's indentation post-lexer uses newline tokens to close
    the final logical line.

    Args:
        source : str
            Complete Cheat source text. An empty string represents an empty
            document. The input is not modified.

    Returns:
        tuple of Node
            Top-level elements, text nodes, and comments in source order.
            Element descendants are available through each element's
            ``children`` attribute.

    Raises:
        lark.exceptions.LarkError
            If the source does not follow the Cheat grammar, including invalid
            indentation, malformed attributes, or invalid element syntax.
        TypeError
            If the internal parse tree violates the AST transformer's expected
            node structure.

    Examples
    --------
    >>> document = parse('#main.page:\\n    #h1: Hello\\n')
    >>> document[0].tag
    'main'
    >>> document[0].classes
    ('page',)
    >>> document[0].children[0].tag
    'h1'

    Notes
    -----
    Parsing does not generate HTML, resolve CSS, or validate whether element
    and attribute names are valid according to HTML standards.
    """
    if source and not source.endswith("\n"):
        source += "\n"
    return _AST_BUILDER.transform(_PARSER.parse(source))
