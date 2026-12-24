"""No optional dependencies or market data required."""

import csv
import unittest
from math import isfinite

from volbench import compare
from volbench.__main__ import DATA, board, synthetic


def row(day, asset, y, b, c):
    return dict(day=day, asset=asset, actual=y, baseline=b, candidate=c)


class PairedForecasts(unittest.TestCase):
    def setUp(self):
        self.rows = list(synthetic())

    def test_weight_dates_equally(self):
        few = [row("2025-01-01", "A", 3, 6, 3)] + [
            row("2025-01-02", str(i), 2, 2, 3) for i in range(100)
        ]
        result = compare(few)
        self.assertEqual((result["days"], result["observations"]), (2, 101))
        self.assertEqual(result["baseline_mae"], 1.5)
        self.assertEqual(result["candidate_mae"], 0.5)
        self.assertEqual(result["gain"], 1)
        self.assertIsNone(result["gain_ci95"])

    def test_reversing_rows_and_renaming_assets(self):
        changed = [dict(r, asset=r["asset"] + "x") for r in self.rows[::-1]]
        self.assertEqual(compare(self.rows, reps=101), compare(changed, reps=101))

    def test_swapping_methods_reverses_gain_and_interval(self):
        normal = compare(self.rows, reps=201)
        swapped = compare(
            [
                dict(r, baseline=r["candidate"], candidate=r["baseline"])
                for r in self.rows
            ],
            reps=201,
        )
        self.assertAlmostEqual(normal["gain"], -swapped["gain"])
        for x, y in zip(normal["gain_ci95"], reversed(swapped["gain_ci95"])):
            self.assertAlmostEqual(x, -y)

    def test_unit_change(self):
        scaled = [
            dict(
                r,
                actual=2 * r["actual"],
                baseline=2 * r["baseline"],
                candidate=2 * r["candidate"],
            )
            for r in self.rows
        ]
        a, b = compare(self.rows, reps=100), compare(scaled, reps=100)
        self.assertAlmostEqual(a["gain"] * 2, b["gain"])
        self.assertAlmostEqual(a["gain_pct"], b["gain_pct"])

    def test_zero_reference_and_block_boundary(self):
        days = [dict(r, baseline=r["actual"], candidate=r["actual"]) for r in self.rows]
        self.assertIsNone(compare(days[:117])["gain_ci95"])
        out = compare(days[:120], reps=100)
        self.assertIsNone(out["gain_pct"])
        self.assertEqual(out["gain_ci95"], (0.0, 0.0))

    def test_invalid_pairs(self):
        r = self.rows[0]
        for values in (
            [],
            [{}],
            [r, r],
            [r, dict(r, asset=" " + r["asset"])],
            [dict(r, day="2025-02-29")],
            [dict(r, asset="  ")],
            *[[dict(r, actual=v)] for v in ("inf", "NaN", -1, None, False, "")],
        ):
            with self.assertRaises(ValueError):
                compare(values)

    def test_parameters(self):
        for kw in [dict(block=0), dict(block=True), dict(reps=99), dict(block=2.5)]:
            with self.assertRaises(ValueError):
                compare(self.rows, **kw)


class Publication(unittest.TestCase):
    def read(self, filename):
        with (DATA / filename).open(encoding="utf-8", newline="") as f:
            return list(csv.DictReader(f))

    def test_all_sixteen_leaderboards(self):
        data = self.read("summary.csv")
        self.assertEqual(len(data), 240)
        for pool in ["all", "csi300", "csi500", "csi1000"]:
            for year in ["all", "2024", "2025", "2026"]:
                rows = [r for r in data if r["pool"] == pool and r["year"] == year]
                self.assertEqual(len(rows), 15)
                for i, (a, model, b) in enumerate(board(pool, year)):
                    self.assertEqual(model, rows[i]["model"])
                    self.assertAlmostEqual(a, float(rows[i]["mae"]), places=9)
                    self.assertAlmostEqual(b, float(rows[i]["mae_noD"]), places=9)

    def test_coverage(self):
        w = self.read("windows.csv")
        self.assertEqual(len(w), 9)
        self.assertTrue(
            all(
                r["train_end"] < r["first_signal"] <= r["last_signal"] < r["last_label"]
                and r["last_label"][:4] == r["year"]
                for r in w
            )
        )
        self.assertEqual(sum(int(r["test_rows"]) for r in w), 1145933)
        dates = {}
        counts = {}
        for r in self.read("daily.csv"):
            self.assertTrue(
                all(
                    isfinite(float(r[k])) and float(r[k]) >= 0
                    for k in ("full", "ablated", "full_mse", "ablated_mse")
                )
            )
            if r["model"] == "OLS":
                dates.setdefault(r["pool"], set()).add(r["day"])
                key = r["pool"], r["day"][:4]
                counts[key] = counts.get(key, 0) + int(r["n"])
        self.assertEqual(len(dates), 3)
        self.assertTrue(
            all(len(d) == 656 and d == dates["csi300"] for d in dates.values())
        )
        self.assertEqual(
            counts, {(r["pool"], r["year"]): int(r["test_rows"]) for r in w}
        )

    def test_pooled_comparisons(self):
        rows = self.read("intervals.csv")
        self.assertEqual(len(rows), 58)
        for length in ["20", "40"]:
            block = [r for r in rows if r["block"] == length]
            self.assertEqual(len(block), 29)
            self.assertTrue(
                all(float(r["p"]) <= float(r["p_holm"]) <= 1 for r in block)
            )
            successes = [
                r for r in block if float(r["gain"]) > 0 and float(r["p_holm"]) < 0.05
            ]
            self.assertEqual({r["metric"] for r in successes}, {"D"})
            self.assertEqual(len(successes), 14)


if __name__ == "__main__":
    unittest.main()
