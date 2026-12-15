"""Unit tests for pipeline/wiki.py (no network). Run: python -m unittest discover pipeline"""
import unittest

from wiki import attach, build_index, clean_extract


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


class Index(unittest.TestCase):
    def test_only_named_points_get_an_index(self):
        fs = [poi("spring", 35.0, 32.0, name="עין", desc="מעיין.", src="wiki"), poi("fuel", 35.1, 32.1)]
        idx = build_index(fs)
        self.assertEqual(idx, [["עין", "spring", 35.0, 32.0, "מעיין.", "wiki"]])
        self.assertEqual(fs[0]["properties"]["i"], 0)
        self.assertNotIn("i", fs[1]["properties"])
        self.assertNotIn("desc", fs[0]["properties"])  # the text lives in the index only


if __name__ == "__main__":
    unittest.main()
