"""Exercise the copyable Reader template with the standard library only."""
import runpy
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

reader = Path(__file__).resolve().parents[1] / "templates" / "reader"
sys.path.insert(0, str(reader))
site = runpy.run_path(str(reader / "site.py"))
Fragment = site["Fragment"]


class ReaderTest(unittest.TestCase):
    def test_optional_tags(self):
        blocks = Fragment('<p>A<p>B <em>C</em><ul><li>D<li>E</ul><p>F').blocks
        self.assertEqual([(b.tag, b.text) for b in blocks],
                         [("p", "A"), ("p", "B C"), ("ul", "DE"), ("p", "F")])
        nested = "<ol><li><p>A<li>B<ul><li>C</ul></ol>"
        self.assertEqual(Fragment(nested).blocks[0].raw, nested)
        for invalid in ("<ul><li>A", "<p><em>A</p>", "<div>oops</span>", "<ol><li>A</ul>"):
            with self.assertRaises(ValueError, msg=invalid):
                Fragment(invalid)

    def test_note_content(self):
        def note(body):
            return site["note"](Fragment(f"<aside>{body}</aside>").blocks[0], 1)
        self.assertIn("<p>Text <em>only</em>.</p>", note("<h3>More</h3>Text <em>only</em>."))
        for body in ("<!-- note --><p>Intro</p>", "<table><tr><td>A</td></tr></table>",
                     "See <details><summary>Details</summary>B</details>"):
            self.assertIn(f"</summary>{body}</details>", note(body))

    def test_build(self):
        with TemporaryDirectory() as folder:
            source, output = Path(folder) / "articles", Path(folder) / "public"
            source.mkdir()
            (source / "site.json").write_bytes((reader / "examples" / "site.json").read_bytes())
            article = source / "example.html"
            heading = '<h1>Title</h1><h2 id="intro" lang="en" title="A &amp; B">Intro</h2>'
            article.write_text('<article>' + heading + '<p>A<p>B<ul><li>C<li>D</ul>'
                               '<aside id="units"><p>Note</aside></article>', encoding="utf-8")
            site["build"](source, output)
            html = (output / "example.html").read_text(encoding="utf-8")
            self.assertEqual(html.count('id="intro"'), 1)
            self.assertIn('<h2 lang="en" title="A &amp; B">Intro</h2>', html)
            self.assertIn('id="units"', html)
            for anchor in ("intro", "bad id", "top", "units"):
                note = '<aside id="units">Note</aside>'
                article.write_text(heading + note + f'<aside id="{anchor}">Note</aside>', encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "锚点"):
                    site["article"](article)


if __name__ == "__main__":
    unittest.main()
