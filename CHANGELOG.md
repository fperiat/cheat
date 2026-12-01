# Changelog

## 0.1.2

- Rename the Visual Studio Code extension to **Cheat Code** and update its
  Marketplace package identifier to `fperiat.cheat-code`.
- Add Marketplace and command-line installation instructions for the extension.
- Overhaul the Cheat Dark and Cheat Light themes with improved VS Code
  integration, extensive semantic highlighting, and Cheat-only token scopes.
- Update the scientific paper preview artwork and documentation to use the
  Cheat Code name.
- Fix theme tests that could accidentally match token scopes outside `.cheat`
  files.

## 0.1.1

- Base the Cheat Dark and Cheat Light themes on GitHub's dark and light VS Code
  palettes, while limiting Cheat-specific token colors to `.cheat` files.
- Allow the scientific paper preview to render TeX mathematics with MathJax.
- Keep other external scripts blocked by the preview's content security policy.

## 0.1.0

- Add Cheat syntax highlighting, language configuration, and editor themes.
- Add diagnostics, HTML-aware completion and hover, CSS selector navigation,
  and document outline support.
- Add an HTML preview powered by the Python renderer.
- Provide the Cheat grammar, parser, HTML renderer, examples, and tests.
