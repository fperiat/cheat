"""Render Cheat abstract syntax trees as formatted HTML."""

from __future__ import annotations

from html import escape
from pathlib import Path
from typing import Iterable, List, Union

from cheat.parser import Attribute, Comment, Element, Node, Text, parse


_VOID_ELEMENTS = frozenset(
    {
        "area",
        "base",
        "br",
        "col",
        "embed",
        "hr",
        "img",
        "input",
        "link",
        "meta",
        "param",
        "source",
        "track",
        "wbr",
    }
)
_INDENT = "    "


def _render_text(value: str) -> str:
    """Escape text and turn the Cheat line-break entity into an HTML break."""
    return "<br/>".join(
        escape(part, quote=False) for part in value.split("&#10;")
    )


def _render_attributes(element: Element) -> str:
    """Serialize classes and attributes while preserving non-class order."""
    attributes: List[Attribute] = list(element.attributes)
    class_attributes = [
        attribute
        for attribute in attributes
        if attribute.name.lower() == "class"
    ]
    attributes = [
        attribute
        for attribute in attributes
        if attribute.name.lower() != "class"
    ]

    classes = list(element.classes)
    classes.extend(
        attribute.value
        for attribute in class_attributes
        if attribute.value is not None
    )
    rendered = []
    if classes or class_attributes:
        rendered.append(f'class="{escape(" ".join(classes), quote=True)}"')

    for attribute in attributes:
        if attribute.value is None:
            rendered.append(attribute.name)
        else:
            rendered.append(
                f'{attribute.name}="{escape(attribute.value, quote=True)}"'
            )

    return "".join(f" {attribute}" for attribute in rendered)


def _safe_comment_lines(value: str) -> List[str]:
    """Prevent comment text from terminating or invalidating an HTML comment."""
    lines = [line.replace("--", "- -") for line in value.split("\n")]
    return [f"{line} " if line.endswith("-") else line for line in lines]


def _render_comment(comment: Comment, depth: int) -> str:
    """Render a comment with continuation lines aligned to the current level."""
    prefix = _INDENT * depth
    lines = _safe_comment_lines(comment.value)
    if len(lines) == 1:
        return f"{prefix}<!-- {lines[0]} -->"
    return "\n".join(
        [f"{prefix}<!-- {lines[0]}"]
        + [f"{prefix}     {line}" for line in lines[1:-1]]
        + [f"{prefix}     {lines[-1]} -->"]
    )


def _render_node(node: Node, depth: int) -> str:
    """Render one AST node and its descendants at the requested indentation."""
    prefix = _INDENT * depth
    if isinstance(node, Text):
        return f"{prefix}{_render_text(node.value)}"
    if isinstance(node, Comment):
        return _render_comment(node, depth)

    if isinstance(node, Element):
        attributes = _render_attributes(node)
        if node.tag.lower() in _VOID_ELEMENTS:
            if node.children:
                raise ValueError(
                    f"Void HTML element <{node.tag}> cannot have children"
                )
            return f"{prefix}<{node.tag}{attributes}/>"

        opening = f"{prefix}<{node.tag}{attributes}>"
        closing = f"{prefix}</{node.tag}>"
        if not node.children:
            return f"{opening}{closing}"
        if len(node.children) == 1 and isinstance(node.children[0], Text):
            content = _render_text(node.children[0].value)
            return f"{opening}{content}</{node.tag}>"

        children = "\n".join(
            _render_node(child, depth + 1) for child in node.children
        )
        return f"{opening}\n{children}\n{closing}"

    raise TypeError(f"Unsupported AST node: {type(node).__name__}")


def render(nodes: Iterable[Node]) -> str:
    """Render top-level Cheat AST nodes as formatted HTML.

    Parameters
    ----------
    nodes : iterable of Node
        Top-level elements, text nodes, or comments, typically returned by
        :func:`cheat.parser.parse`.

    Returns
    -------
    str
        HTML with four-space indentation and a trailing newline when the
        document contains at least one node. No doctype or wrapper is added.

    Raises
    ------
    TypeError
        If an unsupported AST node is encountered.
    ValueError
        If a void HTML element contains children.

    Examples
    --------
    >>> from cheat.html import render
    >>> from cheat.parser import parse
    >>> render(parse('#p: Hello'))
    '<p>Hello</p>\\n'
    """
    rendered = [_render_node(node, 0) for node in nodes]
    return f"{chr(10).join(rendered)}\n" if rendered else ""


def to_html(source: str) -> str:
    """Convert Cheat source text directly to formatted HTML.

    Parameters
    ----------
    source : str
        A complete document written in the Cheat language.

    Returns
    -------
    str
        The rendered HTML document.

    Raises
    ------
    lark.exceptions.LarkError
        If the source does not follow the Cheat grammar.
    TypeError
        If an unsupported AST node is encountered.
    ValueError
        If a void HTML element contains children.

    Examples
    --------
    >>> from cheat.html import to_html
    >>> to_html("#p: Hello")
    '<p>Hello</p>\\n'
    """
    return render(parse(source))


def file_to_html(path: Union[str, Path]) -> str:
    """Read a UTF-8 Cheat file and convert its contents to formatted HTML.

    Parameters
    ----------
    path : str or pathlib.Path
        Path to the Cheat source file.

    Returns
    -------
    str
        The rendered HTML document.

    Raises
    ------
    OSError
        If the file cannot be read.
    UnicodeDecodeError
        If the file is not valid UTF-8.
    lark.exceptions.LarkError
        If the file contents do not follow the Cheat grammar.
    TypeError
        If an unsupported AST node is encountered.
    ValueError
        If a void HTML element contains children.

    Examples
    --------
    >>> from cheat.html import file_to_html
    >>> file_to_html("page.cheat")
    '<p>Hello</p>\\n'
    """
    source = Path(path).read_text(encoding="utf-8")
    return to_html(source)
