import unittest
from html.parser import HTMLParser

ROUTES = ["./", "study.html", "lab.html", "arena.html", "risk.html"]


class Collector(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.h1s, self.active, self.tags = [], 0, 0, []
        self.nav_links, self.in_nav = [], 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags.append((tag, a))
        if "id" in a:
            self.ids.append(a["id"])
        if tag == "h1":
            self.h1s += 1
        if tag == "nav":
            self.in_nav += 1
        if tag == "a" and a.get("aria-current") == "page":
            self.active += 1
        if tag == "a" and self.in_nav and "data-route" in a:
            self.nav_links.append((a.get("href"), a["data-route"]))

    def handle_endtag(self, tag):
        if tag == "nav":
            self.in_nav -= 1


class SiteTest(unittest.TestCase):
    def pages(self):
        from web.build import build_study, build_arena, build_lab, build_risk

        return {
            "study.html": build_study(),
            "lab.html": build_lab(),
            "arena.html": build_arena(),
            "risk.html": build_risk(),
        }

    def test_date_wins_are_counted_after_pool_averaging(self):
        from web.build import historical_wins

        rows = [
            dict(pool=p, model="test", day=d, naive=2, full=v)
            for d, scores in enumerate([(0, 2, 1), (1, 4, 4), (1, 3, 2)])
            for p, v in zip(["csi300", "csi500", "csi1000"], scores)
        ]
        self.assertEqual(
            historical_wins(rows)["test"],
            dict(wins=1, losses=1, ties=1, meanWin=1, meanLoss=1),
        )
        for invalid in (rows[:-1], rows + [rows[0]]):
            with self.assertRaises(ValueError):
                historical_wins(invalid)

    def test_focused_home(self):
        from web.build import ROOT, build

        html = build()
        p = Collector()
        p.feed(html)
        self.assertEqual((ROOT / "docs/index.html").read_text(encoding="utf-8"), html)
        self.assertEqual(len(p.ids), len(set(p.ids)))
        self.assertEqual((p.active, p.h1s), (1, 1))
        self.assertEqual(p.nav_links, [("index.html", "index.html")])
        for required in ["file", "result", "manual", "language", "reset", "save", "ranges"]:
            self.assertIn(required, p.ids)
        for legacy in ["moreTools", "tabs", "ranking", "researchTools", "arena"]:
            self.assertNotIn(legacy, p.ids)
        self.assertIn("connect-src 'none'", html)
        self.assertIn("data:font/woff2;base64,", html)
        self.assertIn('location.replace("study.html"', html)
        for extra in ["fetch(", "localStorage", "<script src=", "<!--JS-->"]:
            self.assertNotIn(extra, html)

    def test_site(self):
        for name, html in self.pages().items():
            with self.subTest(page=name):
                p = Collector()
                p.feed(html)
                self.assertEqual(len(p.ids), len(set(p.ids)), "dup ids")
                self.assertEqual(p.active, 1, "aria-current")
                self.assertEqual(p.h1s, 1, "h1 count")
                self.assertTrue(p.nav_links, "nav data-route links")
                self.assertTrue(
                    any(t == "dialog" and a.get("id") == "manual" for t, a in p.tags)
                )
                self.assertIn("language", p.ids)
                self.assertIn("<footer", html)
                routes = {r for _, r in p.nav_links}
                self.assertEqual(routes, set(ROUTES))
                self.assertTrue(all(r == path for path, r in p.nav_links))
                self.assertIn("data:font/woff2;base64,", html)
                self.assertNotIn("<!--NAV-->", html)

    def test_illustration(self):
        from web.build import surface

        mesh = surface()
        self.assertEqual(len(mesh), 132)
        self.assertTrue(all(len(v) == 15 and min(v) > 0 for _, _, v in mesh))
        self.assertEqual(mesh[-1][0], mesh[-1][1])
        self.assertTrue(all(mesh[i - 1][1] < mesh[i][0] for i in range(1, len(mesh))))
        # The large September error peak is a property of this frozen study.
        top = max(mesh, key=lambda item: sum(item[2]))
        self.assertEqual(top[:2], ["2024-09-12", "2024-09-20"])
        self.assertAlmostEqual(sum(top[2]) / 15, 277.53, places=2)


if __name__ == "__main__":
    unittest.main()
