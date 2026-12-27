(function (global) {
  'use strict';

  const INF = 1e30;

  function createMinHeap(initialCap) {
    let keys = new Float32Array(initialCap || 4096);
    let vals = new Int32Array(initialCap || 4096);
    let size = 0;

    function grow() {
      const nCap = keys.length * 2;
      const nKeys = new Float32Array(nCap);
      const nVals = new Int32Array(nCap);
      nKeys.set(keys);
      nVals.set(vals);
      keys = nKeys;
      vals = nVals;
    }

    function push(key, val) {
      if (size === keys.length) grow();
      let i = size++;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (keys[p] <= key) break;
        keys[i] = keys[p];
        vals[i] = vals[p];
        i = p;
      }
      keys[i] = key;
      vals[i] = val;
    }

    function pop() {
      const topVal = vals[0];
      const topKey = keys[0];
      size--;
      if (size > 0) {
        const lastKey = keys[size];
        const lastVal = vals[size];
        let i = 0;
        const half = size >> 1;
        while (i < half) {
          let left = (i << 1) + 1;
          let right = left + 1;
          let small = left;
          if (right < size && keys[right] < keys[left]) small = right;
          if (lastKey <= keys[small]) break;
          keys[i] = keys[small];
          vals[i] = vals[small];
          i = small;
        }
        keys[i] = lastKey;
        vals[i] = lastVal;
      }
      return { key: topKey, val: topVal };
    }

    return {
      push,
      pop,
      isEmpty: function () {
        return size === 0;
      },
      size: function () {
        return size;
      },
      clear: function () {
        size = 0;
      }
    };
  }

  const DIRS_8 = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2]
  ];

  // Translate + rotate simultaneous moves allow pivoting smoothly around L-corners.
  const SE2_MOVES = [
    [1, 0, 0, 1],
    [-1, 0, 0, 1],
    [0, 1, 0, 1],
    [0, -1, 0, 1],
    [1, 1, 0, Math.SQRT2],
    [1, -1, 0, Math.SQRT2],
    [-1, 1, 0, Math.SQRT2],
    [-1, -1, 0, Math.SQRT2],
    [0, 0, 1, 0],
    [0, 0, -1, 0],
    [1, 0, 1, 1],
    [1, 0, -1, 1],
    [-1, 0, 1, 1],
    [-1, 0, -1, 1],
    [0, 1, 1, 1],
    [0, 1, -1, 1],
    [0, -1, 1, 1],
    [0, -1, -1, 1]
  ];

  function computeDijkstra2D(edt, cols, rows, stepCm, goalIx, goalIy, minRadiusCm) {
    const total = cols * rows;
    const dist = new Float32Array(total);
    dist.fill(INF);
    const closed = new Uint8Array(total);

    const gIdx = goalIy * cols + goalIx;
    if (gIdx < 0 || gIdx >= total) return dist;

    dist[gIdx] = 0;
    const heap = createMinHeap(Math.min(4096, total));
    heap.push(0, gIdx);

    // Conservative threshold so narrow legal doorways stay open in the heuristic field.
    const threshold = Math.max(0, minRadiusCm - edt.cellSize * 0.9 - 1.5);

    while (!heap.isEmpty()) {
      const node = heap.pop();
      const idx = node.val;
      if (closed[idx]) continue;
      closed[idx] = 1;

      const x = idx % cols;
      const y = (idx - x) / cols;
      const baseD = dist[idx];

      for (let d = 0; d < 8; d++) {
        const nx = x + DIRS_8[d][0];
        const ny = y + DIRS_8[d][1];
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const nIdx = ny * cols + nx;
        if (closed[nIdx]) continue;
        const wx = nx * stepCm + stepCm * 0.5;
        const wy = ny * stepCm + stepCm * 0.5;
        if (edt.sample(wx, wy) < threshold && nIdx !== gIdx) continue;
        const nd = baseD + DIRS_8[d][2] * stepCm;
        if (nd < dist[nIdx]) {
          dist[nIdx] = nd;
          heap.push(nd, nIdx);
        }
      }
    }

    return dist;
  }

  function runSingleResolution(floorplan, shape, edt, checker, start, goal, opts) {
    const t0 = performance.now();
    const geom = global.PassaNaPorta.Geometry;
    const stepCm = opts.stepCm || 10;
    const numAngles = shape.symmetric180 ? 36 : 72;
    const period = shape.anglePeriod;
    const dTheta = period / numAngles;
    const maxExpansions = opts.maxExpansions || 140000;
    const freeGoalAngle = !!opts.freeGoalAngle;
    const rotWeightCmPerRad = opts.rotWeight !== undefined ? opts.rotWeight : 14.0;

    const cols = Math.max(1, Math.floor(floorplan.widthCm / stepCm));
    const rows = Math.max(1, Math.floor(floorplan.heightCm / stepCm));
    const totalXY = cols * rows;
    const totalStates = totalXY * numAngles;

    const cosLut = new Float32Array(numAngles);
    const sinLut = new Float32Array(numAngles);
    for (let t = 0; t < numAngles; t++) {
      const a = t * dTheta;
      cosLut[t] = Math.cos(a);
      sinLut[t] = Math.sin(a);
    }

    function toGridX(x) {
      return geom.clamp(Math.round((x - stepCm * 0.5) / stepCm), 0, cols - 1);
    }

    function toGridY(y) {
      return geom.clamp(Math.round((y - stepCm * 0.5) / stepCm), 0, rows - 1);
    }

    function toAngleIdx(rad) {
      let a = rad % period;
      if (a < 0) a += period;
      return Math.round(a / dTheta) % numAngles;
    }

    function stateIndex(ix, iy, it) {
      return (iy * cols + ix) * numAngles + it;
    }

    const startHit = { x: start.x, y: start.y };
    if (checker.collides(start.x, start.y, start.angle, startHit)) {
      return {
        found: false,
        reason: 'start_blocked',
        blockingPoint: startHit,
        expanded: 0,
        elapsedMs: performance.now() - t0,
        stepCm,
        numAngles
      };
    }

    const goalHit = { x: goal.x, y: goal.y };
    if (checker.collides(goal.x, goal.y, goal.angle, goalHit)) {
      return {
        found: false,
        reason: 'goal_blocked',
        blockingPoint: goalHit,
        expanded: 0,
        elapsedMs: performance.now() - t0,
        stepCm,
        numAngles
      };
    }

    const sIx = toGridX(start.x);
    const sIy = toGridY(start.y);
    const sIt = toAngleIdx(start.angle);
    const gIx = toGridX(goal.x);
    const gIy = toGridY(goal.y);
    const gIt = toAngleIdx(goal.angle);

    const heurField = computeDijkstra2D(edt, cols, rows, stepCm, gIx, gIy, shape.rInscribed);
    const sCell = sIy * cols + sIx;
    if (heurField[sCell] >= INF * 0.5) {
      return {
        found: false,
        reason: 'disconnected',
        blockingPoint: { x: start.x, y: start.y },
        bestPose: { x: start.x, y: start.y, angle: start.angle },
        expanded: 0,
        elapsedMs: performance.now() - t0,
        stepCm,
        numAngles,
        heurField
      };
    }

    const gScore = new Float32Array(totalStates);
    gScore.fill(INF);
    const parent = new Int32Array(totalStates);
    parent.fill(-1);
    const closed = new Uint8Array(totalStates);

    const sWorldX = sIx * stepCm + stepCm * 0.5;
    const sWorldY = sIy * stepCm + stepCm * 0.5;
    const gWorldX = gIx * stepCm + stepCm * 0.5;
    const gWorldY = gIy * stepCm + stepCm * 0.5;

    // If snapping the exact start/goal onto the grid center collides, keep the exact coordinates as entry/exit.
    let actualStartX = sWorldX;
    let actualStartY = sWorldY;
    let actualStartA = sIt * dTheta;
    const useExactStart =
      checker.collidesCosSin(sWorldX, sWorldY, cosLut[sIt], sinLut[sIt]) ||
      !checker.checkEdgeClear(start.x, start.y, start.angle, sWorldX, sWorldY, actualStartA, period);

    if (useExactStart) {
      actualStartX = start.x;
      actualStartY = start.y;
      actualStartA = start.angle;
    }

    const sIdx = stateIndex(sIx, sIy, sIt);
    gScore[sIdx] = 0;

    const heap = createMinHeap(8192);
    const h0 = heurField[sCell];
    heap.push(h0, sIdx);

    let expanded = 0;
    let bestState = sIdx;
    let bestHeur = h0;
    let bestHit = null;
    const hitScratch = { x: 0, y: 0 };
    const hitVotes = [];
    let goalReachedState = -1;
    const goalPosTol = Math.max(1, Math.ceil(stepCm * 0.5 / stepCm));
    const angTolSteps = 1;

    function angleDistSteps(a, b) {
      let d = Math.abs(a - b);
      return Math.min(d, numAngles - d);
    }

    function statePose(idx) {
      if (idx === sIdx && useExactStart) {
        return { x: actualStartX, y: actualStartY, angle: actualStartA };
      }
      const it = idx % numAngles;
      const xy = (idx - it) / numAngles;
      const ix = xy % cols;
      const iy = (xy - ix) / cols;
      return {
        x: ix * stepCm + stepCm * 0.5,
        y: iy * stepCm + stepCm * 0.5,
        angle: it * dTheta
      };
    }

    while (!heap.isEmpty() && expanded < maxExpansions) {
      const node = heap.pop();
      const cur = node.val;
      if (closed[cur]) continue;
      closed[cur] = 1;
      expanded++;

      const it = cur % numAngles;
      const xy = (cur - it) / numAngles;
      const ix = xy % cols;
      const iy = (xy - ix) / cols;
      const hCur = heurField[xy];

      if (hCur < bestHeur) {
        bestHeur = hCur;
        bestState = cur;
      }

      const nearGoalXY = Math.abs(ix - gIx) <= goalPosTol && Math.abs(iy - gIy) <= goalPosTol;
      if (nearGoalXY && (freeGoalAngle || angleDistSteps(it, gIt) <= angTolSteps)) {
        const curPose = statePose(cur);
        const endAngle = freeGoalAngle ? curPose.angle : goal.angle;
        if (checker.checkEdgeClear(curPose.x, curPose.y, curPose.angle, goal.x, goal.y, endAngle, period)) {
          goalReachedState = cur;
          break;
        }
      }

      const baseG = gScore[cur];
      const cx = cur === sIdx && useExactStart ? actualStartX : ix * stepCm + stepCm * 0.5;
      const cy = cur === sIdx && useExactStart ? actualStartY : iy * stepCm + stepCm * 0.5;
      const ca = cur === sIdx && useExactStart ? actualStartA : it * dTheta;

      for (let m = 0; m < SE2_MOVES.length; m++) {
        const mv = SE2_MOVES[m];
        const nix = ix + mv[0];
        const niy = iy + mv[1];
        if (nix < 0 || niy < 0 || nix >= cols || niy >= rows) continue;
        const nxy = niy * cols + nix;
        const nh = heurField[nxy];
        if (nh >= INF * 0.5) continue;

        let nit = it + mv[2];
        if (nit < 0) nit += numAngles;
        else if (nit >= numAngles) nit -= numAngles;

        const nIdx = nxy * numAngles + nit;
        if (closed[nIdx]) continue;

        const rotCost = mv[2] !== 0 ? dTheta * rotWeightCmPerRad : 0;
        const moveCost = mv[3] * stepCm + rotCost;
        const tentativeG = baseG + moveCost;
        if (tentativeG >= gScore[nIdx]) continue;

        const nx = nix * stepCm + stepCm * 0.5;
        const ny = niy * stepCm + stepCm * 0.5;
        const na = nit * dTheta;

        if (checker.collidesCosSin(nx, ny, cosLut[nit], sinLut[nit])) {
          if (hCur <= bestHeur + 25 && hitVotes.length < 24) {
            checker.collides(nx, ny, na, hitScratch);
            hitVotes.push({ x: hitScratch.x, y: hitScratch.y, h: hCur });
          }
          continue;
        }

        if (!checker.checkEdgeClear(cx, cy, ca, nx, ny, na, period)) {
          continue;
        }

        gScore[nIdx] = tentativeG;
        parent[nIdx] = cur;
        const angH = freeGoalAngle ? 0 : angleDistSteps(nit, gIt) * dTheta * rotWeightCmPerRad * 0.5;
        heap.push(tentativeG + nh + angH, nIdx);
      }
    }

    if (goalReachedState === -1) {
      if (hitVotes.length > 0) {
        hitVotes.sort(function (a, b) {
          return a.h - b.h;
        });
        bestHit = { x: hitVotes[0].x, y: hitVotes[0].y };
      } else {
        const bp = statePose(bestState);
        bestHit = { x: bp.x, y: bp.y };
      }
      return {
        found: false,
        reason: expanded >= maxExpansions ? 'search_limit' : 'blocked',
        blockingPoint: bestHit,
        bestPose: statePose(bestState),
        expanded,
        elapsedMs: performance.now() - t0,
        stepCm,
        numAngles,
        heurField
      };
    }

    const rawPath = [];
    let cur = goalReachedState;
    while (cur !== -1) {
      rawPath.push(statePose(cur));
      cur = parent[cur];
    }
    rawPath.reverse();

    if (useExactStart || Math.hypot(rawPath[0].x - start.x, rawPath[0].y - start.y) > 0.5) {
      if (rawPath.length > 0 && Math.hypot(rawPath[0].x - start.x, rawPath[0].y - start.y) < 0.5) {
        rawPath[0] = { x: start.x, y: start.y, angle: start.angle };
      } else {
        rawPath.unshift({ x: start.x, y: start.y, angle: start.angle });
      }
    }

    const last = rawPath[rawPath.length - 1];
    const finalAngle = freeGoalAngle ? last.angle : goal.angle;
    if (Math.hypot(last.x - goal.x, last.y - goal.y) > 0.5 || Math.abs(geom.shortestAngleDiff(last.angle, finalAngle, period)) > 0.01) {
      rawPath.push({ x: goal.x, y: goal.y, angle: finalAngle });
    }

    const smoothed = smoothPath(rawPath, checker, period);
    const analysis = analyzePath(smoothed, checker, shape, period);

    return {
      found: true,
      path: smoothed,
      rawLength: rawPath.length,
      totalDistCm: analysis.totalDistCm,
      totalRotDeg: analysis.totalRotDeg,
      tightest: analysis.tightest,
      sweptSamples: analysis.sweptSamples,
      expanded,
      elapsedMs: performance.now() - t0,
      stepCm,
      numAngles
    };
  }

  function smoothPath(path, checker, period) {
    if (path.length <= 2) return path.slice();
    const out = [path[0]];
    let i = 0;
    while (i < path.length - 1) {
      let bestJ = i + 1;
      const limit = Math.min(path.length - 1, i + 14);
      for (let j = limit; j > i + 1; j--) {
        if (checker.checkEdgeClear(path[i].x, path[i].y, path[i].angle, path[j].x, path[j].y, path[j].angle, period)) {
          bestJ = j;
          break;
        }
      }
      out.push(path[bestJ]);
      i = bestJ;
    }
    return out;
  }

  function analyzePath(path, checker, shape, period) {
    const geom = global.PassaNaPorta.Geometry;
    let totalDistCm = 0;
    let totalRotRad = 0;
    const sweptSamples = [];
    let tightest = {
      dist: Infinity,
      poseIndex: 0,
      pose: path[0],
      ptA: { x: path[0].x, y: path[0].y },
      ptB: { x: path[0].x, y: path[0].y }
    };

    for (let i = 0; i < path.length; i++) {
      const a = path[i];
      if (i < path.length - 1) {
        const b = path[i + 1];
        const segD = Math.hypot(b.x - a.x, b.y - a.y);
        const segR = geom.shortestAngleDiff(a.angle, b.angle, period);
        totalDistCm += segD;
        totalRotRad += Math.abs(segR);

        const sampleCount = Math.max(1, Math.ceil((segD + Math.abs(segR) * shape.rCircumscribed) / 14));
        for (let s = 0; s < sampleCount; s++) {
          const t = s / sampleCount;
          const px = a.x + (b.x - a.x) * t;
          const py = a.y + (b.y - a.y) * t;
          const pa = a.angle + segR * t;
          sweptSamples.push({ x: px, y: py, angle: pa });

          const clr = checker.minClearance(px, py, pa);
          if (clr.dist < tightest.dist) {
            tightest = {
              dist: Math.max(0, clr.dist),
              poseIndex: i + t,
              pose: { x: px, y: py, angle: pa },
              ptA: clr.ptA,
              ptB: clr.ptB
            };
          }
        }
      } else {
        sweptSamples.push({ x: a.x, y: a.y, angle: a.angle });
        const clr = checker.minClearance(a.x, a.y, a.angle);
        if (clr.dist < tightest.dist) {
          tightest = {
            dist: Math.max(0, clr.dist),
            poseIndex: path.length - 1,
            pose: { x: a.x, y: a.y, angle: a.angle },
            ptA: clr.ptA,
            ptB: clr.ptB
          };
        }
      }
    }

    if (!isFinite(tightest.dist)) tightest.dist = 0;

    return {
      totalDistCm,
      totalRotDeg: (totalRotRad * 180) / Math.PI,
      tightest,
      sweptSamples
    };
  }

  function findNarrowestDoorWidth(floorplan) {
    const doors = floorplan.doors || [];
    if (doors.length === 0) return 90;
    const geom = global.PassaNaPorta.Geometry;
    let minW = Infinity;
    for (let i = 0; i < doors.length; i++) {
      const len = geom.doorLength(doors[i]);
      if (len < minW) minW = len;
    }
    return isFinite(minW) ? minW : 90;
  }

  function runBinarySearchDiagnostic(floorplan, furnitureSpec, edt, polys, grid, start, goal, opts) {
    const geom = global.PassaNaPorta.Geometry;
    const iterations = 6;
    let lo = 0.25;
    let hi = 1.0;
    let bestPassScale = 0;
    let bestPassSpec = null;

    for (let it = 0; it < iterations; it++) {
      const mid = (lo + hi) * 0.5;
      const scaledSpec = {
        kind: furnitureSpec.kind,
        label: furnitureSpec.label,
        width: Math.max(25, Math.round(furnitureSpec.width * mid)),
        depth: Math.max(25, Math.round(furnitureSpec.depth * mid)),
        height: furnitureSpec.height,
        armThickness: furnitureSpec.armThickness ? Math.max(25, Math.round(furnitureSpec.armThickness * mid)) : undefined,
        chaiseSide: furnitureSpec.chaiseSide
      };
      const shape = geom.buildFurnitureShape(scaledSpec);
      const checker = geom.createCollisionChecker(floorplan, shape, edt, { polys, grid });
      const res = runSingleResolution(floorplan, shape, edt, checker, start, goal, {
        stepCm: 10,
        maxExpansions: 45000,
        freeGoalAngle: opts.freeGoalAngle
      });

      if (res.found) {
        bestPassScale = mid;
        bestPassSpec = scaledSpec;
        lo = mid;
      } else {
        hi = mid;
      }
    }

    if (bestPassSpec) {
      const diffW = Math.max(0, Math.round(furnitureSpec.width - bestPassSpec.width));
      const diffD = Math.max(0, Math.round(furnitureSpec.depth - bestPassSpec.depth));
      const missingCm = Math.max(diffW, diffD, 1);
      return {
        iterations,
        passScale: bestPassScale,
        maxPassingWidth: bestPassSpec.width,
        maxPassingDepth: bestPassSpec.depth,
        missingCm,
        summary: 'Maior dimensão horizontal viável: ' + bestPassSpec.width + '×' + bestPassSpec.depth + ' cm (escala ' + Math.round(bestPassScale * 100) + '%). Faltam ~' + missingCm + ' cm de folga.'
      };
    }

    return {
      iterations,
      passScale: 0,
      maxPassingWidth: 0,
      maxPassingDepth: 0,
      missingCm: Math.round(Math.min(furnitureSpec.width, furnitureSpec.depth)),
      summary: 'Mesmo em 25% do tamanho não há rota livre entre Origem e Destino — verifique paredes ou portas bloqueando a passagem.'
    };
  }

  function planSE2(floorplan, furnitureSpec, edt, start, goal, options) {
    const opts = options || {};
    const geom = global.PassaNaPorta.Geometry;
    const includeClosedDoors = !!opts.includeClosedDoors;
    const shape = geom.buildFurnitureShape(furnitureSpec);
    const polys = opts.polys || geom.extractObstaclePolygons(floorplan, includeClosedDoors);
    const grid = opts.grid || geom.buildSpatialGrid(polys, floorplan.widthCm, floorplan.heightCm, 40);
    const checker = geom.createCollisionChecker(floorplan, shape, edt, { polys, grid });

    const totalT0 = performance.now();
    let res = runSingleResolution(floorplan, shape, edt, checker, start, goal, {
      stepCm: opts.stepCm || 10,
      maxExpansions: opts.maxExpansions || 130000,
      freeGoalAngle: opts.freeGoalAngle !== false,
      rotWeight: opts.rotWeight
    });

    if (!res.found && res.reason !== 'start_blocked' && res.reason !== 'goal_blocked' && !opts.skipRefine) {
      const cols5 = Math.floor(floorplan.widthCm / 5);
      const rows5 = Math.floor(floorplan.heightCm / 5);
      if (cols5 * rows5 <= 22000) {
        const refined = runSingleResolution(floorplan, shape, edt, checker, start, goal, {
          stepCm: 5,
          maxExpansions: 160000,
          freeGoalAngle: opts.freeGoalAngle !== false,
          rotWeight: opts.rotWeight
        });
        if (refined.found) {
          res = refined;
        }
      }
    }

    res.totalElapsedMs = performance.now() - totalT0;
    res.shape = shape;
    res.start = start;
    res.goal = goal;

    if (!res.found && !opts.skipDiagnostics) {
      const narrowDoor = findNarrowestDoorWidth(floorplan);
      res.tilt3D = geom.analyzeTilt3D(
        furnitureSpec,
        narrowDoor,
        floorplan.doorHeightCm || 210,
        floorplan.ceilingHeightCm || 260
      );
      if (res.reason !== 'start_blocked' && res.reason !== 'goal_blocked') {
        res.binarySearch = runBinarySearchDiagnostic(floorplan, furnitureSpec, edt, polys, grid, start, goal, {
          freeGoalAngle: opts.freeGoalAngle !== false
        });
      }
      res.totalElapsedMs = performance.now() - totalT0;
    }

    return res;
  }

  function interpolatePose(path, progress, period) {
    if (!path || path.length === 0) return { x: 0, y: 0, angle: 0 };
    if (path.length === 1 || progress <= 0) return path[0];
    if (progress >= 1) return path[path.length - 1];
    const geom = global.PassaNaPorta.Geometry;
    const f = progress * (path.length - 1);
    const i = Math.floor(f);
    const t = f - i;
    const a = path[i];
    const b = path[Math.min(path.length - 1, i + 1)];
    const dAng = geom.shortestAngleDiff(a.angle, b.angle, period || Math.PI * 2);
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle + dAng * t
    };
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.PlannerSE2 = {
    INF,
    createMinHeap,
    computeDijkstra2D,
    planSE2,
    interpolatePose,
    findNarrowestDoorWidth
  };
})(window);
