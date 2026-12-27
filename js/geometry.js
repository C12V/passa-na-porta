(function (global) {
  'use strict';

  const EPS = 1e-6;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function normalizeAngle(rad) {
    const twoPi = Math.PI * 2;
    let a = rad % twoPi;
    if (a < 0) a += twoPi;
    return a;
  }

  function shortestAngleDiff(a, b, period) {
    const p = period || Math.PI * 2;
    let d = (b - a) % p;
    if (d > p * 0.5) d -= p;
    if (d < -p * 0.5) d += p;
    return d;
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function pointToSegmentDistSq(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < EPS) {
      return { d2: distSq(px, py, ax, ay), cx: ax, cy: ay };
    }
    const t = clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1);
    const cx = ax + t * vx;
    const cy = ay + t * vy;
    return { d2: distSq(px, py, cx, cy), cx, cy };
  }

  function pointInRectLocal(px, py, r) {
    const hw = r.w * 0.5;
    const hh = r.h * 0.5;
    return px >= r.x - hw - EPS && px <= r.x + hw + EPS && py >= r.y - hh - EPS && py <= r.y + hh + EPS;
  }

  function rectCorners(r) {
    const hw = r.w * 0.5;
    const hh = r.h * 0.5;
    return [
      { x: r.x - hw, y: r.y - hh },
      { x: r.x + hw, y: r.y - hh },
      { x: r.x + hw, y: r.y + hh },
      { x: r.x - hw, y: r.y + hh }
    ];
  }

  function computeAABB(pts) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  function buildFurnitureShape(spec) {
    const kind = spec.kind || 'sofa-3';
    const w = clamp(Number(spec.width) || 180, 20, 400);
    const d = clamp(Number(spec.depth) || 85, 20, 350);
    const h = clamp(Number(spec.height) || 85, 20, 260);
    const isL = kind === 'sofa-l';
    let parts;
    let outline;
    let symmetric180 = true;

    if (isL) {
      symmetric180 = false;
      const maxArm = Math.max(30, Math.min(w - 30, d - 30));
      const arm = clamp(Number(spec.armThickness) || 85, 30, maxArm);
      const side = spec.chaiseSide === 'left' ? 'left' : 'right';
      const hw = w * 0.5;
      const hd = d * 0.5;
      const mainH = arm;
      const chaiseH = d - arm;

      parts = [
        { x: 0, y: -hd + mainH * 0.5, w: w, h: mainH }
      ];

      if (side === 'right') {
        parts.push({ x: hw - arm * 0.5, y: -hd + mainH + chaiseH * 0.5, w: arm, h: chaiseH });
        outline = [
          { x: -hw, y: -hd },
          { x: hw, y: -hd },
          { x: hw, y: hd },
          { x: hw - arm, y: hd },
          { x: hw - arm, y: -hd + mainH },
          { x: -hw, y: -hd + mainH }
        ];
      } else {
        parts.push({ x: -hw + arm * 0.5, y: -hd + mainH + chaiseH * 0.5, w: arm, h: chaiseH });
        outline = [
          { x: -hw, y: -hd },
          { x: hw, y: -hd },
          { x: hw, y: -hd + mainH },
          { x: -hw + arm, y: -hd + mainH },
          { x: -hw + arm, y: hd },
          { x: -hw, y: hd }
        ];
      }
    } else {
      symmetric180 = kind !== 'cadeira-rodas';
      parts = [{ x: 0, y: 0, w: w, h: d }];
      outline = rectCorners(parts[0]);
    }

    let rCircumscribed = 0;
    for (let i = 0; i < outline.length; i++) {
      const r = Math.hypot(outline[i].x, outline[i].y);
      if (r > rCircumscribed) rCircumscribed = r;
    }

    let pivotInside = false;
    for (let i = 0; i < parts.length; i++) {
      if (pointInRectLocal(0, 0, parts[i])) {
        pivotInside = true;
        break;
      }
    }

    let rInscribed = 0;
    if (pivotInside) {
      let minD2 = Infinity;
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i];
        const b = outline[(i + 1) % outline.length];
        const res = pointToSegmentDistSq(0, 0, a.x, a.y, b.x, b.y);
        if (res.d2 < minD2) minD2 = res.d2;
      }
      rInscribed = Math.sqrt(minD2);
    }

    const partCorners = parts.map(rectCorners);

    return {
      kind,
      label: spec.label || kind,
      width: w,
      depth: d,
      height: h,
      armThickness: isL ? clamp(Number(spec.armThickness) || 85, 30, Math.max(30, Math.min(w - 30, d - 30))) : 0,
      chaiseSide: spec.chaiseSide === 'left' ? 'left' : 'right',
      parts,
      partCorners,
      outline,
      symmetric180,
      anglePeriod: symmetric180 ? Math.PI : Math.PI * 2,
      rCircumscribed,
      rInscribed
    };
  }

  function transformPoints(localPts, x, y, cosA, sinA, out) {
    const target = out || new Array(localPts.length);
    for (let i = 0; i < localPts.length; i++) {
      const p = localPts[i];
      const wx = x + p.x * cosA - p.y * sinA;
      const wy = y + p.x * sinA + p.y * cosA;
      if (target[i]) {
        target[i].x = wx;
        target[i].y = wy;
      } else {
        target[i] = { x: wx, y: wy };
      }
    }
    return target;
  }

  function wallToPolygon(x1, y1, x2, y2, thickness, kind, id) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return null;
    const nx = (-dy / len) * (thickness * 0.5);
    const ny = (dx / len) * (thickness * 0.5);
    const pts = [
      { x: x1 + nx, y: y1 + ny },
      { x: x2 + nx, y: y2 + ny },
      { x: x2 - nx, y: y2 - ny },
      { x: x1 - nx, y: y1 - ny }
    ];
    return {
      id: id || '',
      kind: kind || 'wall',
      pts,
      aabb: computeAABB(pts),
      axes: computeEdgeNormals(pts)
    };
  }

  function computeEdgeNormals(pts) {
    const axes = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < EPS) continue;
      axes.push({ x: -ey / len, y: ex / len });
    }
    return axes;
  }

  function splitWallByDoors(wall, doors) {
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return [];
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const tolPerp = (wall.thickness || 15) * 0.65 + 4;

    const cuts = [];
    for (let i = 0; i < doors.length; i++) {
      const dr = doors[i];
      const d1x = dr.x1 - wall.x1;
      const d1y = dr.y1 - wall.y1;
      const d2x = dr.x2 - wall.x1;
      const d2y = dr.y2 - wall.y1;
      const perp1 = Math.abs(d1x * nx + d1y * ny);
      const perp2 = Math.abs(d2x * nx + d2y * ny);
      if (perp1 > tolPerp || perp2 > tolPerp) continue;
      const t1 = d1x * ux + d1y * uy;
      const t2 = d2x * ux + d2y * uy;
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(len, Math.max(t1, t2));
      if (hi - lo > 5) {
        cuts.push([lo, hi]);
      }
    }

    if (cuts.length === 0) {
      return [{ x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2, thickness: wall.thickness || 15, id: wall.id }];
    }

    cuts.sort(function (a, b) {
      return a[0] - b[0];
    });

    const merged = [cuts[0]];
    for (let i = 1; i < cuts.length; i++) {
      const last = merged[merged.length - 1];
      if (cuts[i][0] <= last[1]) {
        last[1] = Math.max(last[1], cuts[i][1]);
      } else {
        merged.push(cuts[i]);
      }
    }

    const segs = [];
    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      const lo = merged[i][0];
      const hi = merged[i][1];
      if (lo - cursor > 1) {
        segs.push({
          x1: wall.x1 + ux * cursor,
          y1: wall.y1 + uy * cursor,
          x2: wall.x1 + ux * lo,
          y2: wall.y1 + uy * lo,
          thickness: wall.thickness || 15,
          id: wall.id
        });
      }
      cursor = Math.max(cursor, hi);
    }
    if (len - cursor > 1) {
      segs.push({
        x1: wall.x1 + ux * cursor,
        y1: wall.y1 + uy * cursor,
        x2: wall.x2,
        y2: wall.y2,
        thickness: wall.thickness || 15,
        id: wall.id
      });
    }
    return segs;
  }

  function extractObstaclePolygons(floorplan, includeClosedDoors) {
    const walls = floorplan.walls || [];
    const doors = floorplan.doors || [];
    const pillars = floorplan.pillars || [];
    const polys = [];

    for (let i = 0; i < walls.length; i++) {
      const segs = splitWallByDoors(walls[i], doors);
      for (let j = 0; j < segs.length; j++) {
        const s = segs[j];
        const poly = wallToPolygon(s.x1, s.y1, s.x2, s.y2, s.thickness, 'wall', s.id);
        if (poly) polys.push(poly);
      }
    }

    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      const pts = [
        { x: p.x, y: p.y },
        { x: p.x + p.w, y: p.y },
        { x: p.x + p.w, y: p.y + p.h },
        { x: p.x, y: p.y + p.h }
      ];
      polys.push({
        id: p.id || '',
        kind: 'pillar',
        pts,
        aabb: computeAABB(pts),
        axes: [
          { x: 1, y: 0 },
          { x: 0, y: 1 }
        ]
      });
    }

    if (includeClosedDoors) {
      for (let i = 0; i < doors.length; i++) {
        const dr = doors[i];
        const dx = dr.x2 - dr.x1;
        const dy = dr.y2 - dr.y1;
        const len = Math.hypot(dx, dy);
        if (len < 10) continue;
        const ux = dx / len;
        const uy = dy / len;
        const swing = dr.swingDir === -1 ? -1 : 1;
        const hingeAtEnd = dr.hingeEnd === true;
        const hx = hingeAtEnd ? dr.x2 : dr.x1;
        const hy = hingeAtEnd ? dr.y2 : dr.y1;
        const openAngle = (typeof dr.openAngle === 'number' ? dr.openAngle : 90) * (Math.PI / 180);
        const dirSign = hingeAtEnd ? -1 : 1;
        const bx = ux * dirSign;
        const by = uy * dirSign;
        const cosO = Math.cos(openAngle * swing);
        const sinO = Math.sin(openAngle * swing);
        const lx = bx * cosO - by * sinO;
        const ly = bx * sinO + by * cosO;
        const poly = wallToPolygon(hx, hy, hx + lx * len, hy + ly * len, 4, 'door-leaf', dr.id);
        if (poly) polys.push(poly);
      }
    }

    return polys;
  }

  function buildSpatialGrid(polys, widthCm, heightCm, bucketSize) {
    const bSize = bucketSize || 40;
    const cols = Math.max(1, Math.ceil(widthCm / bSize));
    const rows = Math.max(1, Math.ceil(heightCm / bSize));
    const buckets = new Array(cols * rows);
    for (let i = 0; i < buckets.length; i++) buckets[i] = [];

    for (let i = 0; i < polys.length; i++) {
      const aabb = polys[i].aabb;
      const x0 = clamp(Math.floor(aabb.minX / bSize), 0, cols - 1);
      const y0 = clamp(Math.floor(aabb.minY / bSize), 0, rows - 1);
      const x1 = clamp(Math.floor(aabb.maxX / bSize), 0, cols - 1);
      const y1 = clamp(Math.floor(aabb.maxY / bSize), 0, rows - 1);
      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          buckets[gy * cols + gx].push(i);
        }
      }
    }

    return {
      polys,
      cols,
      rows,
      bucketSize: bSize,
      buckets,
      stamp: new Uint32Array(polys.length),
      stampId: 1
    };
  }

  function querySpatialGrid(grid, minX, minY, maxX, maxY, outIndices) {
    const bSize = grid.bucketSize;
    const x0 = clamp(Math.floor(minX / bSize), 0, grid.cols - 1);
    const y0 = clamp(Math.floor(minY / bSize), 0, grid.rows - 1);
    const x1 = clamp(Math.floor(maxX / bSize), 0, grid.cols - 1);
    const y1 = clamp(Math.floor(maxY / bSize), 0, grid.rows - 1);
    const stamp = grid.stamp;
    let id = grid.stampId + 1;
    if (id >= 0xfffffffe) {
      stamp.fill(0);
      id = 1;
    }
    grid.stampId = id;
    outIndices.length = 0;

    for (let gy = y0; gy <= y1; gy++) {
      const rowOff = gy * grid.cols;
      for (let gx = x0; gx <= x1; gx++) {
        const list = grid.buckets[rowOff + gx];
        for (let k = 0; k < list.length; k++) {
          const idx = list[k];
          if (stamp[idx] !== id) {
            stamp[idx] = id;
            outIndices.push(idx);
          }
        }
      }
    }
    return outIndices;
  }

  function projectOntoAxis(pts, ax, ay) {
    let min = pts[0].x * ax + pts[0].y * ay;
    let max = min;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i].x * ax + pts[i].y * ay;
      if (p < min) min = p;
      if (p > max) max = p;
    }
    return [min, max];
  }

  function satPolygonsIntersect(ptsA, axesA, ptsB, axesB) {
    for (let i = 0; i < axesA.length; i++) {
      const ax = axesA[i].x;
      const ay = axesA[i].y;
      const pA = projectOntoAxis(ptsA, ax, ay);
      const pB = projectOntoAxis(ptsB, ax, ay);
      if (pA[1] <= pB[0] + EPS || pB[1] <= pA[0] + EPS) return false;
    }
    for (let i = 0; i < axesB.length; i++) {
      const ax = axesB[i].x;
      const ay = axesB[i].y;
      const pA = projectOntoAxis(ptsA, ax, ay);
      const pB = projectOntoAxis(ptsB, ax, ay);
      if (pA[1] <= pB[0] + EPS || pB[1] <= pA[0] + EPS) return false;
    }
    return true;
  }

  function convexPolygonDistance(ptsA, axesA, ptsB, axesB) {
    if (satPolygonsIntersect(ptsA, axesA, ptsB, axesB)) {
      let minOverlap = Infinity;
      const allAxes = axesA.concat(axesB);
      for (let i = 0; i < allAxes.length; i++) {
        const ax = allAxes[i].x;
        const ay = allAxes[i].y;
        const pA = projectOntoAxis(ptsA, ax, ay);
        const pB = projectOntoAxis(ptsB, ax, ay);
        const overlap = Math.min(pA[1], pB[1]) - Math.max(pA[0], pB[0]);
        if (overlap < minOverlap) minOverlap = overlap;
      }
      return {
        dist: -minOverlap,
        ptA: centroid(ptsA),
        ptB: centroid(ptsB)
      };
    }

    let minD2 = Infinity;
    let bestA = ptsA[0];
    let bestB = ptsB[0];

    for (let i = 0; i < ptsA.length; i++) {
      const p = ptsA[i];
      for (let j = 0; j < ptsB.length; j++) {
        const a = ptsB[j];
        const b = ptsB[(j + 1) % ptsB.length];
        const res = pointToSegmentDistSq(p.x, p.y, a.x, a.y, b.x, b.y);
        if (res.d2 < minD2) {
          minD2 = res.d2;
          bestA = { x: p.x, y: p.y };
          bestB = { x: res.cx, y: res.cy };
        }
      }
    }

    for (let i = 0; i < ptsB.length; i++) {
      const p = ptsB[i];
      for (let j = 0; j < ptsA.length; j++) {
        const a = ptsA[j];
        const b = ptsA[(j + 1) % ptsA.length];
        const res = pointToSegmentDistSq(p.x, p.y, a.x, a.y, b.x, b.y);
        if (res.d2 < minD2) {
          minD2 = res.d2;
          bestA = { x: res.cx, y: res.cy };
          bestB = { x: p.x, y: p.y };
        }
      }
    }

    return { dist: Math.sqrt(minD2), ptA: bestA, ptB: bestB };
  }

  function centroid(pts) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < pts.length; i++) {
      sx += pts[i].x;
      sy += pts[i].y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }

  function createCollisionChecker(floorplan, shape, edt, options) {
    const opts = options || {};
    const polys = opts.polys || extractObstaclePolygons(floorplan, !!opts.includeClosedDoors);
    const grid = opts.grid || buildSpatialGrid(polys, floorplan.widthCm, floorplan.heightCm, 40);
    // Discrete EDT can differ from exact Euclidean distance to polygon edges by up to ~0.71*cellSize.
    const margin = edt ? edt.cellSize * 0.85 + 1.0 : 0;
    const partScratch = shape.partCorners.map(function (c) {
      return c.map(function () {
        return { x: 0, y: 0 };
      });
    });
    const axesScratch = [
      { x: 1, y: 0 },
      { x: 0, y: 1 }
    ];
    const queryScratch = [];
    const widthCm = floorplan.widthCm;
    const heightCm = floorplan.heightCm;
    const rCirc = shape.rCircumscribed;
    const rInsc = shape.rInscribed;

    function exactCheckParts(x, y, cosA, sinA, outHit) {
      axesScratch[0].x = cosA;
      axesScratch[0].y = sinA;
      axesScratch[1].x = -sinA;
      axesScratch[1].y = cosA;

      querySpatialGrid(grid, x - rCirc - 2, y - rCirc - 2, x + rCirc + 2, y + rCirc + 2, queryScratch);

      for (let p = 0; p < shape.partCorners.length; p++) {
        const wPts = transformPoints(shape.partCorners[p], x, y, cosA, sinA, partScratch[p]);
        const pAabb = computeAABB(wPts);
        if (pAabb.minX < 0 || pAabb.minY < 0 || pAabb.maxX > widthCm || pAabb.maxY > heightCm) {
          if (outHit) {
            outHit.x = clamp(x, 0, widthCm);
            outHit.y = clamp(y, 0, heightCm);
          }
          return true;
        }
        for (let k = 0; k < queryScratch.length; k++) {
          const obs = polys[queryScratch[k]];
          const oa = obs.aabb;
          if (pAabb.maxX <= oa.minX || pAabb.minX >= oa.maxX || pAabb.maxY <= oa.minY || pAabb.minY >= oa.maxY) {
            continue;
          }
          if (satPolygonsIntersect(wPts, axesScratch, obs.pts, obs.axes)) {
            if (outHit) {
              const mid = centroid(obs.pts);
              outHit.x = (x + clamp(mid.x, pAabb.minX, pAabb.maxX)) * 0.5;
              outHit.y = (y + clamp(mid.y, pAabb.minY, pAabb.maxY)) * 0.5;
            }
            return true;
          }
        }
      }
      return false;
    }

    function collides(x, y, angleRad, outHit) {
      if (x < 0 || y < 0 || x > widthCm || y > heightCm) {
        if (outHit) {
          outHit.x = clamp(x, 0, widthCm);
          outHit.y = clamp(y, 0, heightCm);
        }
        return true;
      }

      if (edt) {
        const d = edt.sample(x, y);
        if (d > rCirc + margin) return false;
        if (rInsc > margin && d < rInsc - margin) {
          if (outHit) {
            outHit.x = x;
            outHit.y = y;
          }
          return true;
        }
      }

      return exactCheckParts(x, y, Math.cos(angleRad), Math.sin(angleRad), outHit);
    }

    function collidesCosSin(x, y, cosA, sinA) {
      if (x < 0 || y < 0 || x > widthCm || y > heightCm) return true;
      if (edt) {
        const d = edt.sample(x, y);
        if (d > rCirc + margin) return false;
        if (rInsc > margin && d < rInsc - margin) return true;
      }
      return exactCheckParts(x, y, cosA, sinA, null);
    }

    function checkEdgeClear(x0, y0, a0, x1, y1, a1, period) {
      const dPos = Math.hypot(x1 - x0, y1 - y0);
      const dAng = shortestAngleDiff(a0, a1, period);
      const maxDisp = dPos + Math.abs(dAng) * rCirc;
      const steps = Math.max(2, Math.ceil(maxDisp / 3.0));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = y0 + (y1 - y0) * t;
        const a = a0 + dAng * t;
        if (collidesCosSin(x, y, Math.cos(a), Math.sin(a))) {
          return false;
        }
      }
      return true;
    }

    function minClearance(x, y, angleRad) {
      const cosA = Math.cos(angleRad);
      const sinA = Math.sin(angleRad);
      axesScratch[0].x = cosA;
      axesScratch[0].y = sinA;
      axesScratch[1].x = -sinA;
      axesScratch[1].y = cosA;

      const pad = Math.max(45, rCirc + 25);
      querySpatialGrid(grid, x - pad, y - pad, x + pad, y + pad, queryScratch);

      let best = { dist: Infinity, ptA: { x, y }, ptB: { x, y }, obsKind: '' };
      for (let p = 0; p < shape.partCorners.length; p++) {
        const wPts = transformPoints(shape.partCorners[p], x, y, cosA, sinA, partScratch[p]);
        for (let k = 0; k < queryScratch.length; k++) {
          const obs = polys[queryScratch[k]];
          const res = convexPolygonDistance(wPts, axesScratch, obs.pts, obs.axes);
          if (res.dist < best.dist) {
            best = { dist: res.dist, ptA: res.ptA, ptB: res.ptB, obsKind: obs.kind };
          }
        }
      }
      return best;
    }

    return {
      polys,
      grid,
      margin,
      collides,
      collidesCosSin,
      checkEdgeClear,
      minClearance
    };
  }

  function analyzeTilt3D(furniture, doorWidth, doorHeight, ceilingHeight) {
    const dims = [furniture.width, furniture.depth, furniture.height].sort(function (a, b) {
      return a - b;
    });
    const dMin = dims[0];
    const dMid = dims[1];
    const dMax = dims[2];
    const hCeil = Math.max(150, Number(ceilingHeight) || 260);
    const hDoor = Math.max(150, Number(doorHeight) || 210);
    const wDoor = Math.max(40, Number(doorWidth) || 80);

    const clearanceMargin = 2;
    const uprightUnderCeiling = dMax <= hCeil - clearanceMargin;
    const uprightThroughDoor = dMax <= hDoor - clearanceMargin && dMin <= wDoor - clearanceMargin;

    const L = Math.max(furniture.width, furniture.depth);
    const W = Math.min(furniture.width, furniture.depth);
    const H = furniture.height;
    const diagLH = Math.hypot(L, H);
    const phi = Math.atan2(H, L);

    // Solve L*sin(alpha) + H*cos(alpha) = R*sin(alpha + phi) <= limit.
    let bestTiltDeg = 0;
    let effectiveLengthCm = L;
    let canFullVerticalFlip = diagLH <= hCeil - clearanceMargin;

    if (canFullVerticalFlip) {
      bestTiltDeg = 90;
      effectiveLengthCm = H;
    } else if (H <= hCeil - clearanceMargin) {
      const limit = hCeil - clearanceMargin;
      const ratio = clamp(limit / diagLH, -1, 1);
      const aMax = Math.asin(ratio) - phi;
      if (aMax > 0) {
        bestTiltDeg = (aMax * 180) / Math.PI;
        effectiveLengthCm = L * Math.cos(aMax) + H * Math.sin(aMax);
      }
    }

    let doorTiltDeg = null;
    let doorTiltPass = false;
    if (dMin <= wDoor - clearanceMargin) {
      if (dMax <= hDoor - clearanceMargin) {
        doorTiltPass = true;
        doorTiltDeg = 90;
      } else {
        const diagDoor = Math.hypot(L, H);
        const hLim = hDoor - clearanceMargin;
        if (diagDoor <= hLim) {
          doorTiltPass = true;
          doorTiltDeg = 90;
        } else if (H <= hLim) {
          // Check small tilt angles that still fit below doorway lintel height.
          for (let deg = 5; deg <= 85; deg += 1) {
            const rad = (deg * Math.PI) / 180;
            const projV = L * Math.sin(rad) + H * Math.cos(rad);
            if (projV <= hLim) {
              doorTiltPass = true;
              doorTiltDeg = deg;
            }
          }
        }
      }
    }

    const savedCm = Math.max(0, L - effectiveLengthCm);
    const feasible3D = uprightThroughDoor || (uprightUnderCeiling && dMin <= wDoor - clearanceMargin && effectiveLengthCm < L - 5);

    let summary;
    if (uprightThroughDoor) {
      summary = 'Em pé passa direto pela porta de ' + Math.round(wDoor) + 'x' + Math.round(hDoor) + ' cm (altura vertical: ' + Math.round(dMax) + ' cm).';
    } else if (canFullVerticalFlip && dMin <= wDoor - clearanceMargin) {
      summary = 'Diagonal de giro ' + diagLH.toFixed(1) + ' cm cabe no pé-direito de ' + Math.round(hCeil) + ' cm: dá para levantar a 90° e reduzir comprimento para ' + Math.round(H) + ' cm.';
    } else if (bestTiltDeg > 5 && dMin <= wDoor - clearanceMargin) {
      summary = 'Inclinando até ' + bestTiltDeg.toFixed(0) + '° sob o pé-direito (' + Math.round(hCeil) + ' cm), o comprimento cai de ' + Math.round(L) + ' para ' + Math.round(effectiveLengthCm) + ' cm (-' + Math.round(savedCm) + ' cm).';
    } else if (dMin > wDoor - clearanceMargin) {
      summary = 'Mesmo em pé/inclinado, a menor face (' + Math.round(dMin) + ' cm) excede a largura útil da porta (' + Math.round(wDoor) + ' cm).';
    } else {
      summary = 'Pé-direito (' + Math.round(hCeil) + ' cm) e diagonal (' + diagLH.toFixed(1) + ' cm) impedem levantar totalmente a peça na vertical.';
    }

    return {
      dimsSorted: dims,
      ceilingHeight: hCeil,
      doorHeight: hDoor,
      doorWidth: wDoor,
      diagonalLH: diagLH,
      canFullVerticalFlip,
      uprightUnderCeiling,
      uprightThroughDoor,
      bestTiltDeg,
      effectiveLengthCm,
      savedLengthCm: savedCm,
      doorTiltPass,
      doorTiltDeg,
      feasible3D,
      summary
    };
  }

  function pointToPolyDist(px, py, poly) {
    const pts = poly.pts;
    let inside = false;
    let minD2 = Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + EPS) + xi;
      if (intersect) inside = !inside;
      const res = pointToSegmentDistSq(px, py, xi, yi, xj, yj);
      if (res.d2 < minD2) minD2 = res.d2;
    }
    return inside ? 0 : Math.sqrt(minD2);
  }

  function doorLength(door) {
    return Math.hypot(door.x2 - door.x1, door.y2 - door.y1);
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.Geometry = {
    EPS,
    clamp,
    normalizeAngle,
    shortestAngleDiff,
    distSq,
    pointToSegmentDistSq,
    pointToPolyDist,
    computeAABB,
    buildFurnitureShape,
    transformPoints,
    splitWallByDoors,
    extractObstaclePolygons,
    buildSpatialGrid,
    querySpatialGrid,
    satPolygonsIntersect,
    convexPolygonDistance,
    createCollisionChecker,
    analyzeTilt3D,
    doorLength
  };
})(window);
