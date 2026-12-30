"""How much can waiting for other forecasts' outcomes help? See DELAY.md."""
import json
import numpy as np

if __package__:
    from . import delay
else:
    import delay

WAITS = (0, 5, 10, 15)
RESULT = delay.DATA / "waiting.json"


def summary(y, pred):
    loss = y < 0
    flag = pred < 0
    return dict(mae=round(float(np.abs(pred-y).mean()), 6),
                flagged=int(flag.sum()), caught=int((flag & loss).sum()),
                false=int((flag & ~loss).sum()), missed=int((~flag & loss).sum()))


def study():
    days, y = delay.gains()
    t, _ = delay.inputs(days)
    by_year = np.array([int(d[:4]) for d in days])
    out = {}
    estimates = {d: delay.predict(t, t+20, y, wait=d) for d in WAITS}
    for year in ("total", "2025", "2026"):
        idx = np.flatnonzero(by_year > 2024 if year == "total" else by_year == int(year))
        rows = dict(n=len(idx), losses=int((y[idx] < 0).sum()))
        for wait, pairs in estimates.items():
            if not np.isfinite(pairs[idx]).all():
                raise ValueError("Incomplete comparison")
            rows[str(wait)] = {name: summary(y[idx], pairs[idx, j])
                               for j, name in enumerate(("carry", "history"))}
        if year != "total":
            a = np.abs(y[idx]-estimates[0][idx, 1])
            b = np.abs(y[idx]-estimates[10][idx, 1])
            rows["phase_improvements"] = [round(float((a-b)[offset::20].mean()), 6)
                                          for offset in range(20)]
        out[year] = rows
    return out


if __name__ == "__main__":
    data = study()
    RESULT.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    for year, rows in data.items():
        print(year, rows["n"], "positive phases",
              sum(p > 0 for p in rows.get("phase_improvements", [])))
        for d in WAITS:
            r = rows[str(d)]
            print(d, r["carry"]["mae"], r["history"])
