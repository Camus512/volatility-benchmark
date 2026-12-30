# Detecting a slow loss of forecast accuracy

## Protocol fixed before the extension

Question: at the same target probability of a false alarm across 252 checks,
does lowering the CUSUM allowance improve detection of a small gradual decline?

Use the [existing generator](ALARMS.md), a 252-score reference and 252
monitoring dates. Healthy daily advantage has mean 0.25 and noise SD 1.
From check 127 onward subtract 0.25 × min((check − 126)/60, 1).
The mean reaches zero on check 186 and stays there. No other parameter changes.
The prespecified environment is Gaussian AR(1) with lag-one correlation 0.5.
Independent noise and overlapping 20-shock sums are sensitivity checks.
Secondary scenarios include an abrupt reversal to −0.25, a reversal for
only ten dates with full recovery, and a 50% rise in noise SD with no mean
change, all beginning on check 127.

Compare the existing 60-date rolling mean, EWMA (weight 0.1), CUSUM (0.25),
a small-shift CUSUM (0.125), consecutive losses, and rolling losses in 50
dates. The smaller allowance follows the [NIST half-shift rule of thumb](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc323.htm).
The alarm boundary is calibrated separately. This uses an established method.
Daily advantage is baseline MAE minus model MAE. A negative value is a loss.
All detectors start empty and use complete windows.

For each environment use three independent PCG64 streams seeded with
[273199, environment index in alarms.KINDS, stream index 0/1/2]. Each generates
40,000 paths in batches of 2,000. Use the first set for whole-period calibration,
the second for healthy validation, and paired versions of the third for changes
and stresses. Freeze all settings before validation. Share paths across methods.
At the 5% target use the inverse empirical 95th percentile of the path maximum,
crossing strictly above the cutoff. For integer scores, also compute an
exact weighted average of two adjacent thresholds fixed for the entire episode
to match the calibration target. Report both neighbours. Do not randomly
change limits in the website. Also report unchanged rules of 10 straight
losses and 31 or more losses out of 50 separately, outside the matched comparison.

Primary outcome is first crossing on checks 127–252 of the gradual decline
as a fraction of **all** changed paths. The primary contrast is small-shift
minus existing CUSUM. Report a paired normal 95% Monte Carlo interval conditional
on calibrated thresholds. Early alarms are failures. Report the 60-date
endpoint (127–186), first alarms before 127, no alarm by 252, and achieved
whole-period false alarms. Secondary comparisons are descriptive. No tuning
or switching defaults based on this exercise. The simulated onset is known,
unlike on the previously explored stock data. Detection counts scored dates,
before any delay in observing the outcomes.
