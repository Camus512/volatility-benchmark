"""Pack the static explorer from aggregate CSVs. No network or JS build stack."""

import argparse
import csv
import json
import re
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


def checked_recipes(recipes):
    """Validate a declarative registry. Scores cannot be submitted."""
    if not isinstance(recipes, list) or not 1 <= len(recipes) <= 19:
        raise ValueError(
            "Expected 1 to 19 methods, leaving a slot for the interactive mix"
        )
    names = {"baseline", "v20", "mymix", "day", "asset", "actual"}
    seen = {(0, 100, 0)}
    for recipe in recipes:
        if not isinstance(recipe, dict) or set(recipe) != {"name", "weights"}:
            raise ValueError("Only name and weights are accepted")
        name, weights = recipe["name"], recipe["weights"]
        if (
            not isinstance(name, str)
            or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_.-]{0,31}", name)
            or name.lower() in names
        ):
            raise ValueError("Expected a unique, non-reserved model name")
        if (
            not isinstance(weights, list)
            or len(weights) != 3
            or not all(type(w) is int and 0 <= w <= 100 for w in weights)
            or sum(weights) != 100
            or tuple(weights) in seen
        ):
            raise ValueError(
                "Use a distinct mix of three integer percentages summing to 100"
            )
        names.add(name.lower())
        seen.add(tuple(weights))
    return recipes


def lab_data():
    with (ROOT / "data/daily.csv").open(encoding="utf-8", newline="") as f:
        dates = [
            [r["day"], r["pool"], int(r["n"]), float(r["naive"])]
            for r in csv.DictReader(f)
            if r["model"] == "OLS"
        ]
    models = [
        dict(name=r["model"], mae=r["mae"], rmse=r["rmse"], noD=r["mae_noD"])
        for r in rows("summary.csv", "pool year model mae rmse mae_noD")
        if r["pool"] == "all" and r["year"] == "all"
    ]
    if len(dates) != 1968 or len(models) != 15:
        raise ValueError("Incomplete historical reference")
    example = (ROOT / "examples/weighted-mean.csv").read_text(encoding="utf-8")
    recipes = checked_recipes(
        json.loads((ROOT / "examples/recipes.json").read_text(encoding="utf-8"))
    )
    return dict(dates=dates, models=models, example=example, recipes=recipes)


def build_lab():
    html = (ROOT / "web/lab.html").read_text(encoding="utf-8")

    def read(name):
        return (ROOT / "web" / name).read_text(encoding="utf-8")

    scripts = ["engine.js", "challenge.js", "research.js", "lab.js"]
    js = "\n".join(read(name) for name in scripts)
    data = json.dumps(lab_data(), separators=(",", ":"), allow_nan=False).replace(
        "<", r"\u003c"
    )
    for key, value in [("CSS", read("lab.css")), ("JS", js), ("DATA", data)]:
        marker = "<!--" + key + "-->"
        assert html.count(marker) == 1
        html = html.replace(marker, value)
    return html


def build_arena():
    web = ROOT / "web"
    html = (web / "arena.html").read_text(encoding="utf-8")
    payload = json.loads((ROOT / "data/fx-history.json").read_text(encoding="utf-8"))
    if set(payload) != {"dates", "USD", "JPY", "GBP"} or any(
        len(x) != 84 for x in payload.values()
    ):
        raise ValueError("Invalid pre-season snapshot")
    for marker, names in [
        ("CSS", ["lab.css", "arena.css"]),
        ("JS", ["fx-core.js", "arena-util.js", "arena.js"]),
    ]:
        html = html.replace(
            "<!--" + marker + "-->",
            "\n".join((web / name).read_text(encoding="utf-8") for name in names),
        )
    return html.replace(
        "<!--DATA-->", json.dumps(payload, allow_nan=False).replace("<", r"\u003c")
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--check", action="store_true")
    check = p.parse_args().check
    for file, render in [
        ("index.html", build),
        ("lab.html", build_lab),
        ("arena.html", build_arena),
    ]:
        target = ROOT / "docs" / file
        html = render()
        if check:
            if target.read_text(encoding="utf-8") != html:
                raise SystemExit(f"{file} is stale. Run python web/build.py")
            print(file, "matches the source tables")
        else:
            target.write_text(html, encoding="utf-8")
