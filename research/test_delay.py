"""Reconstruct availability by date strings and solve ridge by least squares."""
import csv
import json
import unittest

import numpy as np

from research import delay, waiting


class TestDelay(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(19)
        self.t = np.arange(320)
        self.x = rng.normal(size=(320, 2))
        self.y = rng.normal(size=320)

    def run_model(self):
        return delay.predict(self.t, self.t + 20, self.y, self.x)

    def test_boundaries(self):
        pred = self.run_model()
        # Origin 79 has 60 outcomes. Training origins 79..178 mature by 198.
        self.assertTrue(np.isnan(pred[:198]).all())
        self.assertTrue(np.isfinite(pred[198:]).all())
        self.assertAlmostEqual(pred[198, 0], self.y[119:179].mean())
        self.y[178] += 60
        self.assertAlmostEqual(self.run_model()[198, 0], pred[198, 0]+1)

    def test_as_of_only(self):
        before = self.run_model()
        self.y[231:] *= -100
        self.x[251:] += 100
        after = self.run_model()
        np.testing.assert_array_equal(before[:251], after[:251])
        self.assertNotEqual(before[251, 0], after[251, 0])

    def test_gapped_calendar(self):
        self.t[212:] += 20
        self.assertAlmostEqual(self.run_model()[212, 0], self.y[152:212].mean())
        self.t[212] = self.t[211]
        with self.assertRaises(ValueError):
            self.run_model()

    def test_no_increment_for_constant_input(self):
        self.x[:] = 1
        out = self.run_model()
        np.testing.assert_allclose(out[:, 1], out[:, 2], atol=1e-12)

    def test_waiting_excludes_pending_results(self):
        self.t[220:] += 20
        for wait in waiting.WAITS:
            before = delay.predict(self.t, self.t+20, self.y, wait=wait)
            for idx in (210, 220, 255):
                observed = np.flatnonzero(self.t + 20 <= self.t[idx]+wait)
                self.assertLess(observed[-1], idx)
                self.assertEqual(before[idx, 0], self.y[observed[-1]])
                changed = self.y.copy()
                changed[observed[-1]+1:] -= 200
                after = delay.predict(self.t, self.t+20, changed, wait=wait)
                np.testing.assert_array_equal(before[:idx+1], after[:idx+1])
        for bad in (-1, 20, 21):
            with self.assertRaises(ValueError):
                delay.predict(self.t, self.t+20, self.y, wait=bad)

    def test_waiting_replication(self):
        # Rebuild the exchange calendar from both sets of actual ISO dates,
        # including the sessions with no origins between annual folds.
        with delay.INPUTS.open() as stream:
            rows = list(csv.DictReader(stream))
        calendar = sorted({r[k] for r in rows for k in ("day", "known")})
        days, y = delay.gains()
        t, _ = delay.inputs(days)
        np.testing.assert_array_equal(t, [calendar.index(d) for d in days])
        out = waiting.study()
        self.assertEqual(out, json.loads(waiting.RESULT.read_text()))
        test = np.flatnonzero(np.array(days) >= "2025")
        for wait in waiting.WAITS:
            features, independent = [], []
            for i, row in enumerate(rows):
                end = calendar[calendar.index(row["day"])+wait]
                known = np.array([p["known"] <= end for p in rows])
                values = y[known]
                current = ([values[-1], values[-20:].mean(), values[-60:].mean()]
                           if len(values) >= 60 else [np.nan]*3)
                features.append(current)
                if i not in test:
                    continue
                mask = known[:i] & np.isfinite(np.array(features[:i])[:, 0])
                train, target = np.array(features[:i])[mask], y[:i][mask]
                z = (train-train.mean(0))/train.std(0)
                fit = np.linalg.lstsq(np.vstack([z, np.eye(3)*np.sqrt(.1*len(z))]),
                                      np.r_[target-target.mean(), np.zeros(3)], rcond=None)[0]
                independent.append([current[0], target.mean() +
                                    (current-train.mean(0))/train.std(0) @ fit])
            np.testing.assert_allclose(delay.predict(t, t+20, y, wait=wait)[test],
                                       independent, atol=1e-10)
        self.assertEqual(out["total"]["0"]["history"],
                         json.loads(delay.RESULT.read_text())["total"]["history"])

    def test_replication(self):
        days, y = delay.gains()
        origin, x = delay.inputs(days)
        with delay.INPUTS.open() as stream:
            known = [row['known'] for row in csv.DictReader(stream)]
        features, actual, ready, preds = [], [], [], []
        for i, day in enumerate(days):
            values = [a for a, date in zip(y, known) if date <= day]
            if len(values) < 60:
                continue
            current = [values[-1], np.mean(values[-20:]), np.mean(values[-60:]), *x[i]]
            if day >= "2025":
                ok = np.array(ready) <= day
                truth = np.array(actual)[ok]
                row = [current[2]]
                for k in (3, 5):
                    a = np.array(features)[ok, :k]
                    z = (a-a.mean(0))/a.std(0)
                    # Augmented least squares with unpenalized intercept.
                    design = np.vstack((np.c_[np.ones(len(a)), z],
                                        np.c_[np.zeros(k), np.eye(k)*np.sqrt(.1*len(a))]))
                    fit = np.linalg.lstsq(design, np.r_[truth, np.zeros(k)], rcond=None)[0]
                    row.append(np.r_[1, (current[:k]-a.mean(0))/a.std(0)] @ fit)
                preds.append(row)
            features.append(current)
            actual.append(y[i])
            ready.append(known[i])
        self.assertEqual(len(preds), 434)
        np.testing.assert_allclose(delay.predict(origin, origin+20, y, x)[-434:],
                                   preds, atol=1e-10)
        result = delay.evaluate(days, origin, y, x)
        self.assertEqual(result, json.loads(delay.RESULT.read_text()))
        self.assertEqual(result["high"], {"n": 0})
        for name in delay.NAMES:
            row = result["total"][name]
            self.assertEqual(row["caught"] + row["false"], row["flagged"])
            self.assertEqual(row["caught"] + row["missed"], result["total"]["losses"])


if __name__ == "__main__":
    unittest.main()
