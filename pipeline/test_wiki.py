"""Unit tests for pipeline/wiki.py (no network). Run: python -m unittest discover pipeline"""
import unittest

import wiki
from wiki import attach, build_index, clean_extract, texts_from_query


def poi(kind, lon, lat, **props):
    return {"type": "Feature", "properties": {"kind": kind, **props},
            "geometry": {"type": "Point", "coordinates": [lon, lat]}}


class Extracts(unittest.TestCase):
    def test_brackets_with_other_languages_go(self):
        t = "עין חרוד (בערבית: עין ג'אלוד; באנגלית: Ein Harod) הוא מעיין בעמק יזרעאל. המים זורמים כל השנה."
        self.assertEqual(clean_extract(t), "עין חרוד הוא מעיין בעמק יזרעאל. המים זורמים כל השנה.")

    def test_long_text_ends_at_a_sentence(self):
        t = "משפט ראשון קצר. " + "משפט ארוך מאוד " * 30 + "."
        self.assertEqual(clean_extract(t), "משפט ראשון קצר.")

    def test_empty(self):
        self.assertIsNone(clean_extract(""))
        self.assertIsNone(clean_extract("   "))


class Attach(unittest.TestCase):
    def test_osm_description_wins_then_wikipedia(self):
        a = poi("spring", 35.0, 32.0, name="א", desc="תיאור מהמפה", wp="א")
        b = poi("ruins", 35.1, 32.1, name="ב", wp="ב")
        c = poi("cave", 35.2, 32.2, name="ג", wd="Q7")
        attach([a, b, c], {"א": "מוויקיפדיה א.", "ב": "מוויקיפדיה ב.", "ג": "מוויקיפדיה ג."}, {"Q7": "ג"}, [])
        self.assertEqual((a["properties"]["desc"], a["properties"]["src"]), ("תיאור מהמפה", "osm"))
        self.assertEqual((b["properties"]["desc"], b["properties"]["src"]), ("מוויקיפדיה ב.", "wiki"))
        self.assertEqual(c["properties"]["desc"], "מוויקיפדיה ג.")
        for f in (a, b, c):
            self.assertNotIn("wp", f["properties"])
            self.assertNotIn("wd", f["properties"])

    def test_wikidata_places(self):
        osm = [poi("spring", 35.0, 32.0, name="עין א")]
        extras = [
            # 100 m from the OSM spring, which has no text: it gets this one.
            {"kind": "spring", "lon": 35.0, "lat": 32.0009, "name": "עין א", "title": "עין א"},
            # 1 km away: a new point.
            {"kind": "ruins", "lon": 35.0, "lat": 32.009, "name": "חורבת ב", "title": "חורבת ב"},
            # 20 km from anything on our map (across a border): left out.
            {"kind": "ruins", "lon": 35.25, "lat": 32.0, "name": "רחוק", "title": "רחוק"},
        ]
        texts = {"עין א": "מעיין.", "חורבת ב": "חורבה.", "רחוק": "רחוק."}
        out = attach(osm, texts, {}, extras)
        self.assertEqual(osm[0]["properties"]["desc"], "מעיין.")
        self.assertEqual([f["properties"]["name"] for f in out], ["עין א", "חורבת ב"])
        self.assertEqual(out[1]["properties"]["src"], "wiki")


