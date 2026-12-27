"""Walk-forward correlation forecasts with common evaluation dates."""

import argparse
import csv
import os
import sys
from datetime import date
from math import isfinite
from statistics import pstdev


def _spd_solve(a, b):
    """Solve SPD linear system a x = b by Gaussian elimination."""
    n = len(b)
    m = [list(row) + [rhs] for row, rhs in zip(a, b)]
    for i in range(n):
        p = max(range(i, n), key=lambda r: abs(m[r][i]))
        if abs(m[p][i]) < 1e-12:
            raise ValueError("singular matrix")
        m[i], m[p] = m[p], m[i]
        for r in range(i + 1, n):
            f = m[r][i] / m[i][i]
            for c in range(i, n + 1):
                m[r][c] -= f * m[i][c]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        x[i] = (m[i][n] - sum(m[i][c] * x[c] for c in range(i + 1, n))) / m[i][i]
    return x


def corr(xs, ys):
    """Return Pearson correlation of equal-length numeric sequences."""
    if len(xs) != len(ys) or len(xs) < 2:
        raise ValueError("invalid series")
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    if sxx <= 0 or syy <= 0:
        raise ValueError("degenerate correlation")
    r = sxy / (sxx * syy) ** 0.5
    if not isfinite(r):
        raise ValueError("degenerate correlation")
    return min(1.0, max(-1.0, r))


def ridge(features, targets, current):
    """Fit standardised ridge (lambda=1) on 3 features and predict current."""
    if len(features) != len(targets) or not features or len(current) != 3:
        raise ValueError("invalid ridge input")
    if any(len(row) != 3 for row in features):
        raise ValueError("invalid feature row")
    mu = [sum(row[j] for row in features) / len(features) for j in range(3)]
    sd = [
        pstdev(row[j] for row in features) if len(features) > 1 else 1.0
        for j in range(3)
    ]
    scale = [s if s > 1e-12 else 1.0 for s in sd]
    z = [[(row[j] - mu[j]) / scale[j] for j in range(3)] for row in features]
    ybar = sum(targets) / len(targets)
    y = [t - ybar for t in targets]
    gram = [
        [sum(row[i] * row[j] for row in z) + (1.0 if i == j else 0.0) for j in range(3)]
        for i in range(3)
    ]
    rhs = [sum(row[i] * yi for row, yi in zip(z, y)) for i in range(3)]
    slopes = _spd_solve(gram, rhs)
    cur = [(current[j] - mu[j]) / scale[j] for j in range(3)]
    return max(-1.0, min(1.0, ybar + sum(w * c for w, c in zip(slopes, cur))))


def evaluate(dates, left, right):
    """Evaluate A-D correlation forecasts on aligned positive price series."""
    if len(dates) != len(left) or len(dates) != len(right) or len(dates) < 3541:
        raise ValueError("expected at least 3541 aligned prices")
    iso = [date.fromisoformat(d).isoformat() for d in dates]
    if iso != list(dates):
        raise ValueError("use YYYY-MM-DD")
    if any(iso[i] >= iso[i + 1] for i in range(len(iso) - 1)):
        raise ValueError("dates not sorted unique")
    if any(not (isfinite(v) and v > 0) for v in list(left) + list(right)):
        raise ValueError("prices must be positive finite")
    rets = [
        (left[i] / left[i - 1] - 1.0, right[i] / right[i - 1] - 1.0)
        for i in range(1, len(left))
    ]

    def trailing(t, w):
        seg = rets[t - w : t]
        return corr([a for a, _ in seg], [b for _, b in seg])

    features, targets, out = [], [], []
    for t in range(2520, len(left) - 20, 20):
        current = [trailing(t, w) for w in (20, 252, 2520)]
        n = len(targets)
        if n >= 50:
            pred = ridge(features, targets, current)
        # Only now reveal returns t+1 through t+20. They mature by the next origin.
        realized = trailing(t + 20, 20)
        if n >= 50:
            out.append(
                dict(
                    origin=iso[t],
                    end=iso[t + 20],
                    n=n,
                    A=current[0],
                    B=current[1],
                    C=current[2],
                    D=pred,
                    actual=realized,
                )
            )
        features.append(current)
        targets.append(realized)
    return out


KEYS = {
    "EXR.D.USD.EUR.SP00.A": "USD",
    "EXR.D.JPY.EUR.SP00.A": "JPY",
    "EXR.D.GBP.EUR.SP00.A": "GBP",
}
LO, HI = date(1999, 1, 4), date(2025, 12, 31)


def _parse_day(value, source):
    day = date.fromisoformat(value)
    if not LO <= day <= HI:
        raise ValueError(f"{source}: date {value} outside {LO}..{HI}")
    return day


