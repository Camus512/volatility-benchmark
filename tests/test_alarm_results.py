import json
import unittest
from pathlib import Path

from web.build import build


class TestSimulation(unittest.TestCase):
    def test_snapshot(self):
        data = json.loads((Path(__file__).resolve().parents[1] / "data/alarms.json").read_text())
        self.assertEqual(data["paths"], 40000)
        n = data["paths"]
        self.assertEqual(set(data["scenarios"]), {"iid", "ar", "overlap"})
        for world in data["scenarios"].values():
            prev = None
            for t in ("1", "5", "10"):
                v = world["targets"][t]
                self.assertTrue(max(v["false"].values()) <= v["union"] <= sum(v["false"].values()))
                for m in ("mean20", "mean60", "ewma", "cusum"):
                    if prev:
                        self.assertLess(v["cutoff"][m], prev["cutoff"][m])
                        self.assertGreaterEqual(v["false"][m], prev["false"][m])
                    self.assertLess(abs(v["false"][m]/n - int(t)/100), .01)
                    for case in ("gone", "reverse", "gradual"):
                        r = v["changes"][case][m]
                        self.assertEqual(r["early"], v["changes"]["gone"][m]["early"])
                        self.assertEqual(r["early"]+r["eligible"], n)
                        self.assertTrue(0 <= r["hit20"] <= r["hit60"] <= r["eligible"]-r["miss"])
                        self.assertTrue(1 <= r["median"] <= 126 and 1 <= r["capped"] <= 126)
                for change in v["changes"].values():
                    p = change["paired"]
                    difference = change["cusum"]["hit60"] - change["mean60"]["hit60"]
                    self.assertEqual(difference, p["cusumOnly"]-p["mean60Only"])
                    self.assertAlmostEqual(p["difference"], difference/n)
                    self.assertTrue(p["low"] <= difference/n <= p["high"])
                prev = v
        self.assertEqual(data["scenarios"]["ar"]["targets"]["5"]["changes"]["reverse"]
                         ["paired"]["difference"], -.0423)
        html = build()
        self.assertIn('id="alertStudy"', html)
        self.assertIn('id="alarmReplay"', html)
        self.assertNotIn("<!--ALARMS-->", html)
