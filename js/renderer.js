(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const PALETTES = {
    light: {
      paper: '#F5F2EB',
      stageBg: '#E7E2D8',
      gridMinor: 'rgba(27, 36, 48, 0.055)',
      gridMajor: 'rgba(27, 36, 48, 0.13)',
      rulerBg: '#ECE7DC',
      rulerInk: '#4A5568',
      wallFill: '#24303F',
      wallStroke: '#101822',
      pillarFill: '#334155',
      pillarHatch: 'rgba(245, 242, 235, 0.45)',
      doorArc: 'rgba(15, 122, 97, 0.55)',
      doorLeaf: '#0F7A61',
      doorGap: '#F5F2EB',
      labelInk: 'rgba(27, 36, 48, 0.55)',
      startInk: '#0F7A61',
      goalInk: '#1D4ED8',
      pathInk: '#1D4ED8',
      sweptFill: 'rgba(29, 78, 216, 0.085)',
      sweptStroke: 'rgba(29, 78, 216, 0.18)',
      furnFill: 'rgba(217, 119, 6, 0.24)',
      furnStroke: '#92400E',
      furnDetail: 'rgba(146, 64, 14, 0.55)',
      tightInk: '#B45309',
      blockInk: '#C8412B',
      turnOk: 'rgba(15, 122, 97, 0.72)',
      turnFill: 'rgba(15, 122, 97, 0.10)',
      badgeBg: 'rgba(255, 255, 255, 0.94)'
    },
    dark: {
      paper: '#0D1B2A',
      stageBg: '#09131E',
      gridMinor: 'rgba(148, 197, 255, 0.065)',
      gridMajor: 'rgba(148, 197, 255, 0.16)',
      rulerBg: '#112236',
      rulerInk: '#93B4D8',
      wallFill: '#DCE7F3',
      wallStroke: '#FFFFFF',
      pillarFill: '#9FB8D4',
      pillarHatch: 'rgba(13, 27, 42, 0.55)',
      doorArc: 'rgba(52, 211, 153, 0.7)',
      doorLeaf: '#34D399',
      doorGap: '#0D1B2A',
      labelInk: 'rgba(203, 224, 246, 0.62)',
      startInk: '#34D399',
      goalInk: '#60A5FA',
      pathInk: '#60A5FA',
      sweptFill: 'rgba(96, 165, 250, 0.11)',
      sweptStroke: 'rgba(96, 165, 250, 0.24)',
      furnFill: 'rgba(251, 191, 36, 0.26)',
      furnStroke: '#FBBF24',
      furnDetail: 'rgba(251, 191, 36, 0.58)',
      tightInk: '#F59E0B',
      blockInk: '#F87171',
      turnOk: 'rgba(52, 211, 153, 0.85)',
      turnFill: 'rgba(52, 211, 153, 0.12)',
      badgeBg: 'rgba(17, 34, 54, 0.94)'
    }
  };

  function getPalette(theme) {
    return theme === 'dark' ? PALETTES.dark : PALETTES.light;
  }

  function buildHeatmapCanvas(edt, std) {
    const off = document.createElement('canvas');
    off.width = edt.cols;
    off.height = edt.rows;
    const ctx = off.getContext('2d');
    const img = ctx.createImageData(edt.cols, edt.rows);
    const data = img.data;
    const dist = edt.distCm;
    const occ = edt.occupancy;
    const dDoor = std.doorMinCm;
    const dCorr = std.corridorMinCm;
    const dTurn = std.turnCircleDiamCm;

    for (let i = 0; i < dist.length; i++) {
      const p = i * 4;
      if (occ[i]) {
        data[p + 3] = 0;
        continue;
      }
      const diam = dist[i] * 2;
      if (diam >= dTurn) {
        data[p] = 15;
        data[p + 1] = 160;
        data[p + 2] = 115;
        data[p + 3] = 88;
      } else if (diam >= dCorr) {
        data[p] = 56;
        data[p + 1] = 148;
        data[p + 2] = 214;
        data[p + 3] = 52;
      } else if (diam >= dDoor) {
        data[p] = 228;
        data[p + 1] = 145;
        data[p + 2] = 30;
        data[p + 3] = 88;
      } else {
        data[p] = 208;
        data[p + 1] = 56;
        data[p + 2] = 44;
        data[p + 3] = 118;
      }
    }

    ctx.putImageData(img, 0, 0);
    return off;
  }

  function drawFurnitureShape(ctx, shape, pose, palette, style) {
    const geom = global.PassaNaPorta.Geometry;
    const cosA = Math.cos(pose.angle);
    const sinA = Math.sin(pose.angle);
    const outline = geom.transformPoints(shape.outline, pose.x, pose.y, cosA, sinA);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(outline[0].x, outline[0].y);
    for (let i = 1; i < outline.length; i++) {
      ctx.lineTo(outline[i].x, outline[i].y);
    }
    ctx.closePath();

    if (style === 'swept') {
      ctx.fillStyle = palette.sweptFill;
      ctx.fill();
      ctx.strokeStyle = palette.sweptStroke;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (style === 'ghost-start' || style === 'ghost-goal') {
      const col = style === 'ghost-start' ? palette.startInk : palette.goalInk;
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    if (style === 'blocked') {
      ctx.fillStyle = 'rgba(200, 65, 43, 0.24)';
      ctx.strokeStyle = palette.blockInk;
      ctx.lineWidth = 2.4;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.fillStyle = palette.furnFill;
    ctx.fill();
    ctx.strokeStyle = palette.furnStroke;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    // Subtle interior drafting lines so each furniture category reads clearly on plan.
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    ctx.strokeStyle = palette.furnDetail;
    ctx.lineWidth = 1.2;

    const hw = shape.width * 0.5;
    const hd = shape.depth * 0.5;

    if (shape.kind === 'sofa-l') {
      ctx.beginPath();
      ctx.moveTo(-hw + 5, -hd + 11);
      ctx.lineTo(hw - 5, -hd + 11);
      if (shape.chaiseSide === 'right') {
        ctx.moveTo(hw - 11, -hd + 11);
        ctx.lineTo(hw - 11, hd - 5);
      } else {
        ctx.moveTo(-hw + 11, -hd + 11);
        ctx.lineTo(-hw + 11, hd - 5);
      }
      ctx.stroke();
    } else if (shape.kind === 'sofa-3') {
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -hd + 12);
      ctx.lineTo(hw - 6, -hd + 12);
      ctx.moveTo(-hw / 3, -hd + 12);
      ctx.lineTo(-hw / 3, hd - 4);
      ctx.moveTo(hw / 3, -hd + 12);
      ctx.lineTo(hw / 3, hd - 4);
      ctx.stroke();
    } else if (shape.kind === 'cama-queen' || shape.kind === 'cama-casal') {
      const pw = (shape.depth - 22) * 0.44;
      ctx.strokeRect(-hw + 8, -hd + 8, 28, pw);
      ctx.strokeRect(-hw + 8, hd - 8 - pw, 28, pw);
      ctx.beginPath();
      ctx.moveTo(-hw + 48, -hd);
      ctx.lineTo(-hw + 48, hd);
      ctx.stroke();
    } else if (shape.kind === 'piano') {
      ctx.fillStyle = palette.furnDetail;
      ctx.fillRect(-hw + 4, hd - 16, shape.width - 8, 12);
    } else if (shape.kind === 'cadeira-rodas') {
      ctx.beginPath();
      ctx.arc(-10, 0, Math.min(26, hd - 6), 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-hw + 10, -hd + 4);
      ctx.lineTo(-hw + 10, hd - 4);
      ctx.moveTo(hw - 18, -hd + 10);
      ctx.lineTo(hw - 2, -hd + 16);
      ctx.moveTo(hw - 18, hd - 10);
      ctx.lineTo(hw - 2, hd - 16);
      ctx.stroke();
    } else if (shape.kind === 'geladeira') {
      ctx.beginPath();
      ctx.moveTo(-hw, hd - 16);
      ctx.lineTo(hw, hd - 16);
      ctx.stroke();
    }

    ctx.fillStyle = palette.furnStroke;
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    let heatmapCache = { key: '', canvas: null };

    function ensureHeatmap(edt, std, version) {
      const key = version + ':' + std.id + ':' + edt.cols + 'x' + edt.rows;
      if (heatmapCache.key !== key || !heatmapCache.canvas) {
        heatmapCache = {
          key,
          canvas: buildHeatmapCanvas(edt, std)
        };
      }
      return heatmapCache.canvas;
    }

    function invalidateHeatmap() {
      heatmapCache = { key: '', canvas: null };
    }

    function computeViewTransform(canvasW, canvasH, floorplan, view) {
      const ruler = 28;
      const pad = 24;
      const availW = Math.max(80, canvasW - ruler - pad * 2);
      const availH = Math.max(80, canvasH - ruler - pad * 2);
      const fitScale = Math.min(availW / floorplan.widthCm, availH / floorplan.heightCm);
      const scale = fitScale * (view.zoom || 1);
      const originX = ruler + (canvasW - ruler - floorplan.widthCm * scale) * 0.5 + (view.panX || 0);
      const originY = ruler + (canvasH - ruler - floorplan.heightCm * scale) * 0.5 + (view.panY || 0);
      return { ruler, scale, originX, originY };
    }

    function screenToWorld(sx, sy, canvasW, canvasH, floorplan, view) {
      const t = computeViewTransform(canvasW, canvasH, floorplan, view);
      return {
        x: (sx - t.originX) / t.scale,
        y: (sy - t.originY) / t.scale
      };
    }

    function drawRulers(cw, ch, t, floorplan, palette) {
      const r = t.ruler;
      ctx.fillStyle = palette.rulerBg;
      ctx.fillRect(0, 0, cw, r);
      ctx.fillRect(0, 0, r, ch);

      ctx.strokeStyle = palette.gridMajor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, r);
      ctx.lineTo(cw, r);
      ctx.moveTo(r, 0);
      ctx.lineTo(r, ch);
      ctx.stroke();

      ctx.fillStyle = palette.rulerInk;
      ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const step = t.scale < 0.7 ? 100 : 50;
      for (let cm = 0; cm <= floorplan.widthCm; cm += step) {
        const sx = t.originX + cm * t.scale;
        if (sx < r || sx > cw) continue;
        ctx.beginPath();
        ctx.moveTo(sx, r - 6);
        ctx.lineTo(sx, r);
        ctx.stroke();
        if (cm % 100 === 0 || t.scale > 1.15) {
          ctx.fillText(String(cm), sx, r * 0.45);
        }
      }

      ctx.textAlign = 'right';
      for (let cm = 0; cm <= floorplan.heightCm; cm += step) {
        const sy = t.originY + cm * t.scale;
        if (sy < r || sy > ch) continue;
        ctx.beginPath();
        ctx.moveTo(r - 6, sy);
        ctx.lineTo(r, sy);
        ctx.stroke();
        if (cm % 100 === 0 || t.scale > 1.15) {
          ctx.fillText(String(cm), r - 8, sy);
        }
      }

      ctx.fillStyle = palette.rulerInk;
      ctx.textAlign = 'center';
      ctx.fillText('cm', r * 0.5, r * 0.5);
    }

    function drawDoor(dr, palette) {
      const dx = dr.x2 - dr.x1;
      const dy = dr.y2 - dr.y1;
      const len = Math.hypot(dx, dy);
      if (len < 5) return;
      const baseAngle = Math.atan2(dy, dx);
      const swing = dr.swingDir === -1 ? -1 : 1;
      const openRad = ((typeof dr.openAngle === 'number' ? dr.openAngle : 90) * Math.PI) / 180;
      const endAngle = baseAngle + swing * openRad;

      ctx.save();
      ctx.strokeStyle = palette.doorGap;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(dr.x1, dr.y1);
      ctx.lineTo(dr.x2, dr.y2);
      ctx.stroke();

      ctx.strokeStyle = palette.doorArc;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(dr.x1, dr.y1, len, baseAngle, endAngle, swing < 0);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = palette.doorLeaf;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(dr.x1, dr.y1);
      ctx.lineTo(dr.x1 + Math.cos(endAngle) * len, dr.y1 + Math.sin(endAngle) * len);
      ctx.stroke();

      ctx.fillStyle = palette.doorLeaf;
      ctx.beginPath();
      ctx.arc(dr.x1, dr.y1, 3.2, 0, Math.PI * 2);
      ctx.arc(dr.x2, dr.y2, 3.2, 0, Math.PI * 2);
      ctx.fill();

      const mx = (dr.x1 + dr.x2) * 0.5;
      const my = (dr.y1 + dr.y2) * 0.5;
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.badgeBg;
      ctx.fillRect(mx - 22, my - 8, 44, 16);
      ctx.fillStyle = palette.doorLeaf;
      ctx.fillText(Math.round(len) + 'cm', mx, my);
      ctx.restore();
    }

    function drawMarker(x, y, angleDeg, color, label) {
      const rad = (angleDeg * Math.PI) / 180;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(rad) * 22, Math.sin(rad) * 22);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);
      ctx.restore();
    }

    function render(state) {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(100, Math.round(rect.width));
      const ch = Math.max(100, Math.round(rect.height));
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const palette = getPalette(state.theme);
      const fp = state.floorplan;
      const t = computeViewTransform(cw, ch, fp, state.view);

      ctx.fillStyle = palette.stageBg;
      ctx.fillRect(0, 0, cw, ch);

      ctx.save();
      ctx.translate(t.originX, t.originY);
      ctx.scale(t.scale, t.scale);

      ctx.fillStyle = palette.paper;
      ctx.fillRect(0, 0, fp.widthCm, fp.heightCm);

      if (state.showGrid) {
        ctx.strokeStyle = palette.gridMinor;
        ctx.lineWidth = 1 / t.scale;
        ctx.beginPath();
        for (let x = 0; x <= fp.widthCm; x += 10) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, fp.heightCm);
        }
        for (let y = 0; y <= fp.heightCm; y += 10) {
          ctx.moveTo(0, y);
          ctx.lineTo(fp.widthCm, y);
        }
        ctx.stroke();

        ctx.strokeStyle = palette.gridMajor;
        ctx.beginPath();
        for (let x = 0; x <= fp.widthCm; x += 50) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, fp.heightCm);
        }
        for (let y = 0; y <= fp.heightCm; y += 50) {
          ctx.moveTo(0, y);
          ctx.lineTo(fp.widthCm, y);
        }
        ctx.stroke();
      }

      if (state.showHeatmap && state.edt && state.auditStandard) {
        const hm = ensureHeatmap(state.edt, state.auditStandard, state.edtVersion || 0);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(hm, 0, 0, fp.widthCm, fp.heightCm);
        ctx.restore();
      }

      if (state.showTurnCircles && state.audit && state.audit.turningCircles) {
        const circles = state.audit.turningCircles;
        for (let i = 0; i < circles.length; i++) {
          const c = circles[i];
          ctx.save();
          ctx.fillStyle = palette.turnFill;
          ctx.strokeStyle = palette.turnOk;
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.radiusCm, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(c.x - 10, c.y);
          ctx.lineTo(c.x + 10, c.y);
          ctx.moveTo(c.x, c.y - 10);
          ctx.lineTo(c.x, c.y + 10);
          ctx.stroke();
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
          ctx.fillStyle = palette.turnOk;
          ctx.textAlign = 'center';
          ctx.fillText('Ø ' + c.diameterCm.toFixed(c.diameterCm % 1 ? 1 : 0) + ' cm', c.x, c.y + 22);
          ctx.restore();
        }
      }

      // Draw room labels softly beneath obstacles and furniture.
      if (fp.labels) {
        ctx.fillStyle = palette.labelInk;
        ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < fp.labels.length; i++) {
          ctx.fillText(fp.labels[i].text, fp.labels[i].x, fp.labels[i].y);
        }
      }

      const plan = state.activePlan;
      if (plan && plan.found && state.showSwept && plan.sweptSamples) {
        for (let i = 0; i < plan.sweptSamples.length; i++) {
          drawFurnitureShape(ctx, plan.shape, plan.sweptSamples[i], palette, 'swept');
        }
      }

      // Draw wall segments (already split around doorways) & pillars.
      const polys = state.obstaclePolys || [];
      for (let i = 0; i < polys.length; i++) {
        const poly = polys[i];
        const pts = poly.pts;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
        ctx.closePath();

        if (poly.kind === 'pillar') {
          ctx.fillStyle = palette.pillarFill;
          ctx.fill();
          ctx.strokeStyle = palette.wallStroke;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.strokeStyle = palette.pillarHatch;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          ctx.lineTo(pts[2].x, pts[2].y);
          ctx.moveTo(pts[1].x, pts[1].y);
          ctx.lineTo(pts[3].x, pts[3].y);
          ctx.stroke();
        } else if (poly.kind === 'door-leaf') {
          ctx.fillStyle = palette.doorLeaf;
          ctx.fill();
        } else {
          ctx.fillStyle = palette.wallFill;
          ctx.fill();
          ctx.strokeStyle = palette.wallStroke;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
      }

      if (fp.doors) {
        for (let i = 0; i < fp.doors.length; i++) {
          drawDoor(fp.doors[i], palette);
        }
      }

      if (state.mode === 'audit' && state.audit && state.audit.bottlenecks) {
        const bns = state.audit.bottlenecks;
        for (let i = 0; i < bns.length; i++) {
          const b = bns[i];
          ctx.save();
          ctx.strokeStyle = palette.blockInk;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(b.x, b.y, 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
          ctx.fillStyle = palette.badgeBg;
          ctx.fillRect(b.x - 24, b.y - 30, 48, 15);
          ctx.fillStyle = palette.blockInk;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(Math.round(b.widthCm) + 'cm!', b.x, b.y - 22.5);
          ctx.restore();
        }
      }

      if (plan && plan.found && plan.path.length > 1) {
        ctx.save();
        ctx.strokeStyle = palette.pathInk;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([8, 5]);
        ctx.beginPath();
        ctx.moveTo(plan.path[0].x, plan.path[0].y);
        for (let i = 1; i < plan.path.length; i++) {
          ctx.lineTo(plan.path[i].x, plan.path[i].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (state.currentShape && fp.start && fp.goal) {
        const startPose = { x: fp.start.x, y: fp.start.y, angle: (fp.start.angleDeg * Math.PI) / 180 };
        const goalPose = { x: fp.goal.x, y: fp.goal.y, angle: (fp.goal.angleDeg * Math.PI) / 180 };
        drawFurnitureShape(ctx, state.currentShape, startPose, palette, 'ghost-start');
        drawFurnitureShape(ctx, state.currentShape, goalPose, palette, 'ghost-goal');
      }

      if (plan && plan.found) {
        const curPose = global.PassaNaPorta.PlannerSE2.interpolatePose(plan.path, state.progress, plan.shape.anglePeriod);
        drawFurnitureShape(ctx, plan.shape, curPose, palette, 'active');

        if (plan.tightest && isFinite(plan.tightest.dist)) {
          const tg = plan.tightest;
          ctx.save();
          ctx.strokeStyle = palette.tightInk;
          ctx.fillStyle = palette.tightInk;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(tg.ptA.x, tg.ptA.y);
          ctx.lineTo(tg.ptB.x, tg.ptB.y);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(tg.ptA.x, tg.ptA.y, 4, 0, Math.PI * 2);
          ctx.arc(tg.ptB.x, tg.ptB.y, 4, 0, Math.PI * 2);
          ctx.fill();

          const lx = (tg.ptA.x + tg.ptB.x) * 0.5;
          const ly = (tg.ptA.y + tg.ptB.y) * 0.5 - 16;
          const txt = 'Folga mín: ' + tg.dist.toFixed(1).replace('.', ',') + ' cm';
          ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
          const tw = ctx.measureText(txt).width + 12;
          ctx.fillStyle = palette.badgeBg;
          ctx.strokeStyle = palette.tightInk;
          ctx.lineWidth = 1.4;
          ctx.fillRect(lx - tw * 0.5, ly - 10, tw, 20);
          ctx.strokeRect(lx - tw * 0.5, ly - 10, tw, 20);
          ctx.fillStyle = palette.tightInk;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(txt, lx, ly);
          ctx.restore();
        }
      } else if (plan && !plan.found) {
        if (plan.bestPose && plan.shape) {
          drawFurnitureShape(ctx, plan.shape, plan.bestPose, palette, 'blocked');
        }
        if (plan.blockingPoint) {
          const bp = plan.blockingPoint;
          const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.25;
          ctx.save();
          ctx.strokeStyle = palette.blockInk;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, 16 * pulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bp.x - 8, bp.y - 8);
          ctx.lineTo(bp.x + 8, bp.y + 8);
          ctx.moveTo(bp.x + 8, bp.y - 8);
          ctx.lineTo(bp.x - 8, bp.y + 8);
          ctx.stroke();
          ctx.fillStyle = palette.badgeBg;
          ctx.fillRect(bp.x - 42, bp.y - 36, 84, 18);
          ctx.strokeStyle = palette.blockInk;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bp.x - 42, bp.y - 36, 84, 18);
          ctx.fillStyle = palette.blockInk;
          ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('BLOQUEIO', bp.x, bp.y - 27);
          ctx.restore();
        }
      }

      if (fp.start) drawMarker(fp.start.x, fp.start.y, fp.start.angleDeg, palette.startInk, 'O');
      if (fp.goal) drawMarker(fp.goal.x, fp.goal.y, fp.goal.angleDeg, palette.goalInk, 'D');

      if (state.draftPreview) {
        const dp = state.draftPreview;
        ctx.save();
        ctx.strokeStyle = palette.goalInk;
        ctx.fillStyle = 'rgba(29, 78, 216, 0.16)';
        ctx.lineWidth = dp.kind === 'wall' ? 10 : 2.5;
        ctx.setLineDash([6, 4]);
        if (dp.kind === 'pillar') {
          const x = Math.min(dp.x1, dp.x2);
          const y = Math.min(dp.y1, dp.y2);
          const w = Math.abs(dp.x2 - dp.x1);
          const h = Math.abs(dp.y2 - dp.y1);
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
        } else {
          ctx.beginPath();
          ctx.moveTo(dp.x1, dp.y1);
          ctx.lineTo(dp.x2, dp.y2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.restore();
      drawRulers(cw, ch, t, fp, palette);
      ctx.restore();
    }

    return {
      render,
      screenToWorld,
      computeViewTransform,
      invalidateHeatmap
    };
  }

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      const keys = Object.keys(attrs);
      for (let i = 0; i < keys.length; i++) {
        el.setAttribute(keys[i], String(attrs[keys[i]]));
      }
    }
    if (text !== undefined && text !== null) {
      el.textContent = String(text);
    }
    return el;
  }

  function buildReportSVG(state) {
    const fp = state.floorplan;
    const margin = 40;
    const headerH = 68;
    const footerH = 74;
    const totalW = fp.widthCm + margin * 2;
    const totalH = fp.heightCm + margin * 2 + headerH + footerH;
    const geom = global.PassaNaPorta.Geometry;

    const svg = svgEl('svg', {
      xmlns: SVG_NS,
      viewBox: '0 0 ' + totalW + ' ' + totalH,
      width: totalW,
      height: totalH
    });

    svg.appendChild(svgEl('rect', { x: 0, y: 0, width: totalW, height: totalH, fill: '#F5F2EB' }));
    svg.appendChild(svgEl('rect', {
      x: 16, y: 16, width: totalW - 32, height: totalH - 32,
      fill: 'none', stroke: '#24303F', 'stroke-width': 1.5
    }));

    svg.appendChild(svgEl('text', {
      x: margin, y: 46,
      'font-family': 'ui-sans-serif, system-ui, sans-serif',
      'font-size': 20, 'font-weight': 700, fill: '#1B2430'
    }, 'passa-na-porta — Relatório Técnico: ' + (fp.name || 'Planta')));

    const subText = fp.widthCm + '×' + fp.heightCm + ' cm | Pé-direito: ' + (fp.ceilingHeightCm || 260) + ' cm | Porta: ' + (fp.doorHeightCm || 210) + ' cm';
    svg.appendChild(svgEl('text', {
      x: margin, y: 66,
      'font-family': 'ui-monospace, monospace',
      'font-size': 12, fill: '#4A5568'
    }, subText));

    const g = svgEl('g', { transform: 'translate(' + margin + ',' + headerH + ')' });
    svg.appendChild(g);

    g.appendChild(svgEl('rect', {
      x: 0, y: 0, width: fp.widthCm, height: fp.heightCm,
      fill: '#FFFFFF', stroke: '#CBD5E1', 'stroke-width': 1
    }));

    const plan = state.activePlan;
    if (plan && plan.found && plan.sweptSamples) {
      for (let i = 0; i < plan.sweptSamples.length; i += 2) {
        const s = plan.sweptSamples[i];
        const pts = geom.transformPoints(plan.shape.outline, s.x, s.y, Math.cos(s.angle), Math.sin(s.angle));
        const pStr = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
        g.appendChild(svgEl('polygon', {
          points: pStr,
          fill: 'rgba(29,78,216,0.08)',
          stroke: 'rgba(29,78,216,0.22)',
          'stroke-width': 0.8
        }));
      }
    }

    if (state.mode === 'audit' && state.audit && state.audit.turningCircles) {
      state.audit.turningCircles.forEach(function (c) {
        g.appendChild(svgEl('circle', {
          cx: c.x, cy: c.y, r: c.radiusCm,
          fill: 'rgba(15,122,97,0.12)', stroke: '#0F7A61',
          'stroke-width': 2, 'stroke-dasharray': '7 5'
        }));
        g.appendChild(svgEl('text', {
          x: c.x, y: c.y + 4, 'text-anchor': 'middle',
          'font-family': 'ui-monospace, monospace', 'font-size': 11, fill: '#0F7A61'
        }, 'Ø ' + c.diameterCm + ' cm'));
      });
    }

    const polys = state.obstaclePolys || [];
    for (let i = 0; i < polys.length; i++) {
      const poly = polys[i];
      const pStr = poly.pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      g.appendChild(svgEl('polygon', {
        points: pStr,
        fill: poly.kind === 'pillar' ? '#475569' : '#24303F',
        stroke: '#101822',
        'stroke-width': 1
      }));
    }

    (fp.doors || []).forEach(function (dr) {
      g.appendChild(svgEl('line', {
        x1: dr.x1, y1: dr.y1, x2: dr.x2, y2: dr.y2,
        stroke: '#FFFFFF', 'stroke-width': 10
      }));
      const mx = (dr.x1 + dr.x2) * 0.5;
      const my = (dr.y1 + dr.y2) * 0.5;
      g.appendChild(svgEl('text', {
        x: mx, y: my + 4, 'text-anchor': 'middle',
        'font-family': 'ui-monospace, monospace', 'font-size': 10, fill: '#0F7A61'
      }, Math.round(geom.doorLength(dr)) + 'cm'));
    });

    if (plan && plan.found && plan.path.length > 1) {
      const dStr = plan.path.map(function (p, i) {
        return (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
      }).join(' ');
      g.appendChild(svgEl('path', {
        d: dStr, fill: 'none', stroke: '#1D4ED8',
        'stroke-width': 2.5, 'stroke-dasharray': '8 4'
      }));
      if (plan.tightest) {
        g.appendChild(svgEl('line', {
          x1: plan.tightest.ptA.x, y1: plan.tightest.ptA.y,
          x2: plan.tightest.ptB.x, y2: plan.tightest.ptB.y,
          stroke: '#B45309', 'stroke-width': 2.5
        }));
      }
    }

    const fy = headerH + fp.heightCm + 30;
    let footerMsg;
    if (plan && plan.found) {
      footerMsg = 'PASSA NA HORIZONTAL | Folga mínima: ' + plan.tightest.dist.toFixed(1) + ' cm | Distância: ' + Math.round(plan.totalDistCm) + ' cm | Rotação acumulada: ' + Math.round(plan.totalRotDeg) + '°';
    } else if (plan && !plan.found) {
      footerMsg = 'NÃO PASSA NA HORIZONTAL | ' + (plan.tilt3D ? plan.tilt3D.summary : 'Passagem bloqueada.');
    } else if (state.audit) {
      footerMsg = 'Auditoria ' + state.audit.standard.label + ' | Portas: ' + (state.audit.doorsPass ? 'OK' : 'Pendente') + ' | Zonas de giro 360°: ' + state.audit.turningCircles.length;
    } else {
      footerMsg = 'Relatório vetorial offline — passa-na-porta';
    }

    svg.appendChild(svgEl('text', {
      x: margin, y: fy,
      'font-family': 'ui-monospace, monospace',
      'font-size': 12, 'font-weight': 700, fill: '#1B2430'
    }, footerMsg));

    svg.appendChild(svgEl('text', {
      x: margin, y: fy + 22,
      'font-family': 'ui-monospace, monospace',
      'font-size': 10, fill: '#64748B'
    }, 'Escala 1:1 (unidades em centímetros) — Gerado localmente em ' + new Date().toLocaleString('pt-BR')));

    return new XMLSerializer().serializeToString(svg);
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.Renderer = {
    createRenderer,
    buildReportSVG,
    getPalette
  };
})(window);
