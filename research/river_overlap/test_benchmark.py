import csv
import unittest
from datetime import date, timedelta

import numpy as np
from river import drift

from research import delay
from research.river_overlap import benchmark as b
from research.river_overlap import run


class Streams(unittest.TestCase):
    def test_complete_windows_against_direct_sums(self):
        z = b.shocks(7, 21)
        for h in (1, 5, 20):
            expected = [[sum(row[i - h : i]) > 0 for i in range(20, 272)] for row in z]
            np.testing.assert_array_equal(b.losses(z, h), expected)

    def test_change_is_applied_to_origins_without_backdating(self):
        z = np.full((1, 271), -0.249)
        for change, expected in (("abrupt", 127), ("gradual", 156)):
            row = b.losses(z, 1, change)[0]
            self.assertEqual(np.flatnonzero(row)[0] + 1, expected)
            self.assertTrue(row[expected - 1 :].all())
        self.assertFalse(b.losses(z, 1).any())

    def test_triplets_are_paired_and_use_separate_holdouts(self):
        z = b.shocks(20, 11)
        np.testing.assert_array_equal(z, b.shocks(20, 11))
        self.assertFalse(np.array_equal(z, b.shocks(20, 10)))
        stable, step, gradual = [
            b.losses(z, 20, k) for k in ("stable", "abrupt", "gradual")
        ]
        for other in step, gradual:
            np.testing.assert_array_equal(stable[:, :126], other[:, :126])
        self.assertTrue(np.all(stable <= gradual))
        self.assertTrue(np.all(gradual <= step))
        np.testing.assert_array_equal(step[:, 185:], gradual[:, 185:])

    def test_permutations_keep_each_episode_intact(self):
        data = b.losses(b.shocks(9, 21), 20)
        original = data.copy()
        permuted = b.permute(data)
        np.testing.assert_array_equal(permuted.sum(axis=1), original.sum(axis=1))
        np.testing.assert_array_equal(data, original)
        self.assertFalse(np.array_equal(permuted, original))
        np.testing.assert_array_equal(permuted, b.permute(data))

    def test_invalid_scenarios(self):
        for h, kind in ((0, "stable"), (21, "stable"), (1, "shift")):
            with self.assertRaises(ValueError):
                b.losses(b.shocks(2, 10), h, kind)


class Detectors(unittest.TestCase):
    def test_uses_fresh_instance_per_path_and_river_defaults(self):
        paths = np.array([[0] * 126 + [1] * 126, [1] * 252, [0] * 126 + [1] * 126])
        for cls in (drift.ADWIN, drift.PageHinkley):
            actual = b.alarms(cls.__name__, b.DEFAULT[cls.__name__], paths)
            np.testing.assert_array_equal(actual, b.detect(cls, paths))
            self.assertGreater(actual[0], 126)
            self.assertEqual(actual[1], 0)
            self.assertEqual(actual[0], actual[2])

    def test_never_reads_after_first_alarm(self):
        def stream():
            yield from [0] * 126 + [1] * 126
            raise AssertionError("Read after first alarm")

        self.assertTrue(126 < b.first_alarm(drift.ADWIN(), stream()) <= 252)

    def test_streak_start_reset_end_and_absence(self):
        rows = np.array(
            [[1, 1, 1, 0, 1, 1], [1, 1, 0, 1, 1, 1], [1, 1, 0, 1, 1, 0], [0] * 6]
        )
        np.testing.assert_array_equal(b.alarms("streak", 3, rows), [3, 6, 0, 0])
        sweep = b.calibrate("streak", rows)
        for k in (1, 2, 3, 4):
            expected = np.count_nonzero(b.alarms("streak", k, rows))
            self.assertEqual(sweep["any_counts"][sweep["grid"].index(k)], expected)

    def test_calibration_cap_and_ties(self):
        self.assertEqual(b.select([4, 3, 2, 1], [1, 5, 5, 6], 100), 3)
        self.assertEqual(b.select([0.01, 0.1], [0, 0], 40), 0.01)
        self.assertIsNone(b.select([0.1], [1], 19))
        self.assertTrue(
            all(x < y for x, y in zip(b.GRID["ADWIN"], b.GRID["ADWIN"][1:]))
        )
        for key in ("PageHinkley", "streak"):
            self.assertEqual(b.GRID[key], sorted(b.GRID[key], reverse=True))