class Mistakes(unittest.TestCase):
    def test_the_text_goes_to_the_point_with_the_same_name_not_the_nearest(self):
        spring = poi("spring", 35.0, 32.00020, name="עין ב")  # 22 m away
        parking = poi("parking", 35.0, 32.00050)  # unnamed, 55 m away, nearer the list's start
        extra = {"kind": "spring", "lon": 35.0, "lat": 32.0, "name": "עין ב", "title": "עין ב", "qid": "Q9"}
        attach([parking, spring], {"עין ב": "מעיין."}, {}, [extra])
        self.assertEqual(spring["properties"].get("desc"), "מעיין.")
        self.assertNotIn("desc", parking["properties"])
        self.assertNotIn("name", parking["properties"])

    def test_a_place_osm_already_links_is_not_added_again(self):
        tel = poi("ruins", 35.0, 32.0, name="תל מגידו", wd="Q1")
        far = {"kind": "ruins", "lon": 35.0, "lat": 32.0027, "name": "תל מגידו", "title": "תל מגידו", "qid": "Q1"}  # 300 m
        by_title = {"kind": "ruins", "lon": 35.0, "lat": 32.0045, "name": "תל ב", "title": "תל ב", "qid": "Q2"}
        b = poi("ruins", 35.01, 32.0, name="תל ב", wp="תל ב")
        out = attach([tel, b], {"תל מגידו": "תל.", "תל ב": "תל ב."}, {"Q1": "תל מגידו"}, [far, by_title])
        self.assertEqual(len(out), 2)

    def test_a_long_first_sentence_is_shortened_not_dropped(self):
        t = "מילה " * 100 + "סוף."
        out = clean_extract(t)
        self.assertIsNotNone(out)
        self.assertLessEqual(len(out), 301)

    def test_every_requested_title_of_one_page_gets_its_text(self):
        q = {"normalized": [{"from": "עין_חרוד", "to": "עין חרוד"}],
             "redirects": [{"from": "עין ג'לוד", "to": "עין חרוד"}],
             "pages": [{"title": "עין חרוד", "extract": "עין חרוד הוא מעיין."}]}
        out = texts_from_query(q, ["עין_חרוד", "עין ג'לוד", "עין חרוד"])
        self.assertEqual(set(out), {"עין_חרוד", "עין ג'לוד", "עין חרוד"})

    def test_one_failed_request_loses_only_its_own_texts(self):
        calls = []

        def fake(url, params, tries=4):
            calls.append(params["titles"])
            if len(calls) == 1:
                raise OSError("timeout")
            return {"query": {"pages": [{"title": t, "extract": f"{t} הוא מקום."} for t in params["titles"].split("|")]}}

        real, wiki.get_json = wiki.get_json, fake
        real_sleep, wiki.time.sleep = wiki.time.sleep, lambda s: None
        try:
            out = wiki.extracts([f"מקום {i}" for i in range(30)])
        finally:
            wiki.get_json, wiki.time.sleep = real, real_sleep
        self.assertEqual(len(out), 10)  # the second chunk of 10; the first 20 failed


class Polite(unittest.TestCase):
    def test_too_many_requests_waits_as_asked_and_tries_again(self):
        import io as _io
        import urllib.error
        waits, calls = [], []

        def fake_open(req, timeout=60):
            calls.append(1)
            if len(calls) == 1:
                raise urllib.error.HTTPError(req.full_url, 429, "Too Many Requests", {"Retry-After": "7"}, None)
            return _io.BytesIO(b'{"ok": true}')

        real_open, real_sleep = wiki.urllib.request.urlopen, wiki.time.sleep
        wiki.urllib.request.urlopen, wiki.time.sleep = fake_open, waits.append
        try:
            self.assertEqual(wiki.get_json("https://example.org/api", {}), {"ok": True})
        finally:
            wiki.urllib.request.urlopen, wiki.time.sleep = real_open, real_sleep
        self.assertGreaterEqual(waits[0], 7)


class Index(unittest.TestCase):
    def test_the_article_title_is_kept_for_the_credit(self):
        f = poi("spring", 35.0, 32.0, name="עין", wp="עין (מעיין)")
        attach([f], {"עין (מעיין)": "מעיין."}, {}, [])
        self.assertEqual(build_index([f])[0][6], "עין (מעיין)")

    def test_only_named_points_get_an_index(self):
        fs = [poi("spring", 35.0, 32.0, name="עין", desc="מעיין.", src="wiki"), poi("fuel", 35.1, 32.1)]
        idx = build_index(fs)
        self.assertEqual(idx, [["עין", "spring", 35.0, 32.0, "מעיין.", "wiki", ""]])
        self.assertEqual(fs[0]["properties"]["i"], 0)
        self.assertNotIn("i", fs[1]["properties"])
        self.assertNotIn("desc", fs[0]["properties"])  # the text lives in the index only


if __name__ == "__main__":
    unittest.main()
