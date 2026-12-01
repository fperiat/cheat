"""Sphinx configuration for the Cheat documentation."""

import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python-lib" / "src"))

project = "Cheat"
copyright = "2026, fperiat"
author = "fperiat"
release = "0.1.2"

extensions = [
    "sphinx.ext.autodoc",
    "sphinx.ext.napoleon",
]

templates_path = ["_templates"]
exclude_patterns = ["_build"]

html_theme = "pydata_sphinx_theme"
html_title = "Cheat Documentation"
html_theme_options = {
    "show_prev_next": True,
    "navbar_align": "left",
    "navigation_with_keys": True,
    "icon_links": [
        {
            "name": "GitHub",
            "url": "https://github.com/fperiat/cheat",
            "icon": "fa-brands fa-github",
            "type": "fontawesome",
        },
        {
            "name": "VS Code Marketplace",
            "url": "https://marketplace.visualstudio.com/items?itemName=fperiat.cheat-code",
            "icon": "fa-solid fa-store",
            "type": "fontawesome",
        },
    ],
}
html_baseurl = os.environ.get(
    "READTHEDOCS_CANONICAL_URL",
    "https://docs.cheat-code.space/",
)
