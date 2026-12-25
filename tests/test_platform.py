"""Study-independent contract tests for the challenge."""

import json
import unittest
from pathlib import Path

from examples.forecast import forecast
from web.build import ROOT, build_lab, checked_recipes


class Platform(unittest.TestCase):
    def test_known_blend(self):
        output = forecast(dict(v5="5", v20="10", v60="20"))
        self.assertEqual(
            output, dict(Blend="12.750000", Slow="20.000000", Fast="5.000000")
        )

    def test_declarative_registry(self):
        data = json.loads((ROOT / "examples/recipes.json").read_text(encoding="utf-8"))
        self.assertEqual(checked_recipes(data), data)
        for name, w in [
            ("V20", [25, 25, 50]),
            ("a", [0, 100, 0]),
            ("Blend", [25, 25, 50]),
            ("abc", [False, 0, 100]),
            ("abc", [0, 1, 100]),
            ("a", [-1, 1, 100]),
            ("abc", [25.0, 25, 50]),
            ("abc", [50, 50]),
            ("=1", [25, 25, 50]),
            ("A", [25, 35, 40]),
        ]:
            with self.subTest(name=name, w=w), self.assertRaises(ValueError):
                checked_recipes(data + [dict(name=name, weights=w)])
        with self.assertRaises(ValueError):
            checked_recipes([dict(name="Fake", weights=[25, 35, 40], score=0)])

    def test_offline_artifact(self):
        lab = build_lab()
        self.assertEqual(
            (Path(ROOT) / "docs/lab.html").read_text(encoding="utf-8"), lab
        )
        self.assertIn("connect-src 'none'", lab)
        self.assertNotIn("<script src=", lab)
        self.assertNotIn("localStorage", lab)
        self.assertNotIn("fetch(", lab)
