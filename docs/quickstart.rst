Quick start
===========

Create a file named ``page.cheat``:

.. code-block:: text

   #html:
       #head:
           #title: A small page
       #body.page:
           #h1: Hello, Cheat
           #p: This source describes nested HTML elements.

Convert the source to HTML with the Python library:

.. code-block:: pycon

   >>> from cheat.html import to_html
   >>> print(to_html("#h1: Hello, Cheat"))
   <h1>Hello, Cheat</h1>

The returned HTML contains the rendered nodes only; Cheat does not add a
doctype or an outer document wrapper. Add ``#html``, ``#head``, and ``#body``
elements in the source when you need a complete page.

In Visual Studio Code, open a ``.cheat`` file and run **Cheat: Preview HTML**
from the editor title or Command Palette to preview the rendered page.
