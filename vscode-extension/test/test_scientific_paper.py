from pathlib import Path

from cheat.html import to_html


EXAMPLES = Path(__file__).parents[1] / "examples"


def test_scientific_paper_html_matches_the_cheat_source():
    source = (EXAMPLES / "scientific-paper.cheat").read_text(encoding="utf-8")
    expected_html = (EXAMPLES / "scientific-paper.html").read_text(
        encoding="utf-8"
    )
    rendered_html = to_html(source)

    assert rendered_html == expected_html
    assert '<link rel="stylesheet" href="scientific-paper.css"/>' in rendered_html
    assert "mathjax@3.2.2/es5/tex-chtml.js" in rendered_html
    assert r"\tag{1}" in rendered_html
    assert r"\[" in source and "x_{k+1}" in source
