"""Recompute the pre-season rolling volatility snapshot from a local ECB EXR CSV."""

import csv
import io
import json
import math
import sys
from datetime import date, timedelta

START = date(2026, 8, 3)
END = date(2026, 12, 24)
CURRENCIES = ("USD", "JPY", "GBP")
WINDOW = 20


def history(stream):
    if isinstance(stream, (bytes, bytearray)):
        stream = io.StringIO(stream.decode("utf-8-sig"))
    elif isinstance(stream, str):
        stream = io.StringIO(stream.lstrip("\ufeff"))
    else:
        text = stream.read()
        if isinstance(text, (bytes, bytearray)):
            text = text.decode("utf-8-sig")
        stream = io.StringIO(text.lstrip("\ufeff"))

    reader = csv.DictReader(stream)
    required = {"CURRENCY", "CURRENCY_DENOM", "TIME_PERIOD", "OBS_VALUE"}
    if reader.fieldnames is None or not required.issubset(
        {name.strip() for name in reader.fieldnames if name is not None}
    ):
        raise ValueError("CSV is missing required headers")

    rows = {}
    seen = set()
    for raw in reader:
        row = {(k or "").strip(): (v or "").strip() for k, v in raw.items()}
        currency = row.get("CURRENCY", "")
        denom = row.get("CURRENCY_DENOM", "")
        if currency not in CURRENCIES or denom != "EUR":
            continue
        try:
            period = date.fromisoformat(row["TIME_PERIOD"])
        except Exception as exc:
            raise ValueError("Invalid TIME_PERIOD") from exc
        if period < START or period > END:
            continue
        if (
            row.get("KEY") != f"EXR.D.{currency}.EUR.SP00.A"
            or row.get("OBS_STATUS") != "A"
        ):
            raise ValueError("Unexpected series or observation status")
        if period.weekday() >= 5:
            raise ValueError("Weekend date is not allowed")
        key = (period, currency)
        if key in seen:
            raise ValueError("Duplicate date/currency")
        try:
            value = float(row["OBS_VALUE"])
        except Exception as exc:
            raise ValueError("Invalid OBS_VALUE") from exc
        if not math.isfinite(value) or value <= 0.0:
            raise ValueError("Quote must be finite and positive")
        seen.add(key)
        rows[key] = value

    expected_dates = []
    current = START
    while current <= END:
        if current.weekday() < 5:
            expected_dates.append(current)
        current += timedelta(days=1)

    for period in expected_dates:
        for currency in CURRENCIES:
            if (period, currency) not in rows:
                raise ValueError("Missing required quote")

    series = {
        currency: [rows[(period, currency)] for period in expected_dates]
        for currency in CURRENCIES
    }

    returns = {}
    for currency, prices in series.items():
        rets = []
        for i in range(1, len(prices)):
            prev = prices[i - 1]
            curr = prices[i]
            r = curr / prev - 1.0
            if not math.isfinite(r):
                raise ValueError("Non-finite return")
            rets.append(r)
        returns[currency] = rets

    output = {"dates": []}
    for currency in CURRENCIES:
        output[currency] = []

    for i in range(WINDOW, len(expected_dates)):
        # Population volatility of each currency, then convert to basis points.
        vols = {}
        valid = True
        for currency in CURRENCIES:
            values = returns[currency][i - WINDOW : i]
            mean = sum(values) / WINDOW
            variance = sum((v - mean) ** 2 for v in values) / WINDOW
            vol = math.sqrt(variance) * 10000.0
            if not math.isfinite(vol):
                valid = False
                break
            vols[currency] = round(vol, 6)
        if not valid:
            raise ValueError("Non-finite volatility")
        output["dates"].append(expected_dates[i].isoformat())
        for currency in CURRENCIES:
            output[currency].append(vols[currency])

    return output


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
        print(json.dumps(history(source), indent=2, allow_nan=False))
