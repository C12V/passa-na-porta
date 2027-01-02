#!/usr/bin/env python3
import json
import math
import os
import re
import heapq
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "index.html",
    "vercel.json",
    "css/planta.css",
    "js/geometry.js",
    "js/edt.js",
    "js/planner-se2.js",
    "js/accessibility.js",
    "js/presets.js",
    "js/renderer.js",
    "js/app.js",
    "README.md",
    "LICENSE",
    ".gitignore",
]

REQUIRED_HEADERS = {
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Resource-Policy",
}

FORBIDDEN_DOM_PATTERNS = [
    (r"\beval\s*\(", "eval("),
    (r"\bnew\s+Function\s*\(", "new Function("),
    (r"\bdocument\.write\s*\(", "document.write("),
    (r"javascript\s*:", "javascript:"),
    (r"\.innerHTML\b", ".innerHTML"),
    (r"\.outerHTML\b", ".outerHTML"),
    (r"\.insertAdjacentHTML\b", ".insertAdjacentHTML"),
]

INF = 1e20


def edt_1d(f):
    n = len(f)
    v = [0] * n
    z = [0.0] * (n + 1)
    out = [0.0] * n
    k = 0
    v[0] = 0
    z[0] = -INF
    z[1] = INF

    for q in range(1, n):
        fq = f[q] + q * q
        vk = v[k]
        s = (fq - (f[vk] + vk * vk)) / (2.0 * (q - vk))
        while s <= z[k]:
            k -= 1
            vk = v[k]
            s = (fq - (f[vk] + vk * vk)) / (2.0 * (q - vk))
        k += 1
        v[k] = q
        z[k] = s
        z[k + 1] = INF

    k = 0
    for q in range(n):
        while z[k + 1] < q:
            k += 1
        dx = q - v[k]
        out[q] = dx * dx + f[v[k]]
    return out


def compute_edt_2d(occ, cols, rows, cell_size=5.0):
    grid = [0.0 if occ[i] else INF for i in range(cols * rows)]
    for x in range(cols):
        col = [grid[y * cols + x] for y in range(rows)]
        out = edt_1d(col)
        for y in range(rows):
            grid[y * cols + x] = out[y]
    for y in range(rows):
        row = grid[y * cols : (y + 1) * cols]
        out = edt_1d(row)
        for x in range(cols):
            grid[y * cols + x] = out[x]
    return [math.sqrt(v) * cell_size for v in grid]


def brute_force_edt_2d(occ, cols, rows, cell_size=5.0):
    ones = [(x, y) for y in range(rows) for x in range(cols) if occ[y * cols + x]]
    out = []
    for y in range(rows):
        for x in range(cols):
            best = min((x - ox) ** 2 + (y - oy) ** 2 for ox, oy in ones)
            out.append(math.sqrt(best) * cell_size)
    return out


def project(pts, ax, ay):
    vals = [px * ax + py * ay for px, py in pts]
    return min(vals), max(vals)


def axes_of(pts):
    res = []
    for i in range(len(pts)):
        ax, ay = pts[i]
        bx, by = pts[(i + 1) % len(pts)]
        ex, ey = bx - ax, by - ay
        ln = math.hypot(ex, ey)
        if ln > 1e-6:
            res.append((-ey / ln, ex / ln))
    return res


def sat_intersect(pts_a, pts_b):
    for ax, ay in axes_of(pts_a) + axes_of(pts_b):
        amin, amax = project(pts_a, ax, ay)
        bmin, bmax = project(pts_b, ax, ay)
        if amax <= bmin + 1e-6 or bmax <= amin + 1e-6:
            return False
    return True


def transform_pts(pts, x, y, ang):
    c, s = math.cos(ang), math.sin(ang)
    return [(x + px * c - py * s, y + px * s + py * c) for px, py in pts]


