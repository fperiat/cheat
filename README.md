

<h1><img src="https://raw.githubusercontent.com/fperiat/cheat/refs/heads/main/vscode-extension/static/icon.png" alt="Cheat icon" width="25" height="25">Cheat:</h1>


> *A small, readable, indentation-based syntax for HTML*

Cheat is an experimental, indentation-based syntax for HTML, with a Python
parser/renderer and a Visual Studio Code extension.

<h2><img src="https://raw.githubusercontent.com/fperiat/cheat/refs/heads/main/vscode-extension/static/icon.png" alt="Cheat icon" width="20" height="20">Motivation:</h2>

Cheat aims to simplify HTML authoring by providing a more concise and readable syntax, inspired by Python's indentation rules. It allows developers to write HTML structures without the clutter of closing tags and nested angle brackets, making the code easier to read and maintain.

The goal is not to replace HTML entirely, but to offer an alternative syntax that can improve readability and reduce boilerplate for certain types of documents, like scientific papers or technical articles.

<h3><img src="https://raw.githubusercontent.com/fperiat/cheat/refs/heads/main/vscode-extension/static/icon.png" alt="Cheat icon" width="15" height="15">Example:</h3>

![Illustrative VS Code editor and preview for the scientific-paper example](https://raw.githubusercontent.com/fperiat/cheat/refs/heads/main/vscode-extension/static/scientific-paper-preview.svg)

*Illustrative SVG mockup, not a live VS Code capture.*

The [scientific-paper example](https://github.com/fperiat/cheat/blob/main/vscode-extension/examples/scientific-paper.cheat)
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

<h2><img src="https://raw.githubusercontent.com/fperiat/cheat/refs/heads/main/vscode-extension/static/icon.png" alt="Cheat icon" width="20" height="20">Documentation:</h2>

More examples are available in the [examples directory](https://github.com/fperiat/cheat/tree/main/vscode-extension/examples) of the repository.

You can find the full documentation and additional examples on the [online documentation](https://cheat-code.readthedocs.io) website.