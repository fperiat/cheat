"""Unit tests for Cheat parsing and AST construction.

The tests exercise the public parser API and verify the externally observable
AST shape without depending on Lark's internal parse-tree representation.
"""

import unittest

from lark.exceptions import LarkError

from cheat.parser import Attribute, Comment, Element, Text, parse


class ParseTests(unittest.TestCase):
    """Verify valid Cheat documents produce the documented AST structures."""

    def test_elements_classes_attributes_and_children(self):
        """Parse nested elements and preserve their attributes and order.

        The fixture covers the main public AST features: tag names, classes,
        quoted and unquoted values, boolean attributes, and nested children.

        Returns
        -------
        None
            Assertions pass when the parsed AST matches the expected structure.
        """
        document = parse(
            '#main.page:\n'
            '|id="app"\n'
            '    #input.form-control\n'
            '    |type="text"\n'
            '    |required\n'
            '    #p: Ready\n'
        )

        self.assertEqual(len(document), 1)
        root = document[0]
        self.assertIsInstance(root, Element)
        self.assertEqual(root.tag, "main")
        self.assertEqual(root.classes, ("page",))
        self.assertEqual(root.attributes, (Attribute("id", "app"),))

        input_element, paragraph = root.children
        self.assertEqual(input_element.tag, "input")
        self.assertEqual(input_element.classes, ("form-control",))
        self.assertEqual(
            input_element.attributes,
            (Attribute("type", "text"), Attribute("required")),
        )
        self.assertEqual(paragraph.tag, "p")
        self.assertEqual(paragraph.children, (Text("Ready"),))

    def test_comments_include_continuation_lines(self):
        """Join comment continuation lines while preserving their order.

        Returns
        -------
        None
            Assertions pass when the comment node contains the normalized
            comment text.
        """
        document = parse(
            "#: first line\n"
            "|  second line\n"
            "|  third line\n"
        )

        self.assertEqual(document, (Comment("first line\nsecond line\nthird line"),))

    def test_empty_document_returns_empty_tuple(self):
        """Return an empty immutable node sequence for empty input.

        Returns
        -------
        None
            Assertions pass when parsing empty input returns an empty tuple.
        """
        self.assertEqual(parse(""), ())

    def test_invalid_indentation_raises_lark_error(self):
        """Reject a dedent that does not match an active indentation level.

        Returns
        -------
        None
            Assertions pass when the parser rejects the malformed document.

        Raises
        ------
        AssertionError
            If parsing does not raise a Lark syntax error.
        """
        source = "#main:\n    #p: child\n  #p: invalid dedent\n"

        with self.assertRaises(LarkError):
            parse(source)

    def test_inline_and_indented_content_are_mutually_exclusive(self):
        """Reject mixed element content but permit an escaped line break."""
        with self.assertRaises(LarkError):
            parse("#p: inline text\n    indented text\n")

        element = parse("#p: first line&#10;second line\n")[0]
        self.assertEqual(element.children, (Text("first line&#10;second line"),))


if __name__ == "__main__":
    unittest.main()
