import csv
import json
import re
import unittest
from pathlib import Path

from web.build import build


class MonitorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = build()
        cls.monitor = json.loads(
            re.search(r'<script id="study" type="application/json">([^<]+)</script>', cls.html)[1]
        )["monitor"]

    def test_all_models_and_example(self):
        # Independent aggregation, including the comparison shown on initial load.
        cells = {}
        source = Path(__file__).resolve().parents[1] / "data" / "daily.csv"
        with source.open(newline="", encoding="utf-8") as stream:
            for row in csv.DictReader(stream):
                key = (row["day"], row["model"])
                cells.setdefault(key, []).append((float(row["full"]), float(row["naive"])))
        days = sorted({d for d, model in cells})
        monitor = self.monitor
        self.assertEqual(days, monitor["days"])
        self.assertEqual(len(days), 656)
        self.assertEqual(len(set(monitor["names"])), 15)
        losses = dict(zip(monitor["names"], monitor["values"]))
        for name, series in losses.items():
            self.assertEqual(len(series), 656)
            for i, day in enumerate(days):
                group = cells[day, name]
                self.assertEqual(len(group), 3)
                self.assertAlmostEqual(series[i], sum(x for x, y in group)/3, places=9)
                self.assertAlmostEqual(monitor["naive"][i], sum(y for x, y in group)/3, places=9)
        gap = [y - x for x, y in zip(losses["ExtraTrees"], losses["OLS"])]
        self.assertEqual(sum(x > 0 for x in gap), 401)
        self.assertEqual(sum(x > 0 for x in gap[-120:]), 29)
        self.assertAlmostEqual(sum(gap[-120:])/120, -0.867532222826, places=9)

    def test_private_by_default(self):
        self.assertIn("connect-src 'none'", self.html)
        for term in ["fetch(", "localStorage", "sessionStorage", "<script src=", "<!--MONITOR"]:
            self.assertNotIn(term, self.html)
        self.assertIn('id="healthReport"', self.html)
        self.assertIn('id="researchTools"', self.html)
        self.assertIn('id="scheduleTools"', self.html)
        self.assertIn('id="moreTools"', self.html)
