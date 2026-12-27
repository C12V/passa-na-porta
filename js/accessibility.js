(function (global) {
  'use strict';

  const STANDARDS = {
    nbr9050: {
      id: 'nbr9050',
      label: 'ABNT NBR 9050:2020',
      doorMinCm: 80,
      corridorMinCm: 90,
      turnCircleDiamCm: 150,
      wheelchairW: 80,
      wheelchairL: 120
    },
    ada: {
      id: 'ada',
      label: 'ADA 2010 (EUA)',
      doorMinCm: 81.5,
      corridorMinCm: 91.5,
      turnCircleDiamCm: 152.5,
      wheelchairW: 80,
      wheelchairL: 120
    }
  };

  function getStandard(id) {
    return STANDARDS[id] || STANDARDS.nbr9050;
  }

  function extractTurningCircles(edt, diamCm, maxCircles) {
    const minRadius = diamCm * 0.5;
    const cols = edt.cols;
    const rows = edt.rows;
    const cs = edt.cellSize;
    const dist = edt.distCm;
    const candidates = [];

    for (let y = 1; y < rows - 1; y++) {
      const rowOff = y * cols;
      for (let x = 1; x < cols - 1; x++) {
        const d = dist[rowOff + x];
        if (d < minRadius) continue;
        // Prefer local maxima on the EDT ridge so circles sit centered inside open rooms.
        let isMax = true;
        for (let dy = -1; dy <= 1 && isMax; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (dist[(y + dy) * cols + (x + dx)] > d + 0.05) {
              isMax = false;
              break;
            }
          }
        }
        if (isMax) {
          candidates.push({
            x: x * cs + cs * 0.5,
            y: y * cs + cs * 0.5,
            maxRadiusCm: d
          });
        }
      }
    }

    candidates.sort(function (a, b) {
      return b.maxRadiusCm - a.maxRadiusCm;
    });

    const chosen = [];
    const minSepSq = Math.pow(diamCm * 0.62, 2);
    const limit = maxCircles || 8;
    for (let i = 0; i < candidates.length && chosen.length < limit; i++) {
      const c = candidates[i];
      let farEnough = true;
      for (let j = 0; j < chosen.length; j++) {
        const dx = c.x - chosen[j].x;
        const dy = c.y - chosen[j].y;
        if (dx * dx + dy * dy < minSepSq) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) {
        chosen.push({
          x: c.x,
          y: c.y,
          radiusCm: minRadius,
          diameterCm: diamCm,
          availableDiamCm: c.maxRadiusCm * 2
        });
      }
    }
    return chosen;
  }

  function detectBottlenecks(edt, std, maxItems) {
    const cols = edt.cols;
    const rows = edt.rows;
    const cs = edt.cellSize;
    const dist = edt.distCm;
    const found = [];

    for (let y = 2; y < rows - 2; y++) {
      for (let x = 2; x < cols - 2; x++) {
        const d = dist[y * cols + x];
        const diam = d * 2;
        if (diam < 20 || diam >= std.corridorMinCm) continue;
        // Local horizontal or vertical ridge identifies narrow doorways/corridors instead of wall-adjacent air.
        const left = dist[y * cols + (x - 1)];
        const right = dist[y * cols + (x + 1)];
        const up = dist[(y - 1) * cols + x];
        const down = dist[(y + 1) * cols + x];
        const ridgeH = d >= left && d >= right && (up < d || down < d);
        const ridgeV = d >= up && d >= down && (left < d || right < d);
        if (!ridgeH && !ridgeV) continue;

        found.push({
          x: x * cs + cs * 0.5,
          y: y * cs + cs * 0.5,
          widthCm: diam,
          deficitCm: std.corridorMinCm - diam,
          critical: diam < std.doorMinCm
        });
      }
    }

    found.sort(function (a, b) {
      return a.widthCm - b.widthCm;
    });

    const filtered = [];
    const minSepSq = 55 * 55;
    const cap = maxItems || 6;
    for (let i = 0; i < found.length && filtered.length < cap; i++) {
      const f = found[i];
      let keep = true;
      for (let j = 0; j < filtered.length; j++) {
        const dx = f.x - filtered[j].x;
        const dy = f.y - filtered[j].y;
        if (dx * dx + dy * dy < minSepSq) {
          keep = false;
          break;
        }
      }
      if (keep) filtered.push(f);
    }
    return filtered;
  }

  function auditFloorplan(floorplan, edt, standardId) {
    const geom = global.PassaNaPorta.Geometry;
    const std = getStandard(standardId);
    const doors = (floorplan.doors || []).map(function (dr, idx) {
      const widthCm = geom.doorLength(dr);
      const ok = widthCm >= std.doorMinCm - 0.5;
      return {
        id: dr.id || 'p-' + (idx + 1),
        label: dr.label || 'Porta ' + (idx + 1),
        x: (dr.x1 + dr.x2) * 0.5,
        y: (dr.y1 + dr.y2) * 0.5,
        widthCm,
        minRequiredCm: std.doorMinCm,
        ok,
        deficitCm: ok ? 0 : std.doorMinCm - widthCm
      };
    });

    const turningCircles = extractTurningCircles(edt, std.turnCircleDiamCm, 8);
    const bottlenecks = detectBottlenecks(edt, std, 6);

    const totalCells = edt.cols * edt.rows;
    let freeCells = 0;
    let turnCells = 0;
    let tightCells = 0;
    let criticalCells = 0;
    for (let i = 0; i < totalCells; i++) {
      if (edt.occupancy[i]) continue;
      freeCells++;
      const diam = edt.distCm[i] * 2;
      if (diam >= std.turnCircleDiamCm) turnCells++;
      else if (diam < std.doorMinCm) criticalCells++;
      else if (diam < std.corridorMinCm) tightCells++;
    }

    const doorsPass = doors.every(function (d) {
      return d.ok;
    });
    const hasTurnZone = turningCircles.length > 0;
    const corridorsPass = bottlenecks.length === 0;
    const overallPass = doorsPass && hasTurnZone && corridorsPass;

    return {
      standard: std,
      doors,
      doorsPass,
      turningCircles,
      hasTurnZone,
      bottlenecks,
      corridorsPass,
      overallPass,
      stats: {
        freeAreaPct: totalCells > 0 ? (freeCells / totalCells) * 100 : 0,
        turnZonePct: freeCells > 0 ? (turnCells / freeCells) * 100 : 0,
        tightPct: freeCells > 0 ? (tightCells / freeCells) * 100 : 0,
        criticalPct: freeCells > 0 ? (criticalCells / freeCells) * 100 : 0
      }
    };
  }

  function runWheelchairRoute(floorplan, edt, standardId, start, goal, opts) {
    const std = getStandard(standardId);
    const planner = global.PassaNaPorta.PlannerSE2;
    const chairSpec = {
      kind: 'cadeira-rodas',
      label: 'Cadeira de Rodas (' + std.wheelchairW + '×' + std.wheelchairL + ' cm)',
      width: std.wheelchairL,
      depth: std.wheelchairW,
      height: 95
    };
    return planner.planSE2(floorplan, chairSpec, edt, start, goal, {
      freeGoalAngle: true,
      includeClosedDoors: !!(opts && opts.includeClosedDoors),
      stepCm: 10,
      maxExpansions: 150000,
      skipDiagnostics: false
    });
  }

  function buildReportJSON(floorplan, audit, wheelchairResult) {
    return {
      tool: 'passa-na-porta',
      timestamp: new Date().toISOString(),
      floorplan: floorplan.name || 'Planta personalizada',
      dimensionsCm: {
        width: floorplan.widthCm,
        height: floorplan.heightCm,
        ceilingHeight: floorplan.ceilingHeightCm || 260,
        doorHeight: floorplan.doorHeightCm || 210
      },
      standard: audit.standard.label,
      thresholdsCm: {
        doorMin: audit.standard.doorMinCm,
        corridorMin: audit.standard.corridorMinCm,
        turnCircleDiameter: audit.standard.turnCircleDiamCm
      },
      compliance: {
        overall: audit.overallPass,
        doors: audit.doorsPass,
        corridors: audit.corridorsPass,
        turnZone360: audit.hasTurnZone
      },
      doors: audit.doors.map(function (d) {
        return {
          label: d.label,
          widthCm: Number(d.widthCm.toFixed(1)),
          minRequiredCm: d.minRequiredCm,
          ok: d.ok,
          deficitCm: Number(d.deficitCm.toFixed(1))
        };
      }),
      turningZonesCount: audit.turningCircles.length,
      bottlenecks: audit.bottlenecks.map(function (b) {
        return {
          x: Math.round(b.x),
          y: Math.round(b.y),
          widthCm: Number(b.widthCm.toFixed(1)),
          deficitCm: Number(b.deficitCm.toFixed(1)),
          critical: b.critical
        };
      }),
      wheelchairRoute: wheelchairResult
        ? {
            found: wheelchairResult.found,
            totalDistCm: wheelchairResult.found ? Number(wheelchairResult.totalDistCm.toFixed(1)) : null,
            minClearanceCm: wheelchairResult.found ? Number(wheelchairResult.tightest.dist.toFixed(1)) : null,
            elapsedMs: Number((wheelchairResult.totalElapsedMs || wheelchairResult.elapsedMs || 0).toFixed(1))
          }
        : null
    };
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.Accessibility = {
    STANDARDS,
    getStandard,
    auditFloorplan,
    extractTurningCircles,
    detectBottlenecks,
    runWheelchairRoute,
    buildReportJSON
  };
})(window);
