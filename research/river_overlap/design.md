# Can an alarm distinguish deterioration from overlap?

An earlier exploratory run on 2,000 synthetic episodes (seed 20270102) found at least one ADWIN alarm on 1,139 of the 20-session episodes, and none after permuting each episode. The historical series has also been inspected. This plan fixes a follow-up simulation before running its new seeds. It is not a blind replication of a market event.

## A paired experiment

A model loses when its error exceeds a baseline's error. Each episode starts a fresh detector and supplies 252 such bits. For forecast origin t, sum independent standard normal shocks from t+1 through t+h, divide by the square root of h, and add a shift. A positive result is a loss. Consecutive forecasts share h−1 shocks. Under stability, the loss probability stays at 1/2 for every horizon. This is a proxy for overlapping targets.

- Check the defaults of River 0.27.0 ADWIN and PageHinkley at h = 1, 5, 20. Shuffle each stable 20-session path internally as a retrospective check, keeping each count of losses fixed.
- At h = 20, reuse each stable path's shocks under an abrupt shift of +0.5 starting at origin 127, and separately a linear ramp from +0.5/60 at 127 to +0.5 at 186, then constant. This changes the forecast loss process at a known origin, not the underlying price process. Both default detectors can signal changes in either direction.
- Include ten consecutive losses as a conventional rule. Also use a blind clock that fires with probability 0.05 once per episode at a uniformly random origin, otherwise never. Use identical clock draws across scenarios.

## Frozen comparison

Use PCG64 seeded with [20270102, stream], with separate streams 10 (5,000 calibration episodes), 11 (10,000 evaluation episodes), 12 (permutations) and 13 (clock). Use the same 271 shocks at each horizon, aligning window ends. No historical outcomes or changed paths enter calibration.

On stable h = 20 calibration paths, aim for at most 5% probability of any alarm in 252 updates. Test ADWIN delta = 10^(-k/2), k = 2…36, plus 0.002, PageHinkley thresholds 40…75 in steps of one, and integer loss streaks 1…252. Select the largest observed frequency no greater than 5%, breaking ties toward lower sensitivity (lower delta or higher threshold). If none qualifies, flag that grid as unavailable. Publish achieved held-out rates, even when they exceed the target. Do not interpret a detector parameter as an episode probability.

**Primary endpoint.** For ADWIN at h = 20, compare the probability of a first alarm by 60 elapsed sessions after the first affected origin, under the abrupt shift versus its paired stable path. Report the paired difference at the default and the calibration-selected settings. All other comparisons are descriptive. Use a 95% paired normal Monte Carlo interval on differences in hit indicators and Wilson intervals on stable alarm proportions. Intervals condition on the chosen parameters.

Only origin t's label can arrive at t+h. Credit the first alarm if the label's origin is at least 127 and t+h ≤ 187. The last eligible origin is 167. Earlier origins count as early even if reported after 127. Later alarms and no alarm are separate. Keep every episode in the denominator. Also score the same alerts assuming immediate feedback to isolate the cost of waiting. Stop at the first alarm.

## Observational check

Replay the existing ExtraTrees versus OLS losses with actual outcome availability dates, equal weight across the three pools. Report timestamps only. No failure date is known, so this replay cannot establish accuracy or a false alarm rate. All training and existing benchmark scores remain unchanged.
