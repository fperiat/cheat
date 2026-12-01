Visual Studio Code
==================

The **Cheat Language Support** extension recognizes files with the ``.cheat``
extension. It provides syntax highlighting, editor diagnostics, context-aware
completion and hover information, a document outline, CSS selector navigation,
and an HTML preview.

Development setup
-----------------

From the repository root, install the extension dependencies and launch the
Extension Development Host:

.. code-block:: console

   cd vscode-extension
   npm ci
   code .

Press :kbd:`F5` in the extension project to start the host, then open a
``.cheat`` example file. The Python library must be installed in the
interpreter selected by the Microsoft Python extension.

Preview
-------

Use **Cheat: Preview HTML** to open the preview beside the source. Use
**Cheat: Refresh HTML Preview** to render it again. The preview loads local
stylesheets referenced by the document and restricts external scripts.
Scientific-paper examples may use MathJax for TeX rendering.

If the extension cannot find the Python executable, set ``cheat.pythonPath``
to its path in VS Code settings. The default is ``python``.
