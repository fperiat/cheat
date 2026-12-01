<div align="center">
    <img src="static/icon.png" width="42"/>
</div>

# Cheat

> *A small, readable, indentation-based syntax for HTML.*

Cheat is an experimental markup language designed to make HTML easier to read and write without changing its underlying semantics.

It removes closing tags, uses indentation to express hierarchy, and borrows familiar syntax from CSS.

Cheat is also intended for long-form and scientific writing. The [scientific paper example](examples/scientific-paper.cheat) uses TeX-style mathematical notation; its HTML counterpart loads MathJax to render the formulas.

```cheat
#html:
|lang="en"
    #head:
        #title: Hello

    #body:
        #main.container.element:

            #div.card.brand:
                #h2: Welcome

                #p: This is a simple example of Cheat.

            #hr

            #: This is a single line comment

            #: This is a multi-line comment
            |  It can span multiple lines.

            This is a text node.

            #img
            |src="/logo.png"
            |alt="Logo"
            |width=100
            |height=100
```

Equivalent HTML (illustrative; the Python renderer is not implemented yet):

```html
<html lang="en">
    <head>
        <title>Hello</title>
    </head>

    <body>
        <main class="container element">
            <div class="card brand">
                <h2>Welcome</h2>
                <p>This is a simple example of Cheat.</p>
            </div>

            <hr/>

            <!-- This is a comment -->

            <!-- This is a multi-line comment
                 It can span multiple lines. -->

            This is a text node.
            <p>This is a paragraph.</p>
            <img src="/logo.png" alt="Logo" width=100 height=100/>
        </main>
    </body>
</html>
```

## Why?

HTML is simple, but deeply nested documents can become noisy:

```html
<article class="post">
    <header>
        <h1>Hello world</h1>
    </header>
    <p>Welcome to my website.</p>
</article>
```

Cheat expresses the same structure as:

```cheat
#article:
|class="post"
    #header:
        #h1: Hello world

    #p: Welcome to my website.
```

The goal is not to replace HTML.

The goal is to provide a smaller, cleaner syntax for expressing the same document structure in a more readable and quick way.

## More Examples

### Article with a link

```cheat
#article.post:
    #header:
        #h1: Field Notes
        #p.byline: Written by Alex

    #p: The trail is quiet after the first snowfall.

    #a.button:
    |href="/trails"
        View all trails
```

Equivalent HTML:

```html
<article class="post">
    <header>
        <h1>Field Notes</h1>
        <p class="byline">Written by Alex</p>
    </header>
    <p>The trail is quiet after the first snowfall.</p>
    <a class="button" href="/trails">View all trails</a>
</article>
```

### List

```cheat
#ul.steps:
    #li: Choose a destination
    #li: Check the weather
    #li: Pack your bag
```

Equivalent HTML:

```html
<ul class="steps">
    <li>Choose a destination</li>
    <li>Check the weather</li>
    <li>Pack your bag</li>
</ul>
```

### Form

```cheat
#form:
|action="/subscribe"
|method="post"
    #label:
    |for="email"
        Email address

    #input
    |type="email"
    |id="email"
    |name="email"
    |required

    #button:
    |type="submit"
        Subscribe
```

Equivalent HTML:

```html
<form action="/subscribe" method="post">
    <label for="email">Email address</label>
    <input type="email" id="email" name="email" required/>
    <button type="submit">Subscribe</button>
</form>
```

### Image with a caption

```cheat
#figure:
    #img
    |src="/images/mountain.jpg"
    |alt="Snowy mountain"

    #figcaption: A mountain after fresh snowfall.
```

Equivalent HTML:

```html
<figure>
    <img src="/images/mountain.jpg" alt="Snowy mountain"/>
    <figcaption>A mountain after fresh snowfall.</figcaption>
</figure>
```

## Syntax

### Elements

An element is written using its HTML tag prefixed by `#`, and a colon (`:`) to indicate its content.

```cheat
#h1: Hello world

#p:
    Some text
```

In the case where an element has no children, the `:` is omitted:

```cheat
#br
#hr

#div
```

### Nesting

Indentation defines parent-child relationships.

```cheat
#article:
    #header:
        #h1: My article

    #section:
        #p: Article content
```

### Attributes

Attributes follow the element declaration:

```cheat
#input:
|type="email"
|required
    #label: Email address
```

```cheat
#a.button:
|href="/about"
    About
```

Quoted values can contain spaces:

```cheat
#main:
|aria-label="Main content":
```

No closing tags are required.

### Classes

Classes use familiar CSS notation:

```cheat
#div.card:
    #p: Some text
```

Multiple classes can be attached to the same element:

```cheat
#div.card.featured.large:
    #p: Some text
```

Equivalent HTML:

```html
<div class="card featured large">
    <p>Some text</p>
</div>
```

And also equivalent to:

```cheat
#div:
|class="card featured large"
```

### IDs

IDs are written as regular key-value attributes:

```cheat
#main.container:
|id="app"
    #p: Some text
```

Equivalent HTML:

```html
<main class="container" id="app">
    <p>Some text</p>
</main>
```

### Empty elements

Elements do not have a closing tag, meaning they do not contain text or children:

```cheat
#input
|type="email"
```

## Grammar

Cheat uses a formal grammar parsed with Lark.

A simplified version looks like this:

