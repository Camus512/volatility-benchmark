"""Pack the static explorer from aggregate CSVs. No network or JS build stack."""

import argparse
import base64
import csv
import json
import re
from collections import defaultdict
from pathlib import Path
from runpy import run_path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
TEXT_FIELDS = {"day", "pool", "year", "model", "metric", "origin", "end", "pair"}


def rows(filename, fields):
    with (ROOT / "data" / filename).open(encoding="utf-8", newline="") as f:
        return [
            {k: row[k] if k in TEXT_FIELDS else float(row[k]) for k in fields.split()}
            for row in csv.DictReader(f)
        ]


def shared(html, route):
    """Assemble one self-contained page, including the typeface and its license."""
    web = ROOT / "web"

    def read(name):
        return (web / name).read_text(encoding="utf-8").strip()

    nav = read("nav.html")
    current = f'href="{route}" data-route="{route}"'
    brand, links = nav.split('<div class="navTabs">')
    nav = (
        brand
        + '<div class="navTabs">'
        + links.replace(current, current + ' aria-current="page"', 1)
    )
    mark = read("mark.svg")
    font = base64.b64encode((web / "fonts/inter-latin.woff2").read_bytes()).decode(
        "ascii"
    )
    css = read("ui.css").replace("INTER_LATIN", font)
    if route != "./":
        css += "\n" + read("product.css")
    return (
        html.replace("<!--NAV-->", nav)
        .replace("<header>", "<script>" + read("locale.js") + "</script>\n<header>", 1)
        .replace("<!--FOOT-->", read("footer.html"))
        .replace("<!--MARK-->", mark)
        .replace(
            "<!--ICON-->",
            '<link rel="icon" href="data:image/svg+xml,' + quote(mark) + '">',
        )
        .replace(
            "</style>", "\n/* " + read("fonts/OFL.txt") + " */\n" + css + "\n</style>"
        )
        .replace("</body>", "<script>\n" + read("ui.js") + "\n</script>\n</body>")
    )


