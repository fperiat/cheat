Language syntax
===============

Cheat uses indentation to express element nesting. Element declarations start
with ``#`` and may include CSS classes. A colon introduces inline text or a
block of indented child nodes.

Elements and nesting
--------------------

.. code-block:: text

   #main.content:
       #h1: Page title
       #p:
           A paragraph can use
           multiple lines of text.

This describes a ``main`` element with the class ``content``, containing a
heading and a paragraph. A declaration without a colon, such as ``#br``, has
no child block.

Classes and attributes
----------------------

Use ``.class-name`` after an element name to add a class. Attribute lines start
with ``|`` and may use either quoted or unquoted values. An attribute without
a value is a boolean attribute.

.. code-block:: text

   #a.button.primary:
   |href="/guide"
   |target=_blank
   |download

This produces an anchor with two classes, two valued attributes, and the
boolean ``download`` attribute. Attributes can also be written after an
element declaration without a colon.

Text and comments
-----------------

A line that does not start with ``#`` or ``|`` is plain text. Text following a
colon on an element declaration is inline text. Comments start with ``#:``;
continuation lines start with ``|``.

.. code-block:: text

   #: A source comment
   #p:
       First line
       Continuation text

Indentation uses spaces; a tab represents four columns. Cheat parses the
element and attribute syntax but does not check whether names are valid HTML
or whether the document follows HTML semantic rules.

HTML rendering
--------------

The renderer escapes text and attribute values. It merges declared classes
with any ``class`` attribute, emits known void HTML elements without closing
tags, and raises ``ValueError`` if a void element has children. It does not
add a doctype or document wrapper.
