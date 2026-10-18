#!/usr/bin/env python3
"""Unit tests for linkify.py."""
import unittest
import io
import os
import sys
import tempfile
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))
import linkify


class TestReplaceBare(unittest.TestCase):
    def test_links_plain_mention(self):
        text, count = linkify.replace_bare("She lived in Lenox for years.", "Lenox", "/lenox/")
        self.assertEqual(text, "She lived in [Lenox](/lenox/) for years.")
        self.assertEqual(count, 1)

    def test_skips_name_inside_existing_link(self):
        original = "Son of [Cynthia Lenox Banks Alexandre](/alexandre-cynthia-lenox-banks-1944/)."
        text, count = linkify.replace_bare(original, "Lenox", "/lenox/")
        self.assertEqual(text, original)
        self.assertEqual(count, 0)

    def test_skips_name_inside_bold_link_text(self):
        original = "[**Frederick Francis Alexandre**](/alexandre-frederick-francis-1809-1889/) and the Line"
        text, count = linkify.replace_bare(
            original, "Frederick Francis Alexandre", "/alexandre-frederick-francis-1809-1889/"
        )
        self.assertEqual(text, original)
        self.assertEqual(count, 0)

    def test_skips_image_alt_text(self):
        original = "![Lenox](/images/lenox-1.jpeg) Lenox in winter."
        text, count = linkify.replace_bare(original, "Lenox", "/lenox/")
        self.assertEqual(text, "![Lenox](/images/lenox-1.jpeg) [Lenox](/lenox/) in winter.")
        self.assertEqual(count, 1)

    def test_bare_name_skips_dated_mention(self):
        original = "Effingham Lawrence (1779–1850) built it."
        text, count = linkify.replace_bare(original, "Effingham Lawrence", "/lawrence-effingham-1760-1800/")
        self.assertEqual(text, original)
        self.assertEqual(count, 0)

    def test_should_link_receives_preceding_text(self):
        seen = []
        linkify.replace_bare("A met Lenox. B met Lenox.", "Lenox", "/lenox/", lambda before: seen.append(before) or True)
        self.assertEqual(seen, ["A met ", "A met Lenox. B met "])

    def test_should_link_can_refuse(self):
        text, count = linkify.replace_bare("Lenox", "Lenox", "/lenox/", lambda before: False)
        self.assertEqual(text, "Lenox")
        self.assertEqual(count, 0)


class TestResolveSharedName(unittest.TestCase):
    candidates = {
        "lawrence-effingham-1760-1800": ["Effingham Lawrence (1760–1800)", "](/lawrence-effingham-1760-1800/)"],
        "lawrence-effingham-1779-1850": ["Effingham Lawrence (1779–1850)", "](/lawrence-effingham-1779-1850/)"],
    }

    def test_picks_dated_mention(self):
        before = "Judge Effingham Lawrence (1779–1850) married. Later "
        self.assertEqual(linkify.resolve_shared_name(before, self.candidates), "lawrence-effingham-1779-1850")

    def test_picks_most_recent_mention(self):
        before = "Effingham Lawrence (1760–1800) was the father of Effingham Lawrence (1779–1850). Later "
        self.assertEqual(linkify.resolve_shared_name(before, self.candidates), "lawrence-effingham-1779-1850")

    def test_existing_link_identifies_candidate(self):
        before = "builder [Judge Lawrence](/lawrence-effingham-1760-1800/) and then "
        self.assertEqual(linkify.resolve_shared_name(before, self.candidates), "lawrence-effingham-1760-1800")

    def test_returns_none_without_identifying_mention(self):
        self.assertIsNone(linkify.resolve_shared_name("Nothing relevant here. ", self.candidates))


class TestMain(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.original_dir = linkify.ARTICLES_DIR
        linkify.ARTICLES_DIR = self.dir

    def tearDown(self):
        linkify.ARTICLES_DIR = self.original_dir
        self.tmp.cleanup()

    def write(self, slug, content):
        (self.dir / f"{slug}.md").write_text(content, encoding="utf-8")

    def run_linkify(self, slug):
        with redirect_stdout(io.StringIO()):
            linkify.main()
        return (self.dir / f"{slug}.md").read_text(encoding="utf-8")

    def test_longer_name_wins_over_name_inside_it(self):
        self.write("lawrence-john-1685-1765", "# Lawrence, John (1685–1765)\n")
        self.write("lawrence-john-lawrence-1785-1849", "# Lawrence, John Lawrence (1785–1849)\n")
        self.write("smith-jane", "# Smith, Jane\n\nHer sons included John Lawrence Lawrence (1785–1849).\n")
        text = self.run_linkify("smith-jane")
        self.assertIn("[John Lawrence Lawrence (1785–1849)](/lawrence-john-lawrence-1785-1849/)", text)
        self.assertNotIn("[John Lawrence](", text)

    def test_shared_name_follows_context(self):
        self.write("lawrence-effingham-1760-1800", "# Lawrence, Effingham (1760–1800)\n")
        self.write("lawrence-effingham-1779-1850", "# Lawrence, Effingham (1779–1850)\n")
        self.write(
            "bay-lawn",
            "# Bay Lawn\n\nBuilt by Effingham Lawrence. Later, Effingham Lawrence (1779–1850) bought it, "
            "and Effingham Lawrence lived there.\n",
        )
        text = self.run_linkify("bay-lawn")
        self.assertIn("Built by Effingham Lawrence. Later", text)
        self.assertIn("and [Effingham Lawrence](/lawrence-effingham-1779-1850/) lived there.", text)
        self.assertNotIn("/lawrence-effingham-1760-1800/", text)

    def test_running_twice_adds_nothing(self):
        self.write("lenox", "# Lenox\n")
        self.write("alexandre-cynthia-lenox-banks-1944", "# Alexandre, Cynthia Lenox Banks (1944– )\n")
        self.write("smith-jane", "# Smith, Jane\n\nShe met Cynthia Lenox Banks Alexandre in Lenox.\n")
        first = self.run_linkify("smith-jane")
        second = self.run_linkify("smith-jane")
        self.assertEqual(first, second)
        self.assertNotIn("[Cynthia [", first)


if __name__ == "__main__":
    unittest.main()