def read_ecb(path):
    """Read the fixed daily reference series. Blank holiday rows are not fixes."""
    table = {code: {} for code in KEYS.values()}
    seen = set()
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        for i, r in enumerate(reader, 2):
            code = KEYS.get(r["KEY"])
            if not code or code != r["CURRENCY"] or r["CURRENCY_DENOM"] != "EUR":
                raise ValueError(f"unexpected series at row {i}")
            day = _parse_day(r["TIME_PERIOD"], code)
            if (code, day) in seen:
                raise ValueError(f"duplicate {code} date {day}")
            seen.add((code, day))
            if r["OBS_STATUS"] == "H" and not r["OBS_VALUE"]:
                continue
            if r["OBS_STATUS"] != "A":
                raise ValueError(f"unexpected status on {day}")
            table[code][day] = float(r["OBS_VALUE"])
    days = sorted(table["USD"])
    if (
        not days
        or days[0] != LO
        or days[-1] != HI
        or any(sorted(s) != days for s in table.values())
    ):
        raise ValueError("incomplete or mismatched ECB dates")
    return [d.isoformat() for d in days], {
        k: [s[d] for d in days] for k, s in table.items()
    }


def read_custom(path):
    dates, left, right, last = [], [], [], None
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.reader(handle)
        header = next(reader, None)
        if not header or [c.strip().lower() for c in header] != [
            "date",
            "left",
            "right",
        ]:
            raise ValueError("custom CSV header must be date,left,right")
        for number, row in enumerate(reader, 2):
            if len(row) != 3:
                raise ValueError(f"custom CSV line {number}: expected 3 columns")
            day = date.fromisoformat(row[0].strip())
            if last is not None and day <= last:
                raise ValueError(
                    f"custom CSV line {number}: dates must be strictly increasing"
                )
            last = day
            dates.append(day.isoformat())
            left.append(float(row[1]))
            right.append(float(row[2]))
    if not dates:
        raise ValueError("custom CSV has no rows")
    return dates, left, right


def errors(records):
    """Compute the mean forecast before taking its absolute error."""
    totals = dict.fromkeys("ABCMD", 0.0)
    for r in records:
        simple = (r["A"] + r["B"] + r["C"]) / 3
        for k in totals:
            totals[k] += abs((simple if k == "M" else r[k]) - r["actual"])
    return {k: v / len(records) for k, v in totals.items()}


def sweep(dates, pairs):
    """Run all 20 start offsets on the same aligned panel."""
    for offset in range(20):
        records = []
        for _, left, right in pairs:
            records.extend(evaluate(dates[offset:], left[offset:], right[offset:]))
        yield [offset, len(records) // len(pairs)] + [
            f"{mae:.8f}" for mae in errors(records).values()
        ]


def main():
    parser = argparse.ArgumentParser(description="Correlation forecast summary")
    parser.add_argument("input", help="ECB long CSV or --custom CSV")
    parser.add_argument("-o", "--output", help="results CSV path")
    parser.add_argument(
        "--custom", action="store_true", help="read date,left,right CSV"
    )
    parser.add_argument(
        "--offset",
        type=int,
        choices=range(20),
        default=0,
        help="shift first origin by 0–19 observations",
    )
    parser.add_argument(
        "--sweep", action="store_true", help="report MAE for all 20 offsets"
    )
    args = parser.parse_args()
    if args.sweep and args.offset:
        parser.error("choose --offset or --sweep")
    if (
        args.output
        and os.path.exists(args.output)
        and os.path.samefile(args.input, args.output)
    ):
        parser.error("refusing to overwrite input")
    if args.custom:
        dates, left, right = read_custom(args.input)
        pairs = [("CUSTOM", left, right)]
    else:
        dates, mapping = read_ecb(args.input)
        pairs = [
            (a + "-" + b, mapping[a], mapping[b])
            for a, b in [("USD", "GBP"), ("USD", "JPY"), ("GBP", "JPY")]
        ]
    if args.sweep:
        table = [["offset", "periods", "A", "B", "C", "M", "D"], *sweep(dates, pairs)]
        if args.output:
            with open(args.output, "w", newline="", encoding="utf-8") as f:
                csv.writer(f, lineterminator="\n").writerows(table)
        else:
            csv.writer(sys.stdout, lineterminator="\n").writerows(table)
        return 0
    results = []
    for name, left, right in pairs:
        k0 = args.offset
        records = evaluate(dates[k0:], left[k0:], right[k0:])

        print(
            name,
            len(records),
            "MAE",
            *(f"{k}={e:.6f}" for k, e in errors(records).items()),
        )
        results.extend((name, r) for r in records)
    if args.output:
        with open(args.output, "w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle, lineterminator="\n")
            writer.writerow(
                ["pair", "origin", "end", "n", "A", "B", "C", "D", "actual"]
            )
            for name, r in results:
                writer.writerow(
                    [name, r["origin"], r["end"], r["n"]]
                    + [f"{r[k]:.8f}" for k in ("A", "B", "C", "D", "actual")]
                )
    return 0


if __name__ == "__main__":
    sys.exit(main())
