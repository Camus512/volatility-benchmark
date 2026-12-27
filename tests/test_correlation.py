import io
import math
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from research import correlation as c
from research.correlation import corr, evaluate, ridge


def prices(n, f):
    return [f(i) for i in range(n)]


class TestCorrelation(unittest.TestCase):
    def test_corr_basic(self):
        self.assertAlmostEqual(corr([1, 2, 3], [2, 4, 6]), 1.0)
        self.assertAlmostEqual(corr([1, 2, 3], [6, 4, 2]), -1.0)
        with self.assertRaises(ValueError):
            corr([1, 1, 1], [1, 2, 3])

    def test_ridge_hand_solvable(self):
        # z = +/-1, y = +/-1. Two observations give slope 2/(2+1).
        self.assertAlmostEqual(
            ridge([[-1, 0, 0], [1, 0, 0]], [-1, 1], [1, 0, 0]), 2 / 3
        )

    def test_ridge_bounds(self):
        feats = [[i, i * i, i % 3] for i in range(10)]
        ys = [1000.0 if i == 0 else 0.0 for i in range(10)]
        self.assertLessEqual(ridge(feats, ys, [100, 10000, 30]), 1.0)
        self.assertGreaterEqual(ridge(feats, ys, [100, 10000, 30]), -1.0)

    def test_ridge_zero_variance(self):
        feats = [[5, 2, 1]] * 4
        self.assertAlmostEqual(ridge(feats, [0.2, 0.4, 0.6, 0.8], [5, 2, 1]), 0.5)

    def _base_dates(self, n):
        return [(date(2000, 1, 1) + timedelta(days=i)).isoformat() for i in range(n)]

    def test_endpoints_and_rows(self):
        n = 2520 + 20 * 61 + 25
        dates = self._base_dates(n)
        left = prices(n, lambda i: 100 + i * 0.01 + math.sin(i * 0.1))
        right = prices(n, lambda i: 200 + math.cos(i * 0.13))
        out = evaluate(dates, left, right)
        # origins start at 2520, every 20, require 50 earlier rows and t+20 exists
        first_scored_origin = 2520 + 20 * 50
        expected_origins = [
            o
            for o in range(2520, n - 20, 20)
            if o >= first_scored_origin and o + 20 <= n - 1
        ]
        self.assertEqual(
            [r["origin"] for r in out], [dates[i] for i in expected_origins]
        )
        for k, r in enumerate(out):
            self.assertEqual(r["end"], dates[expected_origins[k] + 20])
            self.assertEqual(r["origin"], dates[expected_origins[k]])
            self.assertEqual(r["n"], k + 50)

    def test_no_leakage(self):
        n = 2520 + 20 * 55 + 25
        dates = self._base_dates(n)
        left = prices(n, lambda i: 100 + math.sin(i * 0.07))
        right = prices(n, lambda i: 50 + math.cos(i * 0.11))
        base = evaluate(dates, left, right)
        idx = 3520
        left2 = list(left)
        # mutate from first scored origin + 1 onward (including first future)
        for i in range(idx + 1, n):
            left2[i] += 999.0
        mod = evaluate(dates, left2, right)
        # row at fo uses features ending at fo, training rows ending <= fo; unchanged
        self.assertAlmostEqual(base[0]["A"], mod[0]["A"], places=12)
        self.assertAlmostEqual(base[0]["D"], mod[0]["D"], places=12)
        # actual uses t+1..t+20 so it must change
        self.assertNotAlmostEqual(base[0]["actual"], mod[0]["actual"], places=6)

    def test_date_validation(self):
        n = 2520 + 20 * 55 + 25
        dates = self._base_dates(n)
        left = prices(n, lambda i: 100 + i * 0.001)
        right = prices(n, lambda i: 100 + i * 0.002)
        bad = list(dates)
        bad[5], bad[6] = bad[6], bad[5]
        with self.assertRaises(ValueError):
            evaluate(bad, left, right)
        with self.assertRaises(ValueError):
            evaluate(dates, left[:-1], right)
        with self.assertRaises(ValueError):
            evaluate(dates, left, right[:-1])
        left0 = list(left)
        left0[3] = 0.0
        with self.assertRaises(ValueError):
            evaluate(dates, left0, right)


class TestCustom(unittest.TestCase):
    def test_cli_custom(self):
        with tempfile.TemporaryDirectory() as d:
            src, dst = Path(d) / "my.csv", Path(d) / "out.csv"
            rows = ["date,left,right"] + [
                f"{date(2000, 1, 1) + timedelta(days=i)},{100 + math.sin(i / 7):.6f},{120 + math.cos(i / 8):.6f}"
                for i in range(3541)
            ]
            src.write_text("\n".join(rows) + "\n")
            buf = io.StringIO()
            with (
                patch(
                    "sys.argv", ["correlation.py", str(src), "--custom", "-o", str(dst)]
                ),
                redirect_stdout(buf),
            ):
                self.assertEqual(c.main(), 0)
            lines = dst.read_text().splitlines()
            self.assertEqual(lines[0], "pair,origin,end,n,A,B,C,D,actual")
            self.assertEqual(len(lines), 2)
            self.assertEqual(
                lines[1].split(",")[:4],
                ["CUSTOM", rows[3521].split(",")[0], rows[3541].split(",")[0], "50"],
            )

    def test_duplicate_date_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "dup.csv"
            p.write_text("date,left,right\n2021-01-01,101,121\n2021-01-01,102,122\n")
            with self.assertRaises(ValueError):
                c.read_custom(p)


class TestPublishedPanel(unittest.TestCase):
    def test_issued_forecasts_and_offsets(self):
        import csv

        data = Path(__file__).resolve().parents[1] / "data"
        with (data / "correlation.csv").open() as f:
            panel = list(csv.DictReader(f))
        with (data / "correlation_starts.csv").open() as f:
            summary = list(csv.DictReader(f))
        self.assertEqual([int(r["offset"]) for r in summary], list(range(20)))
        self.assertEqual(len(panel), 507)
        self.assertEqual(len({(r["origin"], r["pair"]) for r in panel}), 507)
        for pair in ("USD-GBP", "USD-JPY", "GBP-JPY"):
            seq = [r for r in panel if r["pair"] == pair]
            self.assertEqual([int(r["n"]) for r in seq], list(range(50, 219)))
            self.assertEqual(
                [r["origin"] for r in seq[1:]], [r["end"] for r in seq[:-1]]
            )
        numeric = [
            {k: float(r[k]) for k in ("A", "B", "C", "D", "actual")} for r in panel
        ]
        for k, v in c.errors(numeric).items():
            self.assertAlmostEqual(float(summary[0][k]), v, places=7)
        for r in summary:
            self.assertIn(int(r["periods"]), (168, 169))
            self.assertLess(float(r["M"]), float(r["D"]))
            self.assertLess(float(r["D"]), min(float(r[k]) for k in "ABC"))