```lark
start: statement*

?statement: element
          | text
          | comment
          | _NL

element: element_head _NL attribute_line*
       | element_head ":" [inline_body] _NL
         attribute_line* [_INDENT statement+ _DEDENT]

element_head: "#" TAG class_modifier*

class_modifier: "." NAME

attribute_line: "|" attribute _NL

attribute: NAME ["=" attribute_value]

?attribute_value: ESCAPED_STRING
                | BARE_VALUE

inline_body: _WS INLINE_TEXT

text: TEXT_LINE _NL
comment: "#:" [INLINE_TEXT] _NL comment_continuation*
comment_continuation: "|" _WS INLINE_TEXT _NL

_NL: /\r?\n[ \t]*/
_WS: /[ \t]+/

TAG: /[A-Za-z][A-Za-z0-9-]*/
NAME: /[A-Za-z_][A-Za-z0-9_-]*/
BARE_VALUE: /[^\s:"'=<>`|]+/
INLINE_TEXT: /[^\r\n]+/
TEXT_LINE: /[^#|\r\n][^\r\n]*/

%import common.ESCAPED_STRING
%declare _INDENT _DEDENT
```

Indentation is converted into `_INDENT` and `_DEDENT` tokens before parsing.
IDs use the explicit `id="..."` form. A key-only attribute such as `|required`
represents a boolean attribute; attributes without a key are not allowed.
Continuation lines in a multi-line comment begin with `|` followed by whitespace,
so they remain distinct from attribute lines.

## VS Code Extension

The workspace includes syntax highlighting and editor support for `.cheat` files.
Use **Go to Definition** (`F12` or **Alt+Click** with this workspace's settings) on an element name such as `#article`
or a class such as `.post` to jump to matching selectors in CSS. The extension
searches stylesheets linked from the Cheat document first, then a sibling CSS file
with the same base name, and finally other CSS files in the workspace. In the
extension development workspace, `editor.multiCursorModifier` is set to `ctrlCmd`,
so **Ctrl+Click** adds a cursor and **Alt+Click** navigates to the definition.

## Architecture

The current Python implementation parses Cheat source into an abstract syntax
tree (AST):

```text
.cheat source
     │
     ▼
   Parser
     │
     ▼
     AST
```

The parser does not currently generate HTML or perform HTML-specific validation.
Its AST represents elements, attributes, text, comments, and hierarchy.

For example:

```cheat
#section.hero:
    #h1: Hello
```

can conceptually become:

```text
Element(
    tag = "section",
    classes = ["hero"],
    children = [
        Element(
            tag = "h1",
            children = [
                Text("Hello")
            ]
        )
    ]
)
```

An HTML renderer is a planned feature; the example output shown above is
illustrative and is not generated by the current Python implementation.

```html
<section class="hero">
    <h1>Hello</h1>
</section>
```

This separation keeps the parser independent from the final output format.

## Design Principles

Cheat follows a few intentionally strict principles.

### Stay close to HTML

A Cheat construct should have an obvious HTML equivalent.

```cheat
#button.primary:
|type="button"
    Continue
```

should not require learning a new component model or templating system.

### Prefer readability over cleverness

The language should remain understandable when read as plain text.

Shorter syntax is useful only when it remains predictable.

### Keep the language small

Cheat is a markup syntax, not a web framework.

Features such as variables, loops, conditions, components, and application state are intentionally outside the initial language design.

### Separate syntax from semantics

The parser determines whether a document follows the Cheat grammar.

HTML-specific rules belong to a separate validation stage.

This keeps parsing simple and makes the AST reusable.

## Project Structure

Current implementation structure:

```text
cheat/
├── grammar.lark
├── parser.py
└── __init__.py

examples/
├── hello.cheat
├── article.cheat
├── article.css
├── article.html
├── letter.cheat
├── letter.css
├── letter.html
├── simple-page.cheat
├── simple-page.css
├── simple-page.html
├── scientific-paper.cheat
├── scientific-paper.css
└── scientific-paper.html

tests/
├── extension.test.js
└── test_parser.py

syntaxes/
└── cheat.tmLanguage.json

themes/
├── cheat-dark-theme.json
├── cheat-light-theme.json
└── cheat-file-icon-theme.json

static/
└── icon.png
```

The VS Code extension entry point and contribution manifest are `extension.js`
and `package.json`. The checked-in `.vscode/launch.json` provides a **Run
Extension** configuration for launching the Extension Development Host.

## Development

Install the Python dependency and run the parser tests from the repository root:

```shell
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
node --test tests/extension.test.js
```

For extension development, open the repository in VS Code and start the
**Run Extension** launch configuration. In the Extension Development Host,
open a `.cheat` file to test syntax highlighting and CSS navigation.

## Roadmap

Current and planned goals:

- [ ] Stable core grammar
- [x] Indentation-based parser
- [x] AST representation
- [ ] HTML renderer
- [ ] HTML element validation
- [ ] Useful syntax errors
- [x] Parser tests
- [ ] Renderer tests

Possible future experiments:

- [ ] Inline emphasis
- [ ] Links and other lightweight inline syntax
- [ ] Raw HTML escape syntax
- [ ] Formatter
- [x] Syntax highlighting
- [x] Editor integration

## Non-Goals

Cheat does not currently aim to be:

- a template engine
- a frontend framework
- a replacement for CSS
- a replacement for JavaScript
- a programming language

It is intentionally focused on one problem:

**making HTML structure easier to write and read.**

## Status

> [!WARNING]
> Cheat is experimental.

The syntax and grammar are still evolving and should not yet be considered stable.
The current Python code parses source into an AST; HTML rendering and semantic
validation have not yet been implemented.

## Contributing

The project is currently in the language-design stage.

Discussions around grammar design, parsing, AST representation, error reporting, and syntax are welcome.

## License

MIT License. See [LICENSE](LICENSE) for details.
