"""Unit tests for rendering Cheat AST nodes as HTML."""

import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from cheat.html import file_to_html, render, to_html
from cheat.parser import Attribute, Comment, Element, Text, parse


class HtmlRenderTests(unittest.TestCase):
    """Verify HTML output for supported AST nodes and serialization rules."""

    def test_renders_nested_elements_classes_and_attributes(self):
        """Render a parsed tree with escaped attributes and void elements."""
        document = parse(
            '#main.page:\n'
            '    #input.field\n'
            '    |value="\\"<&"\n'
            '    |required\n'
            '    #p: Ready & set\n'
        )

        self.assertEqual(
            render(document),
            '<main class="page">\n'
            '    <input class="field" value="&quot;&lt;&amp;" required/>\n'
            '    <p>Ready &amp; set</p>\n'
            '</main>\n',
        )

    def test_merges_element_classes_with_explicit_class_attributes(self):
        """Serialize class modifiers and explicit class values together."""
        document = (
            Element(
                tag="div",
                classes=("card",),
                attributes=(Attribute("class", "featured"), Attribute("id", "item")),
                children=(),
            ),
        )

        self.assertEqual(
            render(document),
            '<div class="card featured" id="item"></div>\n',
        )

    def test_renders_comments_and_escapes_comment_terminators(self):
        """Keep comment content from closing its enclosing HTML comment."""
        document = (Comment("first line\nsecond -- line"),)

        self.assertEqual(
            render(document),
            '<!-- first line\n     second - - line -->\n',
        )

    def test_rejects_children_on_void_elements(self):
        """Do not silently discard children that cannot be represented."""
        document = (Element("img", (), (), (Text("unexpected"),)),)

        with self.assertRaisesRegex(ValueError, "cannot have children"):
            render(document)

    def test_renders_empty_documents_and_escapes_top_level_text(self):
        """Return no output for an empty tree and escape standalone text."""
        self.assertEqual(render(()), "")
        self.assertEqual(render((Text("<hello>"),)), "&lt;hello&gt;\n")

    def test_renders_escaped_inline_newlines_as_html_line_breaks(self):
        """Render the inline line-break entity without a source newline."""
        self.assertEqual(
            render(parse("#p: first line&#10;second line")),
            "<p>first line<br/>second line</p>\n",
        )

    def test_converts_cheat_source_directly_to_html(self):
        """Parse Cheat source and render it as HTML in one call."""
        self.assertEqual(to_html("#p: Hello"), "<p>Hello</p>\n")

    def test_converts_a_cheat_file_to_html(self):
        """Read a UTF-8 Cheat file and render its contents as HTML."""
        with TemporaryDirectory() as directory:
            path = Path(directory) / "page.cheat"
            path.write_text("#p: Hello", encoding="utf-8")

            self.assertEqual(file_to_html(path), "<p>Hello</p>\n")


if __name__ == "__main__":
    unittest.main()
