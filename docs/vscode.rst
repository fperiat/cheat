Visual Studio Code
==================

The **Cheat Code** extension recognizes files with the ``.cheat``
extension. It provides syntax highlighting, editor diagnostics, context-aware
completion and hover information, a document outline, CSS selector navigation,
and an HTML preview.

The **Cheat Dark** and **Cheat Light** themes use the GitHub Dark Default and
GitHub Light Default VS Code palettes as their base. Cheat token colors are
applied only to the ``source.cheat`` TextMate scope, so enabling one of these
themes does not change highlighting for other languages.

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
