# Cheat

Cheat is an experimental, indentation-based syntax for HTML, with a Python
parser/renderer and a Visual Studio Code extension.

![Illustrative VS Code editor and preview for the scientific-paper example](vscode-extension/static/scientific-paper-preview.svg)

*Illustrative SVG mockup, not a live VS Code capture.*

The [scientific-paper example](vscode-extension/examples/scientific-paper.cheat)
shows the source and its rendered HTML preview side by side:

```cheat
#article.scientific-paper:
    #header.paper-header:
        #h1: An Illustrative Convergence Analysis of Newton's Method

    #section.abstract:
        #h2: Abstract
        #p: This note illustrates the local convergence of Newton's method.
```

```html
<article class="scientific-paper">
    <header class="paper-header">
        <h1>An Illustrative Convergence Analysis of Newton's Method</h1>
    </header>
    <section class="abstract">
        <h2>Abstract</h2>
        <p>This note illustrates the local convergence of Newton's method.</p>
    </section>
</article>
```

## Local development

1. Install the Python package and test dependencies:
   `python -m pip install -e "python-lib[test]"`
2. Install and test the extension:
   `cd vscode-extension; npm ci; npm test`
3. Open the repository in VS Code, press **F5**, and open
   `vscode-extension/examples/scientific-paper.cheat`. Run **Cheat: Check Python
   Library** to verify the active interpreter.

The Python library can also be installed from Git with
`python -m pip install "git+https://github.com/fperiat/cheat.git#subdirectory=python-lib"`.

## Documentation

The documentation source is in `docs/` and is built with Sphinx using the
Read the Docs theme. To build it locally:

1. Install the documentation dependencies:
   `python -m pip install -r docs/requirements.txt`
2. Build the HTML site:
   `python -m sphinx -W --keep-going -b html docs docs/_build/html`

The generated site is in `docs/_build/html/`. The repository includes a
Read the Docs configuration in `.readthedocs.yaml`.
