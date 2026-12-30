"""Check boundary weighting, calendar indexing and the vectorized detector."""
import json
import unittest
from statistics import mean, stdev

import numpy as np

from research import slow


def scalar(path):
    ref, monitor = path[:252], path[252:]
    mu, sigma = mean(ref), stdev(ref)
    drop, loss = [], []
    rolling = {k: [] for k in slow.METHODS}
    ewma = old = small = streak = 0
    for v in monitor:
        z = (mu - v) / sigma
        drop.append(z)
        loss.append(v < 0)
        streak = streak+1 if v < 0 else 0
        ewma = .9*ewma + .1*z
        old = max(0, old+z-.25)
        small = max(0, small+z-.125)
        rolling["streak"].append(streak)
        rolling["loss50"].append(sum(loss[-50:]) if len(loss)>=50 else -np.inf)
        rolling["mean60"].append(sum(drop[-60:])/60 if len(drop)>=60 else -np.inf)
        rolling["ewma"].append(ewma)
        rolling["cusum"].append(old)
        rolling["small"].append(small)
    return rolling


class TestSlow(unittest.TestCase):
    def test_alarms(self):
        x = np.random.default_rng(4).normal(size=(5,504))
        x[0,252:]=0
        x[1,252:]=-1
        x[2,252:]=np.tile([-1, 0, 1],84)
        scores = slow.scores(x)
        for i,row in enumerate(x):
            for key,values in scalar(row.tolist()).items():
                np.testing.assert_allclose(scores[key][i], values, atol=1e-11)
        self.assertEqual(scores["streak"][0].max(),0)
        self.assertEqual(slow.first(scores["loss50"],49)[1],50)
        self.assertEqual(slow.first(scores["loss50"],50)[1],253)

    def test_schedules(self):
        x = np.zeros((1,504))
        fade = slow.change(x, "fade")[0,252:]
        self.assertTrue(np.all(fade[:126]==.25))
        self.assertAlmostEqual(fade[126], .25*59/60)
        self.assertAlmostEqual(fade[184], .25/60)
        self.assertTrue(np.all(fade[185:]==0))
        brief = slow.change(x,"brief")[0,252:]
        np.testing.assert_array_equal(np.flatnonzero(brief<0),np.arange(126,136))
        self.assertEqual(slow.counts(np.array([1,126,127,186,187,252,253])),
                         dict(early=2,hit60=2,hit126=4,silent=1))

    def test_integer_boundary(self):
        for x in (np.array([2]*90 + [3]*8 + [4]*2), np.full(100,50)):
            b=slow.boundary(x,True)
            q,w=b["limit"],b["loose_weight"]
            self.assertAlmostEqual((1-w)*(x>q).mean()+w*(x>=q).mean(),.05)
        # First loose alarm can predate the change, while a strict alarm
        # correctly detects it. Mix path outcomes, never just final maxima.
        d = {"small":np.array([130,253]), "streak":np.array([150,253]),
             "streak_loose":np.array([100,253])}
        gap=slow.contrast(d, {"streak":{"loose_weight":.2}}, "streak")
        self.assertAlmostEqual(gap["difference"],.1)

    def test_report(self):
        data=json.loads(slow.OUTPUT.read_text())
        self.assertEqual(data["paths"],slow.N)
        for world in data["worlds"].values():
            for k, v in world["matched"].items():
                self.assertLess(abs(v["healthy"]/slow.N - .05), .006)
                for case in ("fade","reverse"):
                    r=v[case]
                    self.assertAlmostEqual(r["early"]+r["hit126"]+r["silent"],slow.N)
                    self.assertLessEqual(r["hit60"],r["hit126"])
                self.assertEqual(v["fade"]["early"],v["reverse"]["early"])
                if k!="small":
                    diff=world["matched"]["small"]["fade"]["hit126"]-v["fade"]["hit126"]
                    self.assertAlmostEqual(diff/slow.N,world["paired"][k]["difference"])