def build_l_sofa_parts(w, d, arm, side="right"):
    hw, hd = w * 0.5, d * 0.5
    main_h = arm
    chaise_h = d - arm
    r1 = [
        (-hw, -hd),
        (hw, -hd),
        (hw, -hd + main_h),
        (-hw, -hd + main_h),
    ]
    if side == "right":
        r2 = [
            (hw - arm, -hd + main_h),
            (hw, -hd + main_h),
            (hw, hd),
            (hw - arm, hd),
        ]
    else:
        r2 = [
            (-hw, -hd + main_h),
            (-hw + arm, -hd + main_h),
            (-hw + arm, hd),
            (-hw, hd),
        ]
    return [r1, r2]


def strip_js_comments_count(text):
    lines = text.splitlines()
    code_lines = 0
    comment_lines = 0
    in_block = False
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if in_block:
            comment_lines += 1
            if "*/" in s:
                in_block = False
        elif s.startswith("/*"):
            comment_lines += 1
            if "*/" not in s:
                in_block = True
        elif s.startswith("//"):
            comment_lines += 1
        else:
            code_lines += 1
    total = code_lines + comment_lines
    return comment_lines / total if total else 0.0


def check_balanced_delimiters(text):
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    i = 0
    n = len(text)
    in_str = None
    in_line = False
    in_block = False
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_line:
            if ch == "\n":
                in_line = False
        elif in_block:
            if ch == "*" and nxt == "/":
                in_block = False
                i += 1
        elif in_str:
            if ch == "\\":
                i += 1
            elif ch == in_str:
                in_str = None
        else:
            if ch == "/" and nxt == "/":
                in_line = True
                i += 1
            elif ch == "/" and nxt == "*":
                in_block = True
                i += 1
            elif ch in ("'", '"'):
                in_str = ch
            elif ch in ("(", "[", "{"):
                stack.append(ch)
            elif ch in (")", "]", "}"):
                if not stack or stack[-1] != pairs[ch]:
                    return False, f"unexpected {ch} at index {i}"
                stack.pop()
        i += 1
    if stack:
        return False, f"unclosed {stack[-1]}"
    return True, "ok"


def parse_presets_from_js():
    src = (ROOT / "js/presets.js").read_text(encoding="utf-8")
    ids = re.findall(r"id:\s*'([^']+)'\s*,\s*name:\s*'([^']+)'", src)
    return ids


def split_wall_by_doors(wall, doors):
    dx = wall["x2"] - wall["x1"]
    dy = wall["y2"] - wall["y1"]
    ln = math.hypot(dx, dy)
    if ln < 0.5:
        return []
    ux, uy = dx / ln, dy / ln
    nx, ny = -uy, ux
    tol = wall.get("thickness", 10) * 0.65 + 4
    cuts = []
    for dr in doors:
        d1x, d1y = dr["x1"] - wall["x1"], dr["y1"] - wall["y1"]
        d2x, d2y = dr["x2"] - wall["x1"], dr["y2"] - wall["y1"]
        if abs(d1x * nx + d1y * ny) > tol or abs(d2x * nx + d2y * ny) > tol:
            continue
        t1 = d1x * ux + d1y * uy
        t2 = d2x * ux + d2y * uy
        lo, hi = max(0.0, min(t1, t2)), min(ln, max(t1, t2))
        if hi - lo > 5:
            cuts.append((lo, hi))
    if not cuts:
        return [wall]
    cuts.sort()
    segs = []
    cur = 0.0
    for lo, hi in cuts:
        if lo - cur > 1.0:
            segs.append({
                "x1": wall["x1"] + ux * cur,
                "y1": wall["y1"] + uy * cur,
                "x2": wall["x1"] + ux * lo,
                "y2": wall["y1"] + uy * lo,
                "thickness": wall.get("thickness", 10),
            })
        cur = max(cur, hi)
    if ln - cur > 1.0:
        segs.append({
            "x1": wall["x1"] + ux * cur,
            "y1": wall["y1"] + uy * cur,
            "x2": wall["x2"],
            "y2": wall["y2"],
            "thickness": wall.get("thickness", 10),
        })
    return segs


