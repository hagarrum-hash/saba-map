"""Unit tests for pipeline/trails.py. Run: python -m unittest discover pipeline"""
import math
import unittest

from trails import haversine_m, lane_props, line_length_m, norm_color, osmc_color, relation_color


class Colours(unittest.TestCase):
    def test_osmc_first_field_is_the_trail_colour(self):
        self.assertEqual(osmc_color("red:white:red_stripe"), "red")
        self.assertEqual(osmc_color("blue:white:blue_stripe:orange_stripe_left"), "blue")
        self.assertEqual(osmc_color("yellow:blue:yellow_stripe"), "yellow")

    def test_priority_osmc_then_colour(self):
        self.assertEqual(relation_color({"osmc:symbol": "green:white:green_stripe", "colour": "red"}), "green")
        self.assertEqual(relation_color({"colour": "#FF0000"}), "red")
        self.assertIsNone(relation_color({}))

    def test_unknown_colours_are_other(self):
        self.assertEqual(norm_color("teal"), "other")
        self.assertIsNone(norm_color(""))


class Lanes(unittest.TestCase):
    def test_single_colour_is_centred(self):
        p = lane_props(["red"], False)
        self.assertEqual((p["lanes"], p["c1"], p["o1"]), (1, "red", 0))

    def test_two_colours_side_by_side(self):
        p = lane_props(["red", "green"], False)
        self.assertEqual((p["lanes"], p["o1"], p["o2"]), (2, -0.5, 0.5))

    def test_israel_trail_takes_a_lane(self):
        p = lane_props(["black", "orange"], True)
        self.assertEqual((p["lanes"], p["c1"], p["c2"], p["o1"], p["o2"], p["oi"]), (3, "black", "orange", -1, 0, 1))
        p = lane_props([], True)
        self.assertEqual((p["lanes"], p["oi"], p["c1"]), (1, 0, ""))

    def test_at_most_three_lanes(self):
        p = lane_props(["red", "blue", "green", "black"], True)
        self.assertEqual(p["lanes"], 3)
        self.assertEqual(p["c3"], "")


class Lengths(unittest.TestCase):
    def test_one_degree_latitude(self):
        self.assertAlmostEqual(haversine_m((35, 31), (35, 32)), 111195.08, places=1)

    def test_line_is_sum_of_segments(self):
        pts = [(35.30, 32.60), (35.31, 32.61), (35.33, 32.61)]
        self.assertTrue(math.isclose(line_length_m(pts), haversine_m(pts[0], pts[1]) + haversine_m(pts[1], pts[2])))


if __name__ == "__main__":
    unittest.main()
