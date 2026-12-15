"""Unit tests for pipeline/streams.py. Run: python -m unittest discover pipeline"""
import unittest

from streams import stream_props


class Streams(unittest.TestCase):
    def test_streams_and_rivers_with_hebrew_names(self):
        self.assertEqual(stream_props({"waterway": "stream", "name:he": "נחל עמוד", "name": "Wadi"}), {"kind": "stream", "name": "נחל עמוד"})
        self.assertEqual(stream_props({"waterway": "wadi", "name": "נחל צין"}), {"kind": "stream", "name": "נחל צין"})
        self.assertEqual(stream_props({"waterway": "river", "name": "הירדן"}), {"kind": "river", "name": "הירדן"})
        self.assertEqual(stream_props({"waterway": "stream"}), {"kind": "stream"})

    def test_ditches_drains_and_underground_stay_out(self):
        self.assertIsNone(stream_props({"waterway": "drain"}))
        self.assertIsNone(stream_props({"waterway": "ditch"}))
        self.assertIsNone(stream_props({"waterway": "stream", "tunnel": "culvert"}))
        self.assertIsNone(stream_props({"waterway": "stream", "location": "underground"}))
        self.assertIsNone(stream_props({"highway": "path"}))


if __name__ == "__main__":
    unittest.main()
