"""Run with python -m unittest research.test_alarms after installing NumPy."""
import unittest

import numpy as np

from research import alarms


class TestAlarms(unittest.TestCase):
    def test_stationary_noise(self):
        for kind, rho in zip(alarms.KINDS, (0, .5, .95)):
            x = alarms.noise(np.random.default_rng(0), 1000, kind)
            self.assertEqual(x.shape, (1000, 504))
            self.assertAlmostEqual(x.mean(), 0, delta=.025)
            self.assertAlmostEqual(x.var(), 1, delta=.025)
            self.assertAlmostEqual(x[:, 0].var(), 1, delta=.12)
            self.assertAlmostEqual(np.mean(x[:, 1:] * x[:, :-1]), rho, delta=.025)
            if kind == "overlap":
                self.assertAlmostEqual(np.mean(x[:, 20:] * x[:, :-20]), 0, delta=.025)

    def test_changes_and_controls(self):
        x = np.ones((1, 504))
        for case, start, end in [("gone", 1., 1.), ("reverse", .75, .75),
                                 ("gradual", 1.25-.5/60, .75), ("scale", 1.75, 1.75)]:
            g = alarms.shifted(x, case)
            self.assertTrue((g[:, :378] == 1.25).all())
            self.assertAlmostEqual(g[0, 378], start)
            self.assertAlmostEqual(g[0, 437], end)
            self.assertAlmostEqual(g[0, -1], end)
        self.assertTrue((x == 1).all())

    def test_formulas_and_causality(self):
        g = np.random.default_rng(2).normal(0, 1, (4, 504))
        scores = alarms.scores(g)
        alt = g.copy()
        alt[:, 272:] += 1000
        future, scaled = alarms.scores(alt), alarms.scores(7*g + 1)
        for k in alarms.METHODS:
            np.testing.assert_allclose(scores[k][:, :20], future[k][:, :20])
            np.testing.assert_allclose(scores[k], scaled[k], atol=1e-10)
        for i, row in enumerate(g):
            ref = row[:252]
            z = (ref.mean() - row[252:]) / ref.std(ddof=1)
            ew = cu = 0
            for t, v in enumerate(z):
                ew = 0.9 * ew + 0.1 * v
                cu = max(0, cu + v - 0.25)
                self.assertAlmostEqual(scores["ewma"][i,t], ew)
                self.assertAlmostEqual(scores["cusum"][i,t], cu)
                for w in (20,60):
                    observed = scores[f"mean{w}"][i,t]
                    if t+1 < w:
                        self.assertEqual(observed, -np.inf)
                    else:
                        self.assertAlmostEqual(observed, z[t+1-w:t+1].mean())

    def test_endpoints_and_censoring(self):
        values = np.zeros((3,252))
        values[0, -1] = values[1, 0] = 2
        values[2] = 1
        np.testing.assert_array_equal(alarms.first_alarm(values, 1), [252, 1, 253])
        counts = alarms.measures(np.array([126,127,146,147,186,187,252,253]))
        self.assertEqual(counts, dict(early=1, eligible=7, hit20=2, hit60=4, miss=1,
                                      median=40.5, capped=round((1+20+21+60+61+126+126)/7,6)))
        self.assertIsNone(alarms.measures(np.array([126,253]))["median"])
        self.assertIsNone(alarms.measures(np.array([126]))["capped"])
        a = alarms.comparison(np.array([127,186,187,126]),np.array([126,253,127,126]))
        self.assertEqual((a["cusumOnly"],a["mean60Only"],a["difference"]), (2,1,.25))

    def test_disjoint_streams(self):
        x = next(alarms.paths("ar", 0))
        self.assertTrue(np.array_equal(x, next(alarms.paths("ar", 0))))
        self.assertFalse(np.array_equal(x, next(alarms.paths("ar", 1))))
