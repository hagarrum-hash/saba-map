"""Geometry for ready hikes: the ways of an OSM hiking route joined into one
line, and the line simplified. No osmium here, so it can be tested anywhere."""
from __future__ import annotations

import math

Pt = tuple[float, float]


def _len(line: list[Pt]) -> float:
    return sum(math.dist(line[i], line[i + 1]) for i in range(len(line) - 1))


def stitch(ways: list[list[Pt]]) -> list[Pt] | None:
    """Join ways that share end points, in any order and direction. Where the
    route has gaps or branches, the longest joined piece is kept."""
    pending = [list(w) for w in ways if len(w) >= 2]
    best: list[Pt] | None = None
    while pending:
        line = pending.pop(0)
        grew = True
        while grew:
            grew = False
            for i, w in enumerate(pending):
                if line[-1] == line[0] and len(line) > 2:
                    break  # a closed loop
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
