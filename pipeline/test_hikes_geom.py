"""Unit tests for pipeline/hikes_geom.py. Run: python -m unittest discover pipeline"""
import unittest

from hikes_geom import simplify, stitch


class Stitch(unittest.TestCase):
    def test_ways_in_any_order_and_direction_become_one_line(self):
        a = [(0, 0), (1, 0)]
        b = [(2, 0), (1, 0)]  # reversed
        c = [(2, 0), (3, 0), (3, 1)]
        line = stitch([c, a, b])
        self.assertIn(line, ([(0, 0), (1, 0), (2, 0), (3, 0), (3, 1)], [(3, 1), (3, 0), (2, 0), (1, 0), (0, 0)]))

    def test_a_loop_closes(self):
        line = stitch([[(0, 0), (1, 0)], [(1, 0), (1, 1)], [(1, 1), (0, 0)]])
        self.assertEqual(len(line), 4)
        self.assertEqual(line[0], line[-1])

    def test_a_gap_keeps_the_longest_piece(self):
        long_piece = [(0, 0), (5, 0)]
        line = stitch([[(10, 10), (11, 10)], long_piece])
        self.assertEqual(line, long_piece)

    def test_empty(self):
        self.assertIsNone(stitch([]))


class Simplify(unittest.TestCase):
    def test_straight_points_go_and_corners_stay(self):
        line = [(35.0, 32.0), (35.0005, 32.0), (35.001, 32.0), (35.001, 32.001)]
        self.assertEqual(simplify(line, 10), [(35.0, 32.0), (35.001, 32.0), (35.001, 32.001)])

    def test_short_lines_stay(self):
        self.assertEqual(simplify([(35.0, 32.0), (35.1, 32.0)], 10), [(35.0, 32.0), (35.1, 32.0)])


if __name__ == "__main__":
    unittest.main()
