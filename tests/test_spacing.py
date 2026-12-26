"""Check schedule arithmetic against hand calculations and an independent SQL query."""

import csv
import json
import sqlite3
import unittest
from research.spacing import analyze, study, ROOT


class ScheduleTest(unittest.TestCase):
    def test_synthetic(self):
        rows = []

        def add(day, model, pool, n, full, abl):
            rows.append(
                {
                    "day": day,
                    "model": model,
                    "pool": pool,
                    "n": n,
                    "full": full,
                    "ablated": abl,
                }
            )

        # 2024: three dates
        for d in ("2024-01-02", "2024-01-03", "2024-01-04"):
            add(d, "M", "csi300", 300, 1.0, 1.3)
            add(d, "M", "csi500", 500, 2.0, 2.6)  # differing n ignored by equal pooling
            add(d, "M", "csi1000", 1000, 4.0, 4.3)
            add(d, "OLS", "csi300", 300, 1.5, 1.5)
            add(d, "OLS", "csi500", 500, 2.5, 2.5)
            add(d, "OLS", "csi1000", 1000, 3.5, 3.5)
        # 2025: two dates
        for d in ("2025-01-02", "2025-01-03"):
            add(d, "M", "csi300", 300, 0.3, 0.6)
            add(d, "M", "csi500", 500, 0.6, 0.9)
            add(d, "M", "csi1000", 1000, 0.9, 1.2)
            add(d, "OLS", "csi300", 300, 0.5, 0.5)
            add(d, "OLS", "csi500", 500, 0.5, 0.5)
            add(d, "OLS", "csi1000", 1000, 0.5, 0.5)

        out = analyze(rows, horizon=2)
        self.assertEqual(out, analyze(reversed(rows), horizon=2))
        idx = {(r["model"], r["offset"]): r for r in out}
        for slot, n, d, alg in [
            (0, 3, 1.1 / 3, (2 / 6 - 0.1) / 3),
            (1, 2, 0.35, (1 / 6 - 0.1) / 2),
        ]:
            record = idx["M", slot]
            self.assertEqual(record["days"], n)
            self.assertAlmostEqual(record["feature_bp"], d)
            self.assertAlmostEqual(record["algorithm_bp"], alg)
        # invalid records
        bad = []
        bad.append(rows + [dict(rows[0])])  # duplicate
        bad.append(
            [
                r
                for r in rows
                if not (
                    r["day"] == "2024-01-04"
                    and r["model"] == "M"
                    and r["pool"] == "csi300"
                )
            ]
        )  # missing
        nanrow = [dict(rows[0])]
        nanrow[0]["full"] = float("nan")
        bad.append(nanrow + rows[1:])
        bad.append([dict(rows[0], n=999)] + rows[1:])
        for b in bad:
            with self.assertRaises(ValueError):
                analyze(b, horizon=2)

    def test_schedules_recover_published_mae(self):
        data = study()
        self.assertEqual(len(data), 300)
        with (ROOT / "data/summary.csv").open() as f:
            summary = {
                r["model"]: r
                for r in csv.DictReader(f)
                if r["pool"] == r["year"] == "all"
            }
        for name, overall in summary.items():
            slots = [r for r in data if r["model"] == name]
            self.assertEqual([r["offset"] for r in slots], list(range(20)))
            n = sum(r["days"] for r in slots)
            self.assertEqual(n, int(overall["days"]))
            for field, key in [("feature_bp", "d_gain"), ("algorithm_bp", "ols_gain")]:
                pooled = sum(r[field] * r["days"] for r in slots) / n
                self.assertAlmostEqual(pooled, float(overall[key]), places=8)

    def test_notebook_independent_sql(self):
        notebook = json.loads(
            (ROOT / "research/replicate.ipynb").read_text(encoding="utf8")
        )
        query = next(
            "".join(c["source"])
            for c in notebook["cells"]
            if c["metadata"].get("tags") == ["spacing-sql"]
        )
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE daily(day,model,full REAL,ablated REAL)")
        with (ROOT / "data/daily.csv").open() as f:
            db.executemany(
                "INSERT INTO daily VALUES (?,?,?,?)",
                (
                    (r["day"], r["model"], r["full"], r["ablated"])
                    for r in csv.DictReader(f)
                ),
            )
        observed = db.execute(query.split('"""')[1]).fetchall()
        expected = study()
        self.assertEqual(len(observed), len(expected))
        for (m, o, n, d, a), r in zip(observed, expected):
            self.assertEqual((m, o, n), (r["model"], r["offset"], r["days"]))
            self.assertAlmostEqual(d, r["feature_bp"], places=9)
            self.assertAlmostEqual(a, r["algorithm_bp"], places=9)
