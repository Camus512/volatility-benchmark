"""Compare a custom forecasting method against simple volatility blends.

Run with
    python3 examples/forecast.py features.csv predictions.csv

Input CSV (UTF-8): day,asset,v5,v20,v60
- Synthetic precomputed trailing vols in daily bps, nonnegative, no outcome labels.

Output CSV: day,asset,Blend,Slow,Fast
- Blend = .25*v5 + .35*v20 + .40*v60, rounded to 6 decimals half up (JS-style).
- Slow = v60, Fast = v5.
- Methods are functions of a single row dict: {day, asset, v5, v20, v60}.

To add or edit methods, see the METHODS dict near the top.
This short example reads the feature file into memory.
"""

import csv
import sys
from decimal import ROUND_HALF_UP, Decimal

Q = Decimal("0.000001")
FIELDS = ("day", "asset", "v5", "v20", "v60")


def round_half_up(x: Decimal) -> str:
    """Round a Decimal to 6 places half up, matching JS-style rounding."""
    return str(x.quantize(Q, rounding=ROUND_HALF_UP))


def _d(row, key):
    """Parse a feature as Decimal, rejecting negative/blank values."""
    value = Decimal(str(row[key]).strip())
    if not value.is_finite() or value < 0:
        raise ValueError(f"{key} must be nonnegative: {row[key]!r}")
    return value


def blend(row):
    """Weighted blend of trailing vols, the single source of truth for Blend."""
    return (
        Decimal("0.25") * _d(row, "v5")
        + Decimal("0.35") * _d(row, "v20")
        + Decimal("0.40") * _d(row, "v60")
    )


def slow(row):
    """Slow forecast: 60-day trailing vol."""
    return float(_d(row, "v60"))


def fast(row):
    """Fast forecast: 5-day trailing vol."""
    return float(_d(row, "v5"))


# EDIT HERE: add/replace forecasting methods; names become output columns after day,asset.
# Each method takes a row dict and returns a float using only that row's features.
METHODS = {
    "Blend": blend,
    "Slow": slow,
    "Fast": fast,
}


def forecast(row, methods=METHODS):
    """Return {method_name: rounded string} for one row, using only row features."""
    out = {}
    for name, fn in methods.items():
        value = fn(row)
        if (
            value is None
            or not Decimal(str(value)).is_finite()
            or Decimal(str(value)) < 0
        ):
            raise ValueError(f"method {name!r} returned an invalid volatility")
        out[name] = round_half_up(Decimal(str(value)))
    return out


def run(source, destination):
    with open(source, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if tuple(reader.fieldnames or ()) != FIELDS:
            raise ValueError("Expected the synthetic feature template")
        output = [[r["day"], r["asset"], *forecast(r).values()] for r in reader]
    with open(destination, "x", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["day", "asset", *METHODS])
        writer.writerows(output)


if __name__ == "__main__":
    run(*sys.argv[1:])
