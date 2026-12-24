"""Run directly with the optional scientific stack installed."""

import unittest

import numpy as np
from score import holm, paired
from source import eligible, features, volatility


class Specifications(unittest.TestCase):
    def test_volatility(self):
        prices = np.tile(np.arange(1.0, 23.0), (3, 1))[:, :21]
        prices[1, 1] = np.nan
        prices[2, -1] = 0
        out = volatility(prices)
        self.assertAlmostEqual(out[0], np.std(1 / np.arange(1.0, 21.0)))
        self.assertTrue(np.isnan(out[1:]).all())

    def test_year_boundary(self):
        days = np.array(
            ["2024-12-30", "2024-12-31", "2025-01-02"], dtype="datetime64[D]"
        )
        np.testing.assert_array_equal(eligible(days, 1), [True, False, False])

    def test_rank_block_and_ties(self):
        ids = np.arange(26)[::-1]
        x, keep = features(ids, np.ones((26, 5)), np.full(26, 0.01))
        np.testing.assert_allclose(x[0], [100, 10000, 0, 0, 0.5])
        np.testing.assert_array_equal(ids[~keep], [25])

    def test_paired_draws_and_holm(self):
        np.testing.assert_allclose(holm([0.03, 0.01, 0.5]), [0.06, 0.03, 0.5])
        v = np.random.default_rng(7).normal(size=200)
        a = paired(np.column_stack([v + 4, -v - 4, v * 0]), [100, 100], reps=999)
        self.assertAlmostEqual(a[0, 3], 0.001)
        self.assertAlmostEqual(a[0, 1], -a[1, 2])
        self.assertEqual(a[2, 4], 1.0)


if __name__ == "__main__":
    unittest.main()
