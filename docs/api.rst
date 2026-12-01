Python API
==========

The Python package is named ``cheat-markup`` for installation and ``cheat`` for
imports. The parser and HTML renderer are separate modules.

Parsing
-------

.. automodule:: cheat.parser
   :members: Attribute, Comment, Element, Node, Text, parse

Rendering
---------

.. automodule:: cheat.html
   :members: file_to_html, render, to_html

Typical usage:

.. code-block:: python

   from cheat.html import file_to_html

   html = file_to_html("page.cheat")
   print(html)
