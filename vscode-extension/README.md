# Cheat Code

> A small, readable, indentation-based syntax for HTML.

Cheat is an experimental markup language that makes HTML structure easier to
read and write. It replaces closing tags with indentation and uses familiar CSS
notation for classes, while preserving the meaning of the resulting HTML.

```cheat
#article.post:
    #header:
        #h1: Hello world

    #p: A readable way to write HTML.

    #a.button:
    |href="/more"
        Read more
```

This produces:

```html
<article class="post">
    <header>
        <h1>Hello world</h1>
    </header>
    <p>A readable way to write HTML.</p>
    <a class="button" href="/more">Read more</a>
</article>
```

## Language support

Cheat Code adds syntax highlighting and editor support for `.cheat` files,
including diagnostics, HTML element and attribute documentation, completions,
CSS navigation, and a document outline.

## HTML documentation credits

HTML element, attribute, and value descriptions are provided by
[`vscode-html-languageservice`](https://github.com/microsoft/vscode-html-languageservice).
Its HTML data is based on MDN documentation and distributed under
[CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/). The hover
includes the references supplied with that data.
