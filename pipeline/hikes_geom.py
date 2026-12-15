"""Geometry for ready hikes: the ways of an OSM hiking route joined into one
line, and the line simplified. No osmium here, so it can be tested anywhere."""
from __future__ import annotations

import math

Pt = tuple[float, float]


def _len(line: list[Pt]) -> float:
    return sum(math.dist(line[i], line[i + 1]) for i in range(len(line) - 1))


def _grow(seed: list[Pt], others: list[list[Pt]]) -> list[Pt]:
    """Join ways to both ends of `seed`, first match first, until none fits."""
    line, pending = list(seed), [list(w) for w in others]
    grew = True
    while grew:
        grew = False
        for i, w in enumerate(pending):
            if w[0] == line[-1]:
                line = line + w[1:]
            elif w[-1] == line[-1]:
                line = line + w[-2::-1]
            elif w[-1] == line[0]:
                line = w[:-1] + line
            elif w[0] == line[0]:
                line = w[:0:-1] + line
            else:
                continue
            pending.pop(i)
            grew = True
            break
    return line


def stitch(ways: list[list[Pt]]) -> list[Pt] | None:
    """Join ways that share end points, in any order and direction. Each way is
    tried as the start, and the longest joined line is kept: so a short spur,
    a figure-eight or a lollipop does not depend on the order of the members."""
    ways = [list(w) for w in ways if len(w) >= 2]
    best: list[Pt] | None = None
    for i, seed in enumerate(ways):
        line = _grow(seed, ways[:i] + ways[i + 1:])
        if best is None or _len(line) > _len(best):
            best = line
    return best


def simplify(line: list[Pt], tol_m: float) -> list[Pt]:
    """Douglas-Peucker with a tolerance in metres (lon/lat input)."""
    if len(line) < 3:
        return list(line)
    k = math.cos(math.radians(line[0][1]))
    tol = tol_m / 111_320

    def dist(p: Pt, a: Pt, b: Pt) -> float:
        ax, ay, bx, by, px, py = a[0] * k, a[1], b[0] * k, b[1], p[0] * k, p[1]
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        t = 0 if L == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
        return math.hypot(px - (ax + t * dx), py - (ay + t * dy))

    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        i, j = stack.pop()
        far, at = 0.0, -1
        for m in range(i + 1, j):
            d = dist(line[m], line[i], line[j])
            if d > far:
                far, at = d, m
        if at >= 0 and far > tol:
            keep[at] = True
            stack += [(i, at), (at, j)]
    return [p for p, kp in zip(line, keep) if kp]
