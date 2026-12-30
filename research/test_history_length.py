"""Optional reproducibility checks with NumPy and arch 9.0.0."""
import json
import unittest

import numpy as np
from arch.bootstrap import StationaryBootstrap

from research import history_length as study


class TestHistory(unittest.TestCase):
    def test_reference_only_limit_and_rank(self):
        ref = np.random.default_rng(12).standard_normal(504)
        length, limit = study.estimate(ref, 529)
        self.assertGreaterEqual(length, 1)
        # Independent direct rolling means on the resampled series.
        sample = StationaryBootstrap(length, np.tile(ref, 2), seed=529)
        peaks = []
        for _, __ in sample.bootstrap(study.B):
            draw = ref[sample.index[:756] % len(ref)]
            train = draw[:504]
            low = np.convolve(draw[504:], np.ones(60)/60, mode="valid").min()
            peaks.append((train.mean()-low)/train.std(ddof=1))
        self.assertAlmostEqual(sorted(peaks)[379], limit)

    def test_statistics_and_pairing(self):
        result = json.loads(study.OUTPUT.read_text())
        for kind in study.KINDS:
            x = study.paths(kind)
            rows = result['noise'][kind]
            for n in study.REFS:
                r = rows[str(n)]
                self.assertEqual(r["false"], rows["252"]["false"] +
                                 r["new_vs_252"] - r["cleared_vs_252"])
                self.assertEqual(study.wilson(r["false"]), r["wilson95"])
                ref, test = x[:5, -n-252:-252], x[:5, -252:]
                low = np.array([test[:, i:i+60].mean(1) for i in range(193)]).min(0)
                np.testing.assert_allclose(study.peak(x[:5, -n-252:]),
                                           (ref.mean(1)-low)/ref.std(1, ddof=1))


if __name__ == "__main__":
    unittest.main()