def surface():
    """Five-date bins, equal weight per pool and date. Display only, in daily bp."""
    series = {}
    with (ROOT / "data/daily.csv").open(encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            models = series.setdefault(row["day"], {})
            pools = models.setdefault(row["model"], {})
            if row["pool"] in pools:
                raise ValueError("Duplicate daily result")
            pools[row["pool"]] = float(row["full"])
    dates = sorted(series)
    names = sorted(series[dates[0]]) if dates else []
    if (
        len(names) != 15
        or len(dates) != 656
        or any(
            sorted(models) != names
            or any(
                set(pools) != {"csi300", "csi500", "csi1000"}
                for pools in models.values()
            )
            for models in series.values()
        )
    ):
        raise ValueError("Incomplete error surface")
    bins = []
    for i in range(0, len(dates), 5):
        days = dates[i : i + 5]
        values = [
            round(
                sum(sum(series[day][m].values()) for day in days) / (3 * len(days)), 6
            )
            for m in names
        ]
        bins.append([days[0], days[-1], values])
    return bins


def historical_wins(records):
    """Compare the same A-share pools on each date before counting wins."""
    pools = {"csi300", "csi500", "csi1000"}
    grouped = {}
    for r in records:
        key = (r["model"], r["day"])
        entry = grouped.setdefault(key, {})
        if r["pool"] in entry:
            raise ValueError("duplicate pool")
        entry[r["pool"]] = (float(r["naive"]), float(r["full"]))
    stats = {}
    for (model, day), entry in grouped.items():
        if set(entry) != pools:
            raise ValueError("missing pool")
        naive = sum(v[0] for v in entry.values()) / 3
        full = sum(v[1] for v in entry.values()) / 3
        gap = naive - full
        s = stats.setdefault(
            model, {"wins": 0, "losses": 0, "ties": 0, "win_sum": 0.0, "loss_sum": 0.0}
        )
        if gap > 0:
            s["wins"] += 1
            s["win_sum"] += gap
        elif gap < 0:
            s["losses"] += 1
            s["loss_sum"] += -gap
        else:
            s["ties"] += 1
    return {
        m: {
            "wins": s["wins"],
            "losses": s["losses"],
            "ties": s["ties"],
            "meanWin": (s["win_sum"] / s["wins"]) if s["wins"] else None,
            "meanLoss": (s["loss_sum"] / s["losses"]) if s["losses"] else None,
        }
        for m, s in stats.items()
    }


def build():
    results = {
        "surface": surface(),
        "summary": rows(
            "summary.csv", "pool year model days mae rmse mae_noD rmse_noD naive"
        ),
        "tests": rows("intervals.csv", "model metric block gain low high p_holm"),
        "windows": rows("windows.csv", "pool year test_rows"),
    }
    if list(map(len, results.values())) != [132, 240, 58, 9]:
        raise ValueError("Unexpected number of rows")
    evidence = historical_wins(rows("daily.csv", "day pool model naive full"))
    for r in results["summary"]:
        if r["year"] == r["pool"] == "all":
            e = evidence[r["model"]]
            n = e["wins"] + e["losses"] + e["ties"]
            delta = (
                e["wins"] * (e["meanWin"] or 0) - e["losses"] * (e["meanLoss"] or 0)
            ) / n
            if n != r["days"] or abs(delta - (r["naive"] - r["mae"])) > 1e-7:
                raise ValueError("Mismatched daily and overall errors")
            r["paired"] = e
    # Only public daily summaries. Preserve all forecast dates and precision.
    models = [dict(name=r["model"],mae=r["mae"]) for r in results["summary"]
              if r["year"] == r["pool"] == "all"]
    daily = daily_losses(ROOT / "data/daily.csv", models)
    daily["names"] = [m["name"] for m in models]
    naive = defaultdict(list)
    for row in rows("daily.csv", "day model naive"):
        if row["model"] == "OLS":
            naive[row["day"]].append(row["naive"])
    daily["naive"] = [sum(naive[d])/3 for d in daily["days"]]
    with (ROOT / "data/origin.csv").open(encoding="utf-8", newline="") as f:
        origin = list(csv.DictReader(f))
    if [r["day"] for r in origin] != daily["days"] or any(
        r["day"] >= r["known"] for r in origin
    ):
        raise ValueError("Mismatched outcome calendar")
    daily["known"] = [r["known"] for r in origin]
    results["monitor"] = daily
    alarms = json.loads((ROOT / "data/alarms.json").read_text(encoding="utf-8"))
    if (alarms["reference"], alarms["horizon"], alarms["before"]) != (252, 252, 126):
        raise ValueError("Unexpected alarm study configuration")
    results["alarms"] = alarms
    slow = json.loads((ROOT / "data/slow.json").read_text(encoding="utf-8"))
    if slow["target"] != .05 or set(slow["worlds"]) != set(alarms["scenarios"]):
        raise ValueError("Unexpected slow decay comparison")
    results["slow"] = slow
    study = run_path(str(ROOT / "research/spacing.py"))["study"]
    results["spacing"] = study()
    if len(results["spacing"]) != 300:
        raise ValueError("Unexpected schedule size")
    html = (
        (ROOT / "web/template.html")
        .read_text(encoding="utf-8")
        .replace(
            "<!--MONITOR-->", (ROOT / "web/monitor.html").read_text(encoding="utf-8").strip()
        )
        .replace(
            "<!--MONITOR-REPORT-->", (ROOT / "web/monitor-report.html").read_text(encoding="utf-8").strip()
        )
        .replace(
            "<!--ALARMS-->", (ROOT / "web/alarms.html").read_text(encoding="utf-8").strip()
        )
        .replace(
            "<!--SPACING-->",
            (ROOT / "web/spacing.html").read_text(encoding="utf-8").strip(),
        )
    )
    for key, value in [
        (
            "CSS",
            "\n".join(
                (ROOT / "web" / f).read_text(encoding="utf-8")
                for f in ["style.css", "lesson.css", "spacing.css", "monitor.css", "alarms.css"]
            ),
        ),
        (
            "JS",
            "\n".join(
                (ROOT / "web" / n).read_text(encoding="utf-8")
                for n in [
                    "app.js",
                    "lesson.js",
                    "surface.js",
                    "export.js",
                    "spacing.js",
                    "engine.js",
                    "health.js",
                    "alarm-core.js",
                    "slow.js",
                    "alarms.js",
                    "monitor.js",
                ]
            ),
        ),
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
    return shared(html, "./")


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


def daily_losses(file, models):
    by_model_day = defaultdict(lambda: defaultdict(list))
    all_days = set()

    with open(file, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            day = row["day"]
            model = row["model"]
            pool = row["pool"]
            mae = float(row["full"])
            all_days.add(day)
            by_model_day[model][day].append((pool, mae))

    days = sorted(all_days)
    if len(days) != 656:
        raise ValueError(f"Expected 656 dates, got {len(days)}")

    values = []
    for entry in models:
        name = entry["name"]
        official = float(entry["mae"])
        if name not in by_model_day:
            raise ValueError(f"Missing model {name}")
        model_days = by_model_day[name]
        if set(model_days) != all_days:
            raise ValueError(f"Model {name} missing some dates")

        row_values = []
        for day in days:
            items = model_days[day]
            pools = [p for p, _ in items]
            if len(pools) != 3 or set(pools) != {"csi300", "csi500", "csi1000"}:
                raise ValueError(f"Model {name} day {day} needs 3 distinct pools, got {pools}")
            mean = sum(m for _, m in items) / 3.0
            row_values.append(mean)

        overall = sum(row_values) / len(row_values)
        if abs(overall - official) > 1e-8:
            raise ValueError(
                f"Model {name} mean mismatch: {overall} vs official {official}"
            )
        values.append(row_values)

    return {"days": days, "values": values}


def lab_data():
    with (ROOT / "data/daily.csv").open(encoding="utf-8", newline="") as f:
        dates = [
            [r["day"], r["pool"], int(r["n"]), float(r["naive"])]
            for r in csv.DictReader(f)
            if r["model"] == "OLS"
        ]
    models = [
        {"name": r["model"], "mae": r["mae"], "rmse": r["rmse"], "noD": r["mae_noD"]}
        for r in rows("summary.csv", "pool year model mae rmse mae_noD")
        if r["pool"] == "all" and r["year"] == "all"
    ]
    if len(dates) != 1968 or len(models) != 15:
        raise ValueError("Incomplete historical reference")
    example = (ROOT / "examples/weighted-mean.csv").read_text(encoding="utf-8")
    recipes = checked_recipes(
        json.loads((ROOT / "examples/recipes.json").read_text(encoding="utf-8"))
    )
    return {
        "dates": dates,
        "models": models,
        "example": example,
        "recipes": recipes,
        "dailyMAE": daily_losses(ROOT / "data/daily.csv", models),
    }


def build_lab():
    html = (ROOT / "web/lab.html").read_text(encoding="utf-8")

    def read(name):
        return (ROOT / "web" / name).read_text(encoding="utf-8")

    scripts = [
        "engine.js",
        "periods.js",
        "challenge.js",
        "research.js",
        "mix-core.js",
        "mix.js",
        "correlation-core.js",
        "correlation.js",
    ]
    js = "\n".join(read(name) for name in scripts)
    panel = rows("correlation.csv", "pair origin end n A B C D actual")
    observations = json.dumps(panel, separators=(",", ":"), allow_nan=False).replace(
        "<", r"\u003c"
    )
    js += (
        '\nif (new URLSearchParams(location.search).get("view") === "corr") {startCorr('
        + observations
        + ');} else if (new URLSearchParams(location.search).get("view") === "mix") {startMix();} else {\n(function(){\n'
        + read("lab.js")
        + "\n" + read("period-view.js")
        + "\n})();\n}\n"
    )
    data = json.dumps(lab_data(), separators=(",", ":"), allow_nan=False).replace(
        "<", r"\u003c"
    )
    for key, value in [
        (
            "CSS",
            "\n".join(read(f) for f in ["lab.css", "periods.css", "mix.css", "correlation.css"]),
        ),
        ("MIX", read("mix.html") + read("correlation.html")),
        ("JS", js),
        ("DATA", data),
    ]:
        marker = "<!--" + key + "-->"
        assert html.count(marker) == 1
        html = html.replace(marker, value)
    return shared(html, "lab.html")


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
    return shared(
        html.replace(
            "<!--DATA-->", json.dumps(payload, allow_nan=False).replace("<", r"\u003c")
        ),
        "arena.html",
    )


def build_risk():
    web = ROOT / "web"
    html = (web / "risk.html").read_text(encoding="utf-8")
    for marker, names in [
        ("CSS", ["lab.css", "risk.css", "watch.css"]),
        ("WATCH", ["watch.html"]),
        (
            "JS",
            [
                "engine.js",
                "risk-core.js",
                "watch-core.js",
                "prices.js",
                "watch.js",
                "risk.js",
            ],
        ),
    ]:
        html = html.replace(
            "<!--" + marker + "-->",
            "\n".join((web / name).read_text(encoding="utf-8") for name in names),
        )
    return shared(html, "risk.html")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--check", action="store_true")
    check = p.parse_args().check
    for file, render in [
        ("index.html", build),
        ("lab.html", build_lab),
        ("arena.html", build_arena),
        ("risk.html", build_risk),
    ]:
        target = ROOT / "docs" / file
        html = render()
        if check:
            if target.read_text(encoding="utf-8") != html:
                raise SystemExit(f"{file} is stale. Run python web/build.py")
            print(file, "matches the source tables")
        else:
            target.write_text(html, encoding="utf-8")
