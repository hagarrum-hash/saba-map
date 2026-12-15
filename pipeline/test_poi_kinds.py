"""Unit tests for pipeline/poi_kinds.py. Run: python -m unittest discover pipeline"""
import unittest

from poi_kinds import description, poi_kind, wiki_refs


class Kinds(unittest.TestCase):
    def test_the_first_eight_kinds_stay(self):
        self.assertEqual(poi_kind({"natural": "spring"}), "spring")
        self.assertEqual(poi_kind({"tourism": "viewpoint", "man_made": "tower"}), "viewpoint")
        self.assertEqual(poi_kind({"historic": "ruins", "amenity": "place_of_worship"}), "ruins")
        self.assertEqual(poi_kind({"tourism": "picnic_site", "amenity": "shelter"}), "camp")

    def test_landmarks(self):
        self.assertEqual(poi_kind({"landuse": "cemetery"}), "cemetery")
        self.assertEqual(poi_kind({"amenity": "grave_yard"}), "cemetery")
        self.assertEqual(poi_kind({"historic": "tomb"}), "tomb")
        self.assertEqual(poi_kind({"amenity": "place_of_worship", "religion": "jewish"}), "worship")
        self.assertEqual(poi_kind({"historic": "memorial"}), "memorial")
        self.assertEqual(poi_kind({"historic": "monument"}), "memorial")
        self.assertEqual(poi_kind({"man_made": "water_tower"}), "water_tower")
        self.assertEqual(poi_kind({"man_made": "mast"}), "tower")
        self.assertEqual(poi_kind({"man_made": "tower", "tower:type": "communication"}), "tower")
        self.assertEqual(poi_kind({"amenity": "fuel"}), "fuel")
        self.assertEqual(poi_kind({"man_made": "water_well"}), "well")
        self.assertEqual(poi_kind({"man_made": "cistern"}), "well")
        self.assertEqual(poi_kind({"waterway": "waterfall"}), "waterfall")
        self.assertEqual(poi_kind({"amenity": "shelter"}), "shelter")

    def test_clutter_stays_out(self):
        self.assertIsNone(poi_kind({"historic": "memorial", "memorial": "plaque"}))
        self.assertIsNone(poi_kind({"historic": "memorial", "memorial": "stolperstein"}))
        self.assertIsNone(poi_kind({"amenity": "shelter", "shelter_type": "public_transport"}))
        self.assertIsNone(poi_kind({"man_made": "tower", "tower:type": "cooling"}))
        self.assertIsNone(poi_kind({"amenity": "bench"}))


class Texts(unittest.TestCase):
    def test_hebrew_description_first(self):
        self.assertEqual(description({"description:he": "מעיין קטן בצל תאנה", "description": "A small spring"}), "מעיין קטן בצל תאנה")
        self.assertEqual(description({"description": "בריכה עם מים כל השנה"}), "בריכה עם מים כל השנה")

    def test_no_english_only_or_empty(self):
        self.assertIsNone(description({"description": "A small spring"}))
        self.assertIsNone(description({}))

    def test_long_text_is_cut_at_a_word(self):
        d = description({"description:he": "מילה " * 120})
        self.assertLessEqual(len(d), 281)
        self.assertTrue(d.endswith("…"))
        self.assertFalse(d[:-1].endswith(" "))

    def test_wiki_refs(self):
        self.assertEqual(wiki_refs({"wikipedia": "he:עין חרוד", "wikidata": "Q2913"}), ("עין חרוד", "Q2913"))
        self.assertEqual(wiki_refs({"wikipedia": "en:Ein Harod"}), (None, None))
        self.assertEqual(wiki_refs({"wikidata": "Q5 ; Q6"}), (None, "Q5"))
        self.assertEqual(wiki_refs({"wikidata": "bad"}), (None, None))


if __name__ == "__main__":
    unittest.main()