class Scoring(unittest.TestCase):
    def test_boundaries_and_denominators(self):
        step = np.array([0, 100, 126, 127, 167, 168, 187, 188, 252])
        stable = np.array([0, 100, 126, 0, 167, 127, 0, 0, 0])
        result = b.score(step, stable)
        self.assertEqual(
            [result[k] for k in ("early", "timely", "late", "silent")], [2, 2, 4, 1]
        )
        self.assertEqual(result["median_delay_if_timely"], 40)
        self.assertEqual(result["timely_without_lag"], 4)
        self.assertEqual(result["stable_in_window"], 2)
        self.assertEqual(result["paired"]["difference"], 0)
        self.assertEqual(result["paired"]["left_only"], 1)
        self.assertEqual(result["paired"]["right_only"], 1)

    def test_paired_uncertainty_and_missing_detections(self):
        stable = np.zeros(4, dtype=int)
        result = b.score(np.array([127, 0, 0, 0]), stable)
        paired = result["paired"]
        self.assertEqual(paired["difference"], 0.25)
        self.assertAlmostEqual(paired["ci95"][1], 0.25 + 1.95996398454 * 0.25)
        self.assertIsNone(b.score(stable, stable)["median_delay_if_timely"])
        self.assertGreater(b.false_alarms(stable)["ci95"][1], 0)

    def test_early_alarms_must_match(self):
        with self.assertRaises(ValueError):
            b.score(np.array([120, 0]), np.array([130, 0]))

    def test_data_blind_reference_has_no_paired_lift(self):
        first = b.blind_clock(300)
        self.assertEqual(b.score(first, first)["paired"]["ci95"], [0, 0])
        np.testing.assert_array_equal(first, b.blind_clock(300))

    def test_repeatable_small_run(self):
        result = run.run(12)
        self.assertEqual(run.run(12), result)
        self.assertIn("ADWIN_default", run.summary(result))
        for row in result["paired"].values():
            for scenario in ("abrupt", "gradual"):
                x = row[scenario]
                self.assertEqual(
                    sum(x[k] for k in ("early", "timely", "late", "silent")), 12
                )


class Availability(unittest.TestCase):
    days = ("2026-01-01", "2026-01-02")
    calendar = (
        {"day": "2026-01-01", "known": "2026-01-30"},
        {"day": "2026-01-02", "known": "2026-02-02"},
    )

    def test_gain_sign_and_unpublished_outcome(self):
        then = date.fromisoformat("2026-01-30")
        items = list(run.observations(self.days, [-1, np.nan], self.calendar, then))
        self.assertEqual(items, [("2026-01-01", "2026-01-30", 1)])
        self.assertEqual(
            list(run.observations(self.days, [0, 1], self.calendar))[-1][-1], 0
        )

    def test_reject_misalignment_reordering_and_non_finite_feedback(self):
        for calendar in (
            self.calendar[:1],
            self.calendar[::-1],
            [self.calendar[0], dict(self.calendar[1], known="2026-01-29")],
        ):
            with self.assertRaises(ValueError):
                list(run.observations(self.days, [1, -1], calendar))
        with self.assertRaises(ValueError):
            list(run.observations(self.days, [1, np.nan], self.calendar))

    def test_historical_alarm_is_visible_only_at_maturity(self):
        defaults = {key: {"selected": None} for key in b.DEFAULT}
        alarm = run.replay(defaults)["first_alarms"]["ADWIN_default"]
        stamp = date.fromisoformat(alarm["available"])
        with delay.INPUTS.open(newline="") as f:
            rows = {row["day"]: row["known"] for row in csv.DictReader(f)}
        self.assertEqual(rows[alarm["origin"]], alarm["available"])
        before = run.replay(defaults, stamp - timedelta(days=1))
        self.assertIsNone(before["first_alarms"]["ADWIN_default"])
        self.assertEqual(
            run.replay(defaults, stamp)["first_alarms"]["ADWIN_default"], alarm
        )


if __name__ == "__main__":
    unittest.main()
