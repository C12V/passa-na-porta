(function (global) {
  'use strict';

  const P = global.PassaNaPorta;
  const Geom = P.Geometry;
  const EDT = P.EDT;
  const Planner = P.PlannerSE2;
  const Access = P.Accessibility;
  const Presets = P.Presets;
  const Renderer = P.Renderer;

  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function snap5(v) {
    return Math.round(v / 5) * 5;
  }

  function fmt(n, digits) {
    return Number(n).toFixed(digits === undefined ? 1 : digits).replace('.', ',');
  }

  const preset0 = Presets.getPresetById('corredor-l');

  const state = {
    theme: 'light',
    mode: 'move',
    tool: 'select',
    presetId: preset0.id,
    floorplan: preset0.floorplan,
    furniture: preset0.defaultFurniture,
    currentShape: null,
    standardId: 'nbr9050',
    includeClosedDoors: false,
    freeGoalAngle: true,
    showGrid: true,
    showSwept: true,
    showHeatmap: false,
    showTurnCircles: false,
    view: { zoom: 1, panX: 0, panY: 0 },
    obstaclePolys: [],
    edt: null,
    edtVersion: 0,
    audit: null,
    activePlan: null,
    wheelchairPlan: null,
    progress: 0,
    playing: false,
    lastFrameTs: 0,
    draftStart: null,
    draftPreview: null,
    draggingPan: false,
    panStart: null,
    draggingMarker: null,
    undoStack: [],
    nextId: 100
  };

  let renderer;
  let rafId = 0;

  function pushUndo() {
    state.undoStack.push(JSON.stringify(state.floorplan));
    if (state.undoStack.length > 30) state.undoStack.shift();
  }

  function popUndo() {
    if (state.undoStack.length === 0) return;
    state.floorplan = JSON.parse(state.undoStack.pop());
    rebuildGeometry();
    state.activePlan = null;
    state.wheelchairPlan = null;
    renderResultPanel();
    syncRoomInputs();
    scheduleDraw();
  }

  function rebuildGeometry() {
    state.currentShape = Geom.buildFurnitureShape(state.furniture);
    state.obstaclePolys = Geom.extractObstaclePolygons(state.floorplan, state.includeClosedDoors);
    state.edt = EDT.rasterizeAndComputeEDT(state.floorplan, state.obstaclePolys, 5);
    state.edtVersion++;
    renderer.invalidateHeatmap();
    state.audit = Access.auditFloorplan(state.floorplan, state.edt, state.standardId);
    renderAuditPanel();
    const edtBadge = $('edt-badge');
    if (edtBadge) {
      edtBadge.textContent = 'EDT ' + state.edt.cols + '×' + state.edt.rows + ' em ' + fmt(state.edt.computeTimeMs, 2) + ' ms';
    }
  }

  function scheduleDraw() {
    if (rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick(ts) {
    rafId = 0;
    let keepLoop = false;

    if (state.playing && state.activePlan && state.activePlan.found) {
      if (!state.lastFrameTs) state.lastFrameTs = ts;
      const dt = Math.min(0.05, (ts - state.lastFrameTs) / 1000);
      state.lastFrameTs = ts;
      const dist = Math.max(120, state.activePlan.totalDistCm);
      const durationSec = Geom.clamp(dist / 130, 2.2, 8.5);
      state.progress += dt / durationSec;
      if (state.progress >= 1) {
        state.progress = 1;
        state.playing = false;
        state.lastFrameTs = 0;
        syncPlayButton();
      } else {
        keepLoop = true;
      }
      syncScrubReadout();
    } else if (state.activePlan && !state.activePlan.found) {
      keepLoop = true;
    }

    renderer.render({
      theme: state.theme,
      mode: state.mode,
      floorplan: state.floorplan,
      obstaclePolys: state.obstaclePolys,
      edt: state.edt,
      edtVersion: state.edtVersion,
      auditStandard: Access.getStandard(state.standardId),
      audit: state.audit,
      currentShape: state.currentShape,
      activePlan: state.activePlan,
      progress: state.progress,
      showGrid: state.showGrid,
      showSwept: state.showSwept,
      showHeatmap: state.showHeatmap,
      showTurnCircles: state.showTurnCircles,
      view: state.view,
      draftPreview: state.draftPreview
    });

    if (keepLoop) scheduleDraw();
  }

  function syncPlayButton() {
    const btn = $('btn-play');
    if (!btn) return;
    btn.textContent = state.playing ? 'Pausar' : 'Reproduzir';
    btn.disabled = !(state.activePlan && state.activePlan.found);
  }

  function syncScrubReadout() {
    const slider = $('scrub-slider');
    const readout = $('scrub-readout');
    if (!slider || !readout) return;
    const plan = state.activePlan;
    if (!plan || !plan.found) {
      slider.value = '0';
      slider.disabled = true;
      readout.textContent = '0%';
      return;
    }
    slider.disabled = false;
    slider.value = String(Math.round(state.progress * 1000));
    const pose = Planner.interpolatePose(plan.path, state.progress, plan.shape.anglePeriod);
    const deg = Math.round(((pose.angle * 180) / Math.PI + 360) % 360);
    readout.textContent = Math.round(state.progress * 100) + '% · ' + deg + '°';
  }

  function getPoseFromMarker(marker) {
    return {
      x: marker.x,
      y: marker.y,
      angle: ((marker.angleDeg || 0) * Math.PI) / 180
    };
  }

  function runMovePlanner() {
    rebuildGeometry();
    const start = getPoseFromMarker(state.floorplan.start);
    const goal = getPoseFromMarker(state.floorplan.goal);
    const res = Planner.planSE2(state.floorplan, state.furniture, state.edt, start, goal, {
      polys: state.obstaclePolys,
      includeClosedDoors: state.includeClosedDoors,
      freeGoalAngle: state.freeGoalAngle
    });
    state.activePlan = res;
    state.progress = 0;
    state.playing = res.found;
    state.lastFrameTs = 0;
    syncPlayButton();
    syncScrubReadout();
    renderResultPanel();
    scheduleDraw();
  }

  function runWheelchairAuditRoute() {
    rebuildGeometry();
    const start = getPoseFromMarker(state.floorplan.start);
    const goal = getPoseFromMarker(state.floorplan.goal);
    const res = Access.runWheelchairRoute(state.floorplan, state.edt, state.standardId, start, goal, {
      includeClosedDoors: state.includeClosedDoors
    });
    state.wheelchairPlan = res;
    state.activePlan = res;
    state.progress = 0;
    state.playing = res.found;
    state.lastFrameTs = 0;
    syncPlayButton();
    syncScrubReadout();
    renderAuditPanel();
    renderResultPanel();
    scheduleDraw();
  }

  function renderResultPanel() {
    const box = $('result-box');
    if (!box) return;
    box.replaceChildren();

    const plan = state.activePlan;
    if (!plan) {
      box.appendChild(el('p', 'muted-note', 'Clique em "Calcular Manobra" para executar o planejador A* em SE(2).'));
      return;
    }

    if (plan.found) {
      const banner = el('div', 'verdict-banner ok');
      banner.appendChild(el('strong', '', 'PASSA NA HORIZONTAL'));
      banner.appendChild(el('span', 'verdict-sub', 'Folga mínima de ' + fmt(plan.tightest.dist, 1) + ' cm'));
      box.appendChild(banner);

      const grid = el('div', 'metric-grid');
      const items = [
        ['Distância', Math.round(plan.totalDistCm) + ' cm'],
        ['Rotação total', Math.round(plan.totalRotDeg) + '°'],
        ['Tempo A*', fmt(plan.totalElapsedMs || plan.elapsedMs, 1) + ' ms'],
        ['Nós / grade', plan.expanded + ' / ' + plan.stepCm + ' cm'],
        ['Ângulos SE(2)', plan.numAngles + (plan.shape.symmetric180 ? ' (sim.)' : ' (360°)')],
        ['Vértices úteis', String(plan.path.length)]
      ];
      items.forEach(function (pair) {
        const cell = el('div', 'metric-cell');
        cell.appendChild(el('span', 'metric-label', pair[0]));
        cell.appendChild(el('span', 'metric-value', pair[1]));
        grid.appendChild(cell);
      });
      box.appendChild(grid);
    } else {
      const banner = el('div', 'verdict-banner fail');
      const titleMap = {
        start_blocked: 'ORIGEM BLOQUEADA',
        goal_blocked: 'DESTINO BLOQUEADO',
        disconnected: 'CAMINHO INTERROMPIDO',
        search_limit: 'LIMITE DE BUSCA',
        blocked: 'NÃO PASSA NA HORIZONTAL'
      };
      banner.appendChild(el('strong', '', titleMap[plan.reason] || 'BLOQUEADO'));
      const subText =
        plan.reason === 'start_blocked'
          ? 'O móvel na Origem está sobrepondo uma parede ou pilar.'
          : plan.reason === 'goal_blocked'
          ? 'O móvel no Destino está sobrepondo uma parede ou pilar.'
          : 'Nenhum trajeto livre encontrado em SE(2) (' + plan.expanded + ' nós analisados).';
      banner.appendChild(el('span', 'verdict-sub', subText));
      box.appendChild(banner);

      if (plan.tilt3D) {
        const card3d = el('div', 'diag-card');
        card3d.appendChild(el('div', 'diag-title', 'Análise 3D de Inclinação / Pé-direito'));
        card3d.appendChild(el('p', 'diag-text', plan.tilt3D.summary));
        const meta = el(
          'div',
          'diag-meta',
          'Diagonal L×H: ' + fmt(plan.tilt3D.diagonalLH, 1) + ' cm · Porta: ' + Math.round(plan.tilt3D.doorWidth) + '×' + Math.round(plan.tilt3D.doorHeight) + ' cm · Pé-direito: ' + Math.round(plan.tilt3D.ceilingHeight) + ' cm'
        );
        card3d.appendChild(meta);
        box.appendChild(card3d);
      }

      if (plan.binarySearch) {
        const bs = el('div', 'diag-card');
        bs.appendChild(el('div', 'diag-title', 'Busca Binária de Folga (6 iterações)'));
        bs.appendChild(el('p', 'diag-text', plan.binarySearch.summary));
        box.appendChild(bs);
      }
    }
  }

  function renderAuditPanel() {
    const box = $('audit-box');
    if (!box || !state.audit) return;
    box.replaceChildren();
    const audit = state.audit;
    const std = audit.standard;

    const summary = el('div', 'verdict-banner ' + (audit.overallPass ? 'ok' : 'fail'));
    summary.appendChild(el('strong', '', audit.overallPass ? 'CONFORME ' + std.label : 'PENDÊNCIAS EM ' + std.label));
    summary.appendChild(
      el(
        'span',
        'verdict-sub',
        'Porta ≥ ' + fmt(std.doorMinCm, std.doorMinCm % 1 ? 1 : 0) + ' cm · Corredor ≥ ' + fmt(std.corridorMinCm, std.corridorMinCm % 1 ? 1 : 0) + ' cm · Giro Ø ' + fmt(std.turnCircleDiamCm, std.turnCircleDiamCm % 1 ? 1 : 0) + ' cm'
      )
    );
    box.appendChild(summary);

    const checks = [
      ['Portas livres (mín. ' + fmt(std.doorMinCm, std.doorMinCm % 1 ? 1 : 0) + ' cm)', audit.doorsPass],
      ['Corredores sem estrangulamento', audit.corridorsPass],
      ['Zona de giro 360° (' + audit.turningCircles.length + ' área(s))', audit.hasTurnZone]
    ];

    if (state.wheelchairPlan) {
      checks.push([
        'Rota cadeirante 80×120 cm (SE(2))',
        state.wheelchairPlan.found
      ]);
    }

    const list = el('div', 'check-list');
    checks.forEach(function (item) {
      const row = el('div', 'check-row');
      row.appendChild(el('span', 'check-label', item[0]));
      row.appendChild(el('span', 'pill ' + (item[1] ? 'ok' : 'fail'), item[1] ? 'OK' : 'FALHA'));
      list.appendChild(row);
    });
    box.appendChild(list);

    const stats = el('div', 'metric-grid');
    [
      ['Área giro 360°', fmt(audit.stats.turnZonePct, 0) + '%'],
      ['Estreito', fmt(audit.stats.tightPct, 0) + '%'],
      ['Crítico', fmt(audit.stats.criticalPct, 0) + '%'],
      ['Portas avaliadas', String(audit.doors.length)]
    ].forEach(function (s) {
      const cell = el('div', 'metric-cell');
      cell.appendChild(el('span', 'metric-label', s[0]));
      cell.appendChild(el('span', 'metric-value', s[1]));
      stats.appendChild(cell);
    });
    box.appendChild(stats);

    if (audit.doors.length > 0) {
      const sec = el('div', 'audit-sublist');
      sec.appendChild(el('div', 'section-mini-title', 'Vãos de porta'));
      audit.doors.forEach(function (dr) {
        const row = el('div', 'door-row');
        row.appendChild(el('span', '', dr.label + ': ' + fmt(dr.widthCm, 0) + ' cm'));
        const badgeText = dr.ok ? 'OK' : '-' + fmt(dr.deficitCm, 1) + ' cm';
        row.appendChild(el('span', 'pill ' + (dr.ok ? 'ok' : 'fail'), badgeText));
        sec.appendChild(row);
      });
      box.appendChild(sec);
    }

    if (audit.bottlenecks.length > 0) {
      const bn = el('div', 'audit-sublist');
      bn.appendChild(el('div', 'section-mini-title', 'Estrangulamentos detectados'));
      audit.bottlenecks.forEach(function (b) {
        const row = el('div', 'door-row');
        row.appendChild(el('span', '', '(' + Math.round(b.x) + ', ' + Math.round(b.y) + ') cm → ' + fmt(b.widthCm, 0) + ' cm'));
        row.appendChild(el('span', 'pill fail', b.critical ? 'CRÍTICO' : 'APERTADO'));
        bn.appendChild(row);
      });
      box.appendChild(bn);
    }
  }

  function syncFurnitureInputs() {
    $('furn-kind').value = state.furniture.kind;
    $('furn-w').value = String(Math.round(state.furniture.width));
    $('furn-d').value = String(Math.round(state.furniture.depth));
    $('furn-h').value = String(Math.round(state.furniture.height));
    const isL = state.furniture.kind === 'sofa-l';
    $('sofa-l-fields').hidden = !isL;
    if (isL) {
      $('furn-arm').value = String(Math.round(state.furniture.armThickness || 60));
      $('furn-side').value = state.furniture.chaiseSide || 'right';
    }
    $('start-angle').value = String(Math.round(state.floorplan.start.angleDeg || 0));
    $('goal-angle').value = String(Math.round(state.floorplan.goal.angleDeg || 0));
  }

  function syncRoomInputs() {
    $('room-w').value = String(Math.round(state.floorplan.widthCm));
    $('room-h').value = String(Math.round(state.floorplan.heightCm));
    $('room-ceil').value = String(Math.round(state.floorplan.ceilingHeightCm || 260));
    $('room-door-h').value = String(Math.round(state.floorplan.doorHeightCm || 210));
    $('start-angle').value = String(Math.round(state.floorplan.start.angleDeg || 0));
    $('goal-angle').value = String(Math.round(state.floorplan.goal.angleDeg || 0));
  }

  function setMode(mode) {
    state.mode = mode;
    $('tab-move').classList.toggle('active', mode === 'move');
    $('tab-audit').classList.toggle('active', mode === 'audit');
    $('panel-move').hidden = mode !== 'move';
    $('panel-audit').hidden = mode !== 'audit';

    if (mode === 'audit') {
      state.showHeatmap = true;
      state.showTurnCircles = true;
      $('chk-heatmap').checked = true;
      $('chk-turn').checked = true;
      rebuildGeometry();
    } else {
      state.showHeatmap = false;
      state.showTurnCircles = false;
      $('chk-heatmap').checked = false;
      $('chk-turn').checked = false;
    }
    scheduleDraw();
  }

  function setTool(tool) {
    state.tool = tool;
    state.draftStart = null;
    state.draftPreview = null;
    document.querySelectorAll('.tool-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
    const labels = {
      select: 'Selecionar / Mover (arraste O/D ou fundo)',
      wall: 'Desenhar parede (clique e arraste)',
      door: 'Inserir porta/vão (clique e arraste na parede)',
      pillar: 'Inserir pilar/obstáculo (clique e arraste)',
      origin: 'Clique na planta para mover Origem (O)',
      goal: 'Clique na planta para mover Destino (D)',
      erase: 'Clique em parede, porta ou pilar para remover'
    };
    $('tool-hint').textContent = labels[tool] || '';
    scheduleDraw();
  }

  function loadPreset(presetId) {
    const preset = Presets.getPresetById(presetId);
    state.presetId = preset.id;
    state.floorplan = preset.floorplan;
    state.furniture = preset.defaultFurniture;
    state.undoStack = [];
    state.view = { zoom: 1, panX: 0, panY: 0 };
    state.activePlan = null;
    state.wheelchairPlan = null;
    syncFurnitureInputs();
    syncRoomInputs();
    rebuildGeometry();
    if (state.mode === 'move') {
      runMovePlanner();
    } else {
      renderResultPanel();
      scheduleDraw();
    }
  }

  function eraseAt(wx, wy) {
    const fp = state.floorplan;
    for (let i = fp.doors.length - 1; i >= 0; i--) {
      const d = fp.doors[i];
      if (Geom.pointToSegmentDistSq(wx, wy, d.x1, d.y1, d.x2, d.y2).d2 < 22 * 22) {
        pushUndo();
        fp.doors.splice(i, 1);
        return true;
      }
    }
    for (let i = fp.pillars.length - 1; i >= 0; i--) {
      const p = fp.pillars[i];
      if (wx >= p.x - 8 && wx <= p.x + p.w + 8 && wy >= p.y - 8 && wy <= p.y + p.h + 8) {
        pushUndo();
        fp.pillars.splice(i, 1);
        return true;
      }
    }
    for (let i = fp.walls.length - 1; i >= 0; i--) {
      const w = fp.walls[i];
      if (Geom.pointToSegmentDistSq(wx, wy, w.x1, w.y1, w.x2, w.y2).d2 < 16 * 16) {
        pushUndo();
        fp.walls.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  function downloadBlob(content, mime, filename) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function bindCanvasEvents(canvas) {
    function getWorld(ev) {
      const rect = canvas.getBoundingClientRect();
      return renderer.screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, rect.width, rect.height, state.floorplan, state.view);
    }

    canvas.addEventListener('pointerdown', function (ev) {
      canvas.setPointerCapture(ev.pointerId);
      const w = getWorld(ev);
      const sx = Geom.clamp(snap5(w.x), 0, state.floorplan.widthCm);
      const sy = Geom.clamp(snap5(w.y), 0, state.floorplan.heightCm);

      if (state.tool === 'select') {
        const dStart = Math.hypot(w.x - state.floorplan.start.x, w.y - state.floorplan.start.y);
        const dGoal = Math.hypot(w.x - state.floorplan.goal.x, w.y - state.floorplan.goal.y);
        if (dStart < 22) {
          pushUndo();
          state.draggingMarker = 'start';
          return;
        }
        if (dGoal < 22) {
          pushUndo();
          state.draggingMarker = 'goal';
          return;
        }
        state.draggingPan = true;
        state.panStart = { x: ev.clientX - state.view.panX, y: ev.clientY - state.view.panY };
        return;
      }

      if (state.tool === 'origin') {
        pushUndo();
        state.floorplan.start.x = sx;
        state.floorplan.start.y = sy;
        state.activePlan = null;
        renderResultPanel();
        scheduleDraw();
        return;
      }

      if (state.tool === 'goal') {
        pushUndo();
        state.floorplan.goal.x = sx;
        state.floorplan.goal.y = sy;
        state.activePlan = null;
        renderResultPanel();
        scheduleDraw();
        return;
      }

      if (state.tool === 'erase') {
        if (eraseAt(w.x, w.y)) {
          rebuildGeometry();
          state.activePlan = null;
          renderResultPanel();
          scheduleDraw();
        }
        return;
      }

      if (state.tool === 'wall' || state.tool === 'door' || state.tool === 'pillar') {
        state.draftStart = { x: sx, y: sy };
        state.draftPreview = { kind: state.tool, x1: sx, y1: sy, x2: sx, y2: sy };
        scheduleDraw();
      }
    });

    canvas.addEventListener('pointermove', function (ev) {
      const w = getWorld(ev);
      const sx = Geom.clamp(snap5(w.x), 0, state.floorplan.widthCm);
      const sy = Geom.clamp(snap5(w.y), 0, state.floorplan.heightCm);
      const edtVal = state.edt ? state.edt.sample(sx, sy) : 0;
      $('cursor-coords').textContent = sx + ', ' + sy + ' cm · folga ' + fmt(edtVal * 2, 0) + ' cm';

      if (state.draggingMarker) {
        state.floorplan[state.draggingMarker].x = sx;
        state.floorplan[state.draggingMarker].y = sy;
        state.activePlan = null;
        scheduleDraw();
        return;
      }

      if (state.draggingPan && state.panStart) {
        state.view.panX = ev.clientX - state.panStart.x;
        state.view.panY = ev.clientY - state.panStart.y;
        scheduleDraw();
        return;
      }

      if (state.draftStart) {
        let tx = sx;
        let ty = sy;
        if (state.tool === 'wall' || state.tool === 'door') {
          if (Math.abs(tx - state.draftStart.x) > Math.abs(ty - state.draftStart.y)) {
            ty = state.draftStart.y;
          } else {
            tx = state.draftStart.x;
          }
        }
        state.draftPreview = { kind: state.tool, x1: state.draftStart.x, y1: state.draftStart.y, x2: tx, y2: ty };
        scheduleDraw();
      }
    });

    function finishPointer() {
      if (state.draggingMarker) {
        state.draggingMarker = null;
        renderResultPanel();
        return;
      }
      if (state.draggingPan) {
        state.draggingPan = false;
        state.panStart = null;
        return;
      }
      if (state.draftPreview) {
        const dp = state.draftPreview;
        const len = Math.hypot(dp.x2 - dp.x1, dp.y2 - dp.y1);
        if (dp.kind === 'wall' && len >= 15) {
          pushUndo();
          state.floorplan.walls.push({
            id: 'w-' + state.nextId++,
            x1: dp.x1,
            y1: dp.y1,
            x2: dp.x2,
            y2: dp.y2,
            thickness: 10
          });
          rebuildGeometry();
          state.activePlan = null;
          renderResultPanel();
        } else if (dp.kind === 'door' && len >= 40) {
          pushUndo();
          state.floorplan.doors.push({
            id: 'd-' + state.nextId++,
            label: 'Porta ' + (state.floorplan.doors.length + 1),
            x1: dp.x1,
            y1: dp.y1,
            x2: dp.x2,
            y2: dp.y2,
            swingDir: 1,
            openAngle: 90
          });
          rebuildGeometry();
          state.activePlan = null;
          renderResultPanel();
        } else if (dp.kind === 'pillar') {
          const x = Math.min(dp.x1, dp.x2);
          const y = Math.min(dp.y1, dp.y2);
          const pw = Math.abs(dp.x2 - dp.x1);
          const ph = Math.abs(dp.y2 - dp.y1);
          if (pw >= 15 && ph >= 15) {
            pushUndo();
            state.floorplan.pillars.push({
              id: 'p-' + state.nextId++,
              x,
              y,
              w: pw,
              h: ph,
              label: 'Obstáculo'
            });
            rebuildGeometry();
            state.activePlan = null;
            renderResultPanel();
          }
        }
        state.draftStart = null;
        state.draftPreview = null;
        scheduleDraw();
      }
    }

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', finishPointer);

    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.1 : 0.91;
      state.view.zoom = Geom.clamp(state.view.zoom * factor, 0.5, 3.2);
      scheduleDraw();
    }, { passive: false });
  }

  function showToast(msg, isError) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' err' : '');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () {
      t.className = 'toast';
    }, 3200);
  }

  function initUI() {
    const presetSel = $('preset-select');
    Presets.PRESETS.forEach(function (pr) {
      const opt = el('option', '', pr.name);
      opt.value = pr.id;
      presetSel.appendChild(opt);
    });
    presetSel.value = state.presetId;
    presetSel.addEventListener('change', function () {
      loadPreset(presetSel.value);
    });

    const furnSel = $('furn-kind');
    Presets.FURNITURE_CATALOG.forEach(function (f) {
      const opt = el('option', '', f.label);
      opt.value = f.kind;
      furnSel.appendChild(opt);
    });
    furnSel.addEventListener('change', function () {
      const picked = Presets.FURNITURE_CATALOG.find(function (f) {
        return f.kind === furnSel.value;
      });
      if (picked) {
        state.furniture = JSON.parse(JSON.stringify(picked));
        state.currentShape = Geom.buildFurnitureShape(state.furniture);
        syncFurnitureInputs();
        state.activePlan = null;
        renderResultPanel();
        scheduleDraw();
      }
    });

    ['furn-w', 'furn-d', 'furn-h', 'furn-arm', 'furn-side'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        state.furniture.width = Geom.clamp(Number($('furn-w').value) || 100, 20, 400);
        state.furniture.depth = Geom.clamp(Number($('furn-d').value) || 70, 20, 350);
        state.furniture.height = Geom.clamp(Number($('furn-h').value) || 85, 20, 260);
        if (state.furniture.kind === 'sofa-l') {
          state.furniture.armThickness = Geom.clamp(Number($('furn-arm').value) || 60, 30, 150);
          state.furniture.chaiseSide = $('furn-side').value === 'left' ? 'left' : 'right';
        }
        state.currentShape = Geom.buildFurnitureShape(state.furniture);
        state.activePlan = null;
        syncFurnitureInputs();
        renderResultPanel();
        scheduleDraw();
      });
    });

    $('start-angle').addEventListener('change', function () {
      state.floorplan.start.angleDeg = Number($('start-angle').value) || 0;
      state.activePlan = null;
      scheduleDraw();
    });

    $('goal-angle').addEventListener('change', function () {
      state.floorplan.goal.angleDeg = Number($('goal-angle').value) || 0;
      state.activePlan = null;
      scheduleDraw();
    });

    $('chk-free-goal').addEventListener('change', function () {
      state.freeGoalAngle = $('chk-free-goal').checked;
    });

    $('chk-closed-doors').addEventListener('change', function () {
      state.includeClosedDoors = $('chk-closed-doors').checked;
      rebuildGeometry();
      state.activePlan = null;
      renderResultPanel();
      scheduleDraw();
    });

    $('btn-apply-room').addEventListener('click', function () {
      pushUndo();
      const w = Geom.clamp(snap5(Number($('room-w').value) || 600), 200, 1200);
      const h = Geom.clamp(snap5(Number($('room-h').value) || 440), 200, 900);
      state.floorplan.widthCm = w;
      state.floorplan.heightCm = h;
      state.floorplan.ceilingHeightCm = Geom.clamp(Number($('room-ceil').value) || 260, 180, 450);
      state.floorplan.doorHeightCm = Geom.clamp(Number($('room-door-h').value) || 210, 160, 300);
      state.floorplan.start.x = Geom.clamp(state.floorplan.start.x, 20, w - 20);
      state.floorplan.start.y = Geom.clamp(state.floorplan.start.y, 20, h - 20);
      state.floorplan.goal.x = Geom.clamp(state.floorplan.goal.x, 20, w - 20);
      state.floorplan.goal.y = Geom.clamp(state.floorplan.goal.y, 20, h - 20);
      rebuildGeometry();
      syncRoomInputs();
      state.activePlan = null;
      renderResultPanel();
      scheduleDraw();
      showToast('Dimensões da planta atualizadas.');
    });

    $('tab-move').addEventListener('click', function () {
      setMode('move');
    });
    $('tab-audit').addEventListener('click', function () {
      setMode('audit');
    });

    $('std-select').addEventListener('change', function () {
      state.standardId = $('std-select').value;
      rebuildGeometry();
      scheduleDraw();
    });

    $('btn-wheelchair-route').addEventListener('click', runWheelchairAuditRoute);
    $('btn-plan').addEventListener('click', runMovePlanner);

    $('btn-play').addEventListener('click', function () {
      if (!state.activePlan || !state.activePlan.found) return;
      if (state.progress >= 1) state.progress = 0;
      state.playing = !state.playing;
      state.lastFrameTs = 0;
      syncPlayButton();
      scheduleDraw();
    });

    $('btn-reset-anim').addEventListener('click', function () {
      state.progress = 0;
      state.playing = false;
      state.lastFrameTs = 0;
      syncPlayButton();
      syncScrubReadout();
      scheduleDraw();
    });

    $('scrub-slider').addEventListener('input', function () {
      state.playing = false;
      state.progress = Number($('scrub-slider').value) / 1000;
      syncPlayButton();
      syncScrubReadout();
      scheduleDraw();
    });

    $('chk-grid').addEventListener('change', function () {
      state.showGrid = $('chk-grid').checked;
      scheduleDraw();
    });
    $('chk-swept').addEventListener('change', function () {
      state.showSwept = $('chk-swept').checked;
      scheduleDraw();
    });
    $('chk-heatmap').addEventListener('change', function () {
      state.showHeatmap = $('chk-heatmap').checked;
      scheduleDraw();
    });
    $('chk-turn').addEventListener('change', function () {
      state.showTurnCircles = $('chk-turn').checked;
      scheduleDraw();
    });

    document.querySelectorAll('.tool-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTool(btn.dataset.tool);
      });
    });

    $('btn-undo').addEventListener('click', popUndo);

    $('btn-clear-inner').addEventListener('click', function () {
      pushUndo();
      state.floorplan.walls = Presets.createOuterWalls(state.floorplan.widthCm, state.floorplan.heightCm, 10);
      state.floorplan.doors = [];
      state.floorplan.pillars = [];
      state.floorplan.labels = [];
      rebuildGeometry();
      state.activePlan = null;
      state.wheelchairPlan = null;
      renderResultPanel();
      scheduleDraw();
      showToast('Paredes internas removidas.');
    });

    $('btn-zoom-in').addEventListener('click', function () {
      state.view.zoom = Geom.clamp(state.view.zoom * 1.18, 0.5, 3.2);
      scheduleDraw();
    });
    $('btn-zoom-out').addEventListener('click', function () {
      state.view.zoom = Geom.clamp(state.view.zoom * 0.85, 0.5, 3.2);
      scheduleDraw();
    });
    $('btn-zoom-reset').addEventListener('click', function () {
      state.view = { zoom: 1, panX: 0, panY: 0 };
      scheduleDraw();
    });

    $('btn-theme').addEventListener('click', function () {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', state.theme);
      $('btn-theme').textContent = state.theme === 'dark' ? 'Papel' : 'Cianótipo';
      scheduleDraw();
    });

    $('btn-export-json').addEventListener('click', function () {
      const payload = {
        floorplan: state.floorplan,
        furniture: state.furniture,
        audit: state.audit ? Access.buildReportJSON(state.floorplan, state.audit, state.wheelchairPlan) : null
      };
      downloadBlob(JSON.stringify(payload, null, 2), 'application/json', 'passa-na-porta-planta.json');
      showToast('JSON exportado.');
    });

    $('btn-export-report').addEventListener('click', function () {
      const report = Access.buildReportJSON(state.floorplan, state.audit, state.wheelchairPlan);
      downloadBlob(JSON.stringify(report, null, 2), 'application/json', 'relatorio-nbr9050-ada.json');
      showToast('Relatório JSON de acessibilidade exportado.');
    });

    $('btn-export-svg').addEventListener('click', function () {
      const svgStr = Renderer.buildReportSVG({
        mode: state.mode,
        floorplan: state.floorplan,
        obstaclePolys: state.obstaclePolys,
        audit: state.audit,
        activePlan: state.activePlan
      });
      downloadBlob(svgStr, 'image/svg+xml;charset=utf-8', 'passa-na-porta-relatorio.svg');
      showToast('Relatório vetorial SVG exportado.');
    });

    const fileInput = $('file-import-json');
    $('btn-import-json').addEventListener('click', function () {
      fileInput.value = '';
      fileInput.click();
    });
    fileInput.addEventListener('change', function () {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (file.size > Presets.MAX_JSON_BYTES) {
        showToast('Arquivo acima do limite de 512 KB.', true);
        return;
      }
      const reader = new FileReader();
      reader.onload = function () {
        const res = Presets.validateFloorplanJSON(String(reader.result || ''));
        if (!res.ok) {
          showToast(res.error, true);
          return;
        }
        pushUndo();
        state.floorplan = res.floorplan;
        if (res.furniture) state.furniture = res.furniture;
        state.view = { zoom: 1, panX: 0, panY: 0 };
        state.activePlan = null;
        state.wheelchairPlan = null;
        syncRoomInputs();
        syncFurnitureInputs();
        rebuildGeometry();
        renderResultPanel();
        scheduleDraw();
        showToast('Planta JSON importada com sucesso.');
      };
      reader.readAsText(file);
    });

    window.addEventListener('resize', scheduleDraw);

    window.addEventListener('keydown', function (ev) {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'SELECT' || ev.target.tagName === 'TEXTAREA')) {
        return;
      }
      if (ev.code === 'Space') {
        ev.preventDefault();
        $('btn-play').click();
      } else if (ev.key === 'Escape') {
        setTool('select');
      } else if (ev.key === '1') setTool('select');
      else if (ev.key === '2') setTool('wall');
      else if (ev.key === '3') setTool('door');
      else if (ev.key === '4') setTool('pillar');
      else if (ev.key === '5') setTool('origin');
      else if (ev.key === '6') setTool('goal');
      else if (ev.key === '7') setTool('erase');
    });
  }

  function boot() {
    const canvas = $('blueprint-canvas');
    renderer = Renderer.createRenderer(canvas);
    initUI();
    bindCanvasEvents(canvas);
    syncFurnitureInputs();
    syncRoomInputs();
    setTool('select');
    rebuildGeometry();
    runMovePlanner();
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
