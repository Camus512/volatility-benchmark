"""Pack the static explorer from aggregate CSVs. No network or JS build stack."""

import argparse
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXT_FIELDS = {"pool", "year", "model", "metric"}


def rows(filename, fields):
    with (ROOT / "data" / filename).open(encoding="utf-8", newline="") as f:
        return [
            {k: row[k] if k in TEXT_FIELDS else float(row[k]) for k in fields.split()}
            for row in csv.DictReader(f)
        ]


def build():
    results = dict(
        summary=rows("summary.csv", "pool year model days mae rmse mae_noD rmse_noD"),
        tests=rows("intervals.csv", "model metric block gain low high p_holm"),
        windows=rows("windows.csv", "pool year test_rows"),
    )
    if list(map(len, results.values())) != [240, 58, 9]:
        raise ValueError("Unexpected number of rows")
    html = (ROOT / "web/template.html").read_text(encoding="utf-8")
    for key, value in [
        ("CSS", (ROOT / "web/style.css").read_text(encoding="utf-8")),
        ("JS", (ROOT / "web/app.js").read_text(encoding="utf-8")),
        (
            "DATA",
            json.dumps(results, separators=(",", ":"), allow_nan=False).replace(
                "<", r"\u003c"
            ),
        ),
    ]:
        token = "<!--" + key + "-->"
        assert html.count(token) == 1
        html = html.replace(token, value)
    return html


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--check", action="store_true")
    target = ROOT / "docs/index.html"
    if p.parse_args().check:
        if target.read_text(encoding="utf-8") != build():
            raise SystemExit("Explorer out of date. Run python web/build.py")
        print("Explorer matches the source tables")
    else:
        target.write_text(build(), encoding="utf-8")