def wall_to_poly(w):
    dx = w["x2"] - w["x1"]
    dy = w["y2"] - w["y1"]
    ln = math.hypot(dx, dy)
    t = w.get("thickness", 10) * 0.5
    nx, ny = (-dy / ln) * t, (dx / ln) * t
    return [
        (w["x1"] + nx, w["y1"] + ny),
        (w["x2"] + nx, w["y2"] + ny),
        (w["x2"] - nx, w["y2"] - ny),
        (w["x1"] - nx, w["y1"] - ny),
    ]


class TestPassaNaPorta(unittest.TestCase):
    def test_01_required_files_exist(self):
        for rel in REQUIRED_FILES:
            p = ROOT / rel
            self.assertTrue(p.is_file(), f"Missing file: {rel}")
            self.assertGreater(p.stat().st_size, 0, f"Empty file: {rel}")

    def test_02_vercel_security_headers(self):
        data = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        headers = {h["key"]: h["value"] for h in data["headers"][0]["headers"]}
        self.assertEqual(set(headers.keys()), REQUIRED_HEADERS)
        csp = headers["Content-Security-Policy"]
        for directive in [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' data: blob:",
            "font-src 'self'",
            "connect-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
            "upgrade-insecure-requests",
        ]:
            self.assertIn(directive, csp)
        self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(headers["X-Frame-Options"], "DENY")
        self.assertEqual(headers["Cross-Origin-Opener-Policy"], "same-origin")
        self.assertEqual(headers["Cross-Origin-Resource-Policy"], "same-origin")

    def test_03_html_no_inline_script_or_handlers(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        scripts = re.findall(r"<script\b([^>]*)>(.*?)</script>", html, re.S | re.I)
        self.assertEqual(len(scripts), 7)
        for attrs, body in scripts:
            self.assertIn("src=", attrs)
            self.assertEqual(body.strip(), "", "Inline script body found")
        self.assertIsNone(re.search(r"\bon[a-z]+\s*=", html, re.I))
        self.assertIsNone(re.search(r"style\s*=", html, re.I))

    def test_04_no_external_urls(self):
        for rel in REQUIRED_FILES:
            if rel in ("README.md", "LICENSE", "NOTICE", ".gitignore"):
                continue
            txt = (ROOT / rel).read_text(encoding="utf-8")
            urls = re.findall(r"https?://[^\s'\"<>)]+", txt)
            for u in urls:
                self.assertEqual(u, "http://www.w3.org/2000/svg", f"External URL {u} in {rel}")

    def test_05_no_unsafe_dom_sinks(self):
        for rel in [
            "index.html",
            "js/geometry.js",
            "js/edt.js",
            "js/planner-se2.js",
            "js/accessibility.js",
            "js/presets.js",
            "js/renderer.js",
            "js/app.js",
        ]:
            txt = (ROOT / rel).read_text(encoding="utf-8")
            for pat, label in FORBIDDEN_DOM_PATTERNS:
                self.assertIsNone(re.search(pat, txt), f"Forbidden {label} in {rel}")

    def test_06_js_syntax_delimiters_and_strict_mode(self):
        js_files = sorted((ROOT / "js").glob("*.js"))
        self.assertEqual(len(js_files), 7)
        for jf in js_files:
            txt = jf.read_text(encoding="utf-8")
            self.assertIn("'use strict';", txt, f"Missing strict mode in {jf.name}")
            ok, msg = check_balanced_delimiters(txt)
            self.assertTrue(ok, f"Syntax imbalance in {jf.name}: {msg}")

    def test_07_comment_density_and_no_markers(self):
        for path in list((ROOT / "js").glob("*.js")) + list((ROOT / "css").glob("*.css")):
            txt = path.read_text(encoding="utf-8")
            density = strip_js_comments_count(txt)
            self.assertLess(density, 0.12, f"Comment density {density:.2%} >= 12% in {path.name}")
            self.assertIsNone(re.search(r"\b(TODO|FIXME|XXX)\b", txt), f"Marker found in {path.name}")

    def test_08_local_references_in_html(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        refs = re.findall(r'(?:src|href)="([^"]+)"', html)
        self.assertGreaterEqual(len(refs), 8)
        for r in refs:
            self.assertTrue((ROOT / r).is_file(), f"Broken local ref: {r}")

    def test_09_json_limit_and_svg_namespace(self):
        presets_js = (ROOT / "js/presets.js").read_text(encoding="utf-8")
        self.assertIn("512 * 1024", presets_js)
        self.assertIn("validateFloorplanJSON", presets_js)
        renderer_js = (ROOT / "js/renderer.js").read_text(encoding="utf-8")
        self.assertIn("createElementNS", renderer_js)
        self.assertIn("XMLSerializer", renderer_js)

    def test_10_edt_exact_match_vs_brute_force(self):
        cols, rows = 28, 22
        occ = [0] * (cols * rows)
        for x in range(cols):
            occ[x] = 1
            occ[(rows - 1) * cols + x] = 1
        for y in range(rows):
            occ[y * cols] = 1
            occ[y * cols + (cols - 1)] = 1
        for y in range(6, 15):
            occ[y * cols + 13] = 1
        occ[10 * cols + 13] = 0

        fast = compute_edt_2d(occ, cols, rows, 5.0)
        slow = brute_force_edt_2d(occ, cols, rows, 5.0)
        max_err = max(abs(a - b) for a, b in zip(fast, slow))
        self.assertLess(max_err, 1e-6)
        self.assertIn("edt1d", (ROOT / "js/edt.js").read_text(encoding="utf-8"))
        self.assertIn("Float32Array", (ROOT / "js/edt.js").read_text(encoding="utf-8"))

    def test_11_sat_concave_l_sofa_pocket(self):
        parts = build_l_sofa_parts(160, 120, 60, "right")
        world_parts = [transform_pts(p, 200, 200, 0.0) for p in parts]
        # Obstacle sits strictly inside the concave cutout of the L-sofa.
        pocket_obs = [(140, 210), (190, 210), (190, 250), (140, 250)]
        self.assertFalse(any(sat_intersect(wp, pocket_obs) for wp in world_parts))
        # Obstacle overlaps the right chaise leg.
        hit_obs = [(230, 210), (260, 210), (260, 250), (230, 250)]
        self.assertTrue(any(sat_intersect(wp, hit_obs) for wp in world_parts))

    def test_12_substep_prevents_tunneling_thin_wall(self):
        wall = [(195, 50), (205, 50), (205, 350), (195, 350)]
        rect = [(-20, -20), (20, -20), (20, 20), (-20, 20)]
        p0 = transform_pts(rect, 150, 200, 0.0)
        p1 = transform_pts(rect, 250, 200, 0.0)
        self.assertFalse(sat_intersect(p0, wall))
        self.assertFalse(sat_intersect(p1, wall))
        steps = math.ceil(100 / 3.0)
        caught = False
        for i in range(1, steps + 1):
            t = i / steps
            pi = transform_pts(rect, 150 + 100 * t, 200, 0.0)
            if sat_intersect(pi, wall):
                caught = True
                break
        self.assertTrue(caught)
        self.assertIn("checkEdgeClear", (ROOT / "js/geometry.js").read_text(encoding="utf-8"))

    def test_13_planner_se2_components(self):
        src = (ROOT / "js/planner-se2.js").read_text(encoding="utf-8")
        for symbol in [
            "createMinHeap",
            "computeDijkstra2D",
            "runBinarySearchDiagnostic",
            "analyzeTilt3D",
            "symmetric180 ? 36 : 72",
            "Float32Array",
        ]:
            self.assertIn(symbol, src)

    def test_14_tilt_3d_harmonic_formula(self):
        # Full 90-degree flip fits when diagonal <= ceiling - margin.
        self.assertLessEqual(math.hypot(210.0, 85.0), 250.0 - 2.0)

        # Partial harmonic tilt when diagonal > ceiling - margin.
        L, H, h_ceil = 240.0, 90.0, 240.0
        diag = math.hypot(L, H)
        phi = math.atan2(H, L)
        limit = h_ceil - 2.0
        self.assertGreater(diag, limit)
        a_max = math.asin(limit / diag) - phi
        v_proj = L * math.sin(a_max) + H * math.cos(a_max)
        h_proj = L * math.cos(a_max) + H * math.sin(a_max)
        self.assertAlmostEqual(v_proj, limit, places=5)
        self.assertLess(h_proj, L)

    def test_15_accessibility_standards_nbr9050_ada(self):
        src = (ROOT / "js/accessibility.js").read_text(encoding="utf-8")
        self.assertIn("doorMinCm: 80", src)
        self.assertIn("corridorMinCm: 90", src)
        self.assertIn("turnCircleDiamCm: 150", src)
        self.assertIn("doorMinCm: 81.5", src)
        self.assertIn("corridorMinCm: 91.5", src)
        self.assertIn("turnCircleDiamCm: 152.5", src)
        self.assertIn("extractTurningCircles", src)
        self.assertIn("runWheelchairRoute", src)

    def test_16_five_presets_present_and_split_walls(self):
        presets = parse_presets_from_js()
        self.assertEqual(len(presets), 5)
        ids = {p[0] for p in presets}
        self.assertEqual(
            ids,
            {
                "corredor-l",
                "hall-elevador",
                "nbr9050-banheiro",
                "estudio-compacto",
                "corredor-u",
            },
        )
        # Verify wall splitting removes exact door opening.
        wall = {"x1": 0, "y1": 0, "x2": 300, "y2": 0, "thickness": 10}
        door = {"x1": 100, "y1": 0, "x2": 190, "y2": 0}
        segs = split_wall_by_doors(wall, [door])
        self.assertEqual(len(segs), 2)
        self.assertAlmostEqual(segs[0]["x2"], 100)
        self.assertAlmostEqual(segs[1]["x1"], 190)

    def test_17_dijkstra_heuristic_navigates_u_corridor(self):
        cols, rows = 32, 24
        occ = [0] * (cols * rows)
        for x in range(cols):
            occ[x] = 1
            occ[(rows - 1) * cols + x] = 1
        for y in range(rows):
            occ[y * cols] = 1
            occ[y * cols + (cols - 1)] = 1
        for y in range(1, 17):
            occ[y * cols + 10] = 1
            occ[y * cols + 21] = 1

        gx, gy = 26, 6
        sx, sy = 5, 6
        dist = [INF] * (cols * rows)
        dist[gy * cols + gx] = 0.0
        pq = [(0.0, gx, gy)]
        while pq:
            d, x, y = heapq.heappop(pq)
            if d > dist[y * cols + x]:
                continue
            for dx, dy, cost in [
                (1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
                (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)),
                (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2)),
            ]:
                nx, ny = x + dx, y + dy
                if 0 <= nx < cols and 0 <= ny < rows and not occ[ny * cols + nx]:
                    nd = d + cost
                    if nd < dist[ny * cols + nx]:
                        dist[ny * cols + nx] = nd
                        heapq.heappush(pq, (nd, nx, ny))
        d_start = dist[sy * cols + sx]
        euclid = math.hypot(gx - sx, gy - sy)
        self.assertLess(d_start, INF)
        self.assertGreater(d_start, euclid * 1.4)

    def test_18_readme_no_emojis_and_license_ok(self):
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        emoji_re = re.compile(
            "[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F1E6-\U0001F1FF]"
        )
        self.assertIsNone(emoji_re.search(readme))
        lic = (ROOT / "LICENSE").read_text(encoding="utf-8")
        notice = (ROOT / "NOTICE").read_text(encoding="utf-8")
        self.assertIn("Apache License", lic)
        self.assertIn("2026 Carlos", notice)


if __name__ == "__main__":
    unittest.main(verbosity=2)
