(function (global) {
  'use strict';

  const MAX_JSON_BYTES = 512 * 1024;
  const MAX_ITEMS_PER_LIST = 250;

  const FURNITURE_CATALOG = [
    {
      kind: 'sofa-l',
      label: 'Sofá em L (côncavo)',
      width: 118,
      depth: 75,
      height: 82,
      armThickness: 38,
      chaiseSide: 'right'
    },
    {
      kind: 'sofa-3',
      label: 'Sofá 3 Lugares',
      width: 130,
      depth: 65,
      height: 82
    },
    {
      kind: 'geladeira',
      label: 'Geladeira Duplex',
      width: 80,
      depth: 74,
      height: 182
    },
    {
      kind: 'cama-queen',
      label: 'Cama Box Queen',
      width: 198,
      depth: 158,
      height: 58
    },
    {
      kind: 'cama-casal',
      label: 'Cama Box Casal',
      width: 188,
      depth: 138,
      height: 56
    },
    {
      kind: 'piano',
      label: 'Piano Vertical',
      width: 135,
      depth: 60,
      height: 120
    },
    {
      kind: 'guarda-roupa',
      label: 'Guarda-roupa (módulo)',
      width: 120,
      depth: 58,
      height: 210
    },
    {
      kind: 'cadeira-rodas',
      label: 'Cadeira de Rodas (NBR 9050)',
      width: 120,
      depth: 80,
      height: 95
    },
    {
      kind: 'personalizado',
      label: 'Personalizado',
      width: 140,
      depth: 70,
      height: 90
    }
  ];

  function createOuterWalls(widthCm, heightCm, thickness) {
    const t = thickness || 10;
    const h = t * 0.5;
    return [
      { id: 'w-top', x1: h, y1: h, x2: widthCm - h, y2: h, thickness: t },
      { id: 'w-bottom', x1: h, y1: heightCm - h, x2: widthCm - h, y2: heightCm - h, thickness: t },
      { id: 'w-left', x1: h, y1: h, x2: h, y2: heightCm - h, thickness: t },
      { id: 'w-right', x1: widthCm - h, y1: h, x2: widthCm - h, y2: heightCm - h, thickness: t }
    ];
  }

  const PRESETS = [
    {
      id: 'corredor-l',
      name: 'Corredor em L 90 cm',
      description: 'Corredor estreito com dobra em 90° e abertura para a sala de estar.',
      floorplan: {
        name: 'Corredor em L 90 cm',
        widthCm: 620,
        heightCm: 440,
        ceilingHeightCm: 260,
        doorHeightCm: 210,
        walls: createOuterWalls(620, 440, 10).concat([
          { id: 'w-l1', x1: 290, y1: 5, x2: 290, y2: 335, thickness: 10 },
          { id: 'w-l2', x1: 5, y1: 335, x2: 295, y2: 335, thickness: 10 },
          { id: 'w-l3', x1: 390, y1: 125, x2: 390, y2: 435, thickness: 10 }
        ]),
        doors: [
          { id: 'd-ent', label: 'Entrada', x1: 5, y1: 340, x2: 5, y2: 430, swingDir: 1, openAngle: 90 },
          { id: 'd-sala', label: 'Porta Sala', x1: 390, y1: 130, x2: 390, y2: 240, swingDir: 1, openAngle: 90 }
        ],
        pillars: [
          { id: 'p-1', x: 110, y: 120, w: 60, h: 60, label: 'Quarto' }
        ],
        labels: [
          { x: 140, y: 70, text: 'QUARTO (BLOQUEADO)' },
          { x: 145, y: 388, text: 'CORREDOR 90 CM' },
          { x: 505, y: 270, text: 'SALA DE ESTAR' }
        ],
        start: { x: 115, y: 385, angleDeg: 0 },
        goal: { x: 505, y: 230, angleDeg: 90 }
      },
      defaultFurniture: {
        kind: 'sofa-l',
        label: 'Sofá em L (côncavo)',
        width: 118,
        depth: 75,
        height: 82,
        armThickness: 38,
        chaiseSide: 'right'
      }
    },
    {
      id: 'hall-elevador',
      name: 'Hall de Elevador Apertado',
      description: 'Saída de elevador com vão de 85 cm e pilar estrutural logo após a porta.',
      floorplan: {
        name: 'Hall de Elevador Apertado',
        widthCm: 540,
        heightCm: 380,
        ceilingHeightCm: 250,
        doorHeightCm: 205,
        walls: createOuterWalls(540, 380, 10).concat([
          { id: 'w-h1', x1: 215, y1: 5, x2: 215, y2: 375, thickness: 10 },
          { id: 'w-h2', x1: 5, y1: 115, x2: 140, y2: 115, thickness: 10 },
          { id: 'w-h3', x1: 5, y1: 265, x2: 140, y2: 265, thickness: 10 }
        ]),
        doors: [
          { id: 'd-elev', label: 'Elevador', x1: 5, y1: 145, x2: 5, y2: 235, swingDir: 1, openAngle: 90 },
          { id: 'd-apto', label: 'Entrada Apto', x1: 215, y1: 145, x2: 215, y2: 230, swingDir: 1, openAngle: 90 }
        ],
        pillars: [
          { id: 'p-est', x: 315, y: 150, w: 40, h: 40, label: 'Pilar' },
          { id: 'p-balc', x: 380, y: 310, w: 120, h: 45, label: 'Bancada' }
        ],
        labels: [
          { x: 115, y: 65, text: 'ESCADA' },
          { x: 110, y: 195, text: 'HALL' },
          { x: 410, y: 120, text: 'COZINHA' }
        ],
        start: { x: 115, y: 190, angleDeg: 0 },
        goal: { x: 430, y: 210, angleDeg: 90 }
      },
      defaultFurniture: {
        kind: 'geladeira',
        label: 'Geladeira Duplex',
        width: 80,
        depth: 74,
        height: 182
      }
    },
    {
      id: 'nbr9050-banheiro',
      name: 'Quarto / Banheiro NBR 9050',
      description: 'Planta comparativa com área de giro Ø 150 cm e closet estreito não conforme.',
      floorplan: {
        name: 'Quarto / Banheiro NBR 9050',
        widthCm: 600,
        heightCm: 440,
        ceilingHeightCm: 260,
        doorHeightCm: 210,
        walls: createOuterWalls(600, 440, 10).concat([
          { id: 'w-n1', x1: 345, y1: 5, x2: 345, y2: 435, thickness: 10 },
          { id: 'w-n2', x1: 345, y1: 255, x2: 595, y2: 255, thickness: 10 },
          { id: 'w-n3', x1: 435, y1: 255, x2: 435, y2: 435, thickness: 10 }
        ]),
        doors: [
          { id: 'd-ban', label: 'Banheiro', x1: 345, y1: 85, x2: 345, y2: 175, swingDir: -1, openAngle: 90 },
          { id: 'd-clo', label: 'Closet', x1: 345, y1: 305, x2: 345, y2: 380, swingDir: -1, openAngle: 90 }
        ],
        pillars: [
          { id: 'p-cama', x: 35, y: 310, w: 140, h: 95, label: 'Cama' },
          { id: 'p-arm', x: 495, y: 270, w: 80, h: 145, label: 'Armário' }
        ],
        labels: [
          { x: 175, y: 150, text: 'QUARTO' },
          { x: 470, y: 135, text: 'BANHEIRO NBR' },
          { x: 390, y: 345, text: 'CLOSET' }
        ],
        start: { x: 175, y: 130, angleDeg: 0 },
        goal: { x: 470, y: 130, angleDeg: 0 }
      },
      defaultFurniture: {
        kind: 'cadeira-rodas',
        label: 'Cadeira de Rodas (NBR 9050)',
        width: 120,
        depth: 80,
        height: 95
      }
    },
    {
      id: 'estudio-compacto',
      name: 'Estúdio Compacto (28 m²)',
      description: 'Fluxo entre entrada, bancada central e área de dormir com giro diagonal.',
      floorplan: {
        name: 'Estúdio Compacto (28 m²)',
        widthCm: 640,
        heightCm: 420,
        ceilingHeightCm: 270,
        doorHeightCm: 210,
        walls: createOuterWalls(640, 420, 10).concat([
          { id: 'w-e1', x1: 165, y1: 5, x2: 165, y2: 145, thickness: 10 },
          { id: 'w-e2', x1: 5, y1: 145, x2: 165, y2: 145, thickness: 10 }
        ]),
        doors: [
          { id: 'd-est', label: 'Entrada', x1: 5, y1: 240, x2: 5, y2: 335, swingDir: 1, openAngle: 90 },
          { id: 'd-wc', label: 'Banho', x1: 165, y1: 45, x2: 165, y2: 125, swingDir: -1, openAngle: 90 }
        ],
        pillars: [
          { id: 'p-ilha', x: 305, y: 285, w: 110, h: 45, label: 'Bancada' },
          { id: 'p-col', x: 425, y: 10, w: 30, h: 30, label: 'Pilar' }
        ],
        labels: [
          { x: 85, y: 80, text: 'WC' },
          { x: 120, y: 290, text: 'HALL' },
          { x: 525, y: 210, text: 'DORMITÓRIO' }
        ],
        start: { x: 120, y: 290, angleDeg: 90 },
        goal: { x: 515, y: 205, angleDeg: 0 }
      },
      defaultFurniture: {
        kind: 'cama-queen',
        label: 'Cama Box Queen',
        width: 198,
        depth: 158,
        height: 58
      }
    },
    {
      id: 'corredor-u',
      name: 'Corredor em U (Labirinto)',
      description: 'Duas curvas de 90° em série testando a heurística Dijkstra 2D no SE(2).',
      floorplan: {
        name: 'Corredor em U (Labirinto)',
        widthCm: 640,
        heightCm: 460,
        ceilingHeightCm: 260,
        doorHeightCm: 210,
        walls: createOuterWalls(640, 460, 10).concat([
          { id: 'w-u1', x1: 195, y1: 5, x2: 195, y2: 335, thickness: 10 },
          { id: 'w-u2', x1: 445, y1: 5, x2: 445, y2: 335, thickness: 10 },
          { id: 'w-u3', x1: 195, y1: 165, x2: 445, y2: 165, thickness: 10 },
          { id: 'w-u4', x1: 195, y1: 335, x2: 445, y2: 335, thickness: 10 }
        ]),
        doors: [
          { id: 'd-u1', label: 'Acesso A', x1: 65, y1: 5, x2: 155, y2: 5, swingDir: 1, openAngle: 90 },
          { id: 'd-u2', label: 'Acesso B', x1: 485, y1: 5, x2: 575, y2: 5, swingDir: 1, openAngle: 90 }
        ],
        pillars: [
          { id: 'p-core', x: 255, y: 210, w: 130, h: 80, label: 'Poço' }
        ],
        labels: [
          { x: 105, y: 210, text: 'RAMO ESQ.' },
          { x: 320, y: 395, text: 'BASE DO U' },
          { x: 540, y: 210, text: 'RAMO DIR.' }
        ],
        start: { x: 105, y: 120, angleDeg: 90 },
        goal: { x: 540, y: 120, angleDeg: 90 }
      },
      defaultFurniture: {
        kind: 'piano',
        label: 'Piano Vertical',
        width: 135,
        depth: 60,
        height: 120
      }
    }
  ];

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getPresetById(id) {
    for (let i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return cloneData(PRESETS[i]);
    }
    return cloneData(PRESETS[0]);
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function clampNum(v, lo, hi, fallback) {
    if (!isFiniteNum(v)) return fallback;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function safeStr(v, maxLen, fallback) {
    if (typeof v !== 'string') return fallback;
    return v.slice(0, maxLen).replace(/[\u0000-\u001f\u007f]/g, '');
  }

  function validateFloorplanJSON(rawText) {
    if (typeof rawText !== 'string') {
      return { ok: false, error: 'Conteúdo JSON inválido.' };
    }
    const byteLen = new TextEncoder().encode(rawText).length;
    if (byteLen > MAX_JSON_BYTES) {
      return { ok: false, error: 'Arquivo excede o limite de segurança de 512 KB.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_err) {
      return { ok: false, error: 'Erro de sintaxe JSON.' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Estrutura JSON deve ser um objeto.' };
    }

    const src = parsed.floorplan && typeof parsed.floorplan === 'object' ? parsed.floorplan : parsed;
    const widthCm = clampNum(Number(src.widthCm), 200, 1400, 0);
    const heightCm = clampNum(Number(src.heightCm), 200, 1000, 0);
    if (widthCm < 200 || heightCm < 200) {
      return { ok: false, error: 'Dimensões widthCm/heightCm inválidas (use entre 200 e 1400 cm).' };
    }

    const wallsIn = Array.isArray(src.walls) ? src.walls.slice(0, MAX_ITEMS_PER_LIST) : [];
    const doorsIn = Array.isArray(src.doors) ? src.doors.slice(0, MAX_ITEMS_PER_LIST) : [];
    const pillarsIn = Array.isArray(src.pillars) ? src.pillars.slice(0, MAX_ITEMS_PER_LIST) : [];
    const labelsIn = Array.isArray(src.labels) ? src.labels.slice(0, 60) : [];

    const walls = [];
    for (let i = 0; i < wallsIn.length; i++) {
      const w = wallsIn[i];
      if (!w || typeof w !== 'object') continue;
      walls.push({
        id: safeStr(w.id, 32, 'w-' + i),
        x1: clampNum(Number(w.x1), 0, widthCm, 0),
        y1: clampNum(Number(w.y1), 0, heightCm, 0),
        x2: clampNum(Number(w.x2), 0, widthCm, 0),
        y2: clampNum(Number(w.y2), 0, heightCm, 0),
        thickness: clampNum(Number(w.thickness), 4, 45, 10)
      });
    }

    const doors = [];
    for (let i = 0; i < doorsIn.length; i++) {
      const d = doorsIn[i];
      if (!d || typeof d !== 'object') continue;
      doors.push({
        id: safeStr(d.id, 32, 'd-' + i),
        label: safeStr(d.label, 32, 'Porta ' + (i + 1)),
        x1: clampNum(Number(d.x1), 0, widthCm, 0),
        y1: clampNum(Number(d.y1), 0, heightCm, 0),
        x2: clampNum(Number(d.x2), 0, widthCm, 0),
        y2: clampNum(Number(d.y2), 0, heightCm, 0),
        swingDir: Number(d.swingDir) === -1 ? -1 : 1,
        openAngle: clampNum(Number(d.openAngle), 0, 180, 90)
      });
    }

    const pillars = [];
    for (let i = 0; i < pillarsIn.length; i++) {
      const p = pillarsIn[i];
      if (!p || typeof p !== 'object') continue;
      pillars.push({
        id: safeStr(p.id, 32, 'p-' + i),
        x: clampNum(Number(p.x), 0, widthCm - 10, 0),
        y: clampNum(Number(p.y), 0, heightCm - 10, 0),
        w: clampNum(Number(p.w), 10, widthCm, 30),
        h: clampNum(Number(p.h), 10, heightCm, 30),
        label: safeStr(p.label, 24, 'Pilar')
      });
    }

    const labels = [];
    for (let i = 0; i < labelsIn.length; i++) {
      const l = labelsIn[i];
      if (!l || typeof l !== 'object') continue;
      labels.push({
        x: clampNum(Number(l.x), 0, widthCm, 0),
        y: clampNum(Number(l.y), 0, heightCm, 0),
        text: safeStr(l.text, 40, '')
      });
    }

    const startObj = src.start && typeof src.start === 'object' ? src.start : {};
    const goalObj = src.goal && typeof src.goal === 'object' ? src.goal : {};

    const floorplan = {
      name: safeStr(src.name, 60, 'Planta importada'),
      widthCm,
      heightCm,
      ceilingHeightCm: clampNum(Number(src.ceilingHeightCm), 180, 500, 260),
      doorHeightCm: clampNum(Number(src.doorHeightCm), 160, 320, 210),
      walls,
      doors,
      pillars,
      labels,
      start: {
        x: clampNum(Number(startObj.x), 10, widthCm - 10, 80),
        y: clampNum(Number(startObj.y), 10, heightCm - 10, heightCm * 0.5),
        angleDeg: clampNum(Number(startObj.angleDeg), -360, 360, 0)
      },
      goal: {
        x: clampNum(Number(goalObj.x), 10, widthCm - 10, widthCm - 80),
        y: clampNum(Number(goalObj.y), 10, heightCm - 10, heightCm * 0.5),
        angleDeg: clampNum(Number(goalObj.angleDeg), -360, 360, 0)
      }
    };

    let furniture = null;
    if (parsed.furniture && typeof parsed.furniture === 'object') {
      const f = parsed.furniture;
      furniture = {
        kind: safeStr(f.kind, 24, 'personalizado'),
        label: safeStr(f.label, 40, 'Móvel'),
        width: clampNum(Number(f.width), 20, 400, 140),
        depth: clampNum(Number(f.depth), 20, 350, 70),
        height: clampNum(Number(f.height), 20, 260, 90),
        armThickness: f.armThickness !== undefined ? clampNum(Number(f.armThickness), 30, 150, 60) : undefined,
        chaiseSide: f.chaiseSide === 'left' ? 'left' : 'right'
      };
    }

    return { ok: true, floorplan, furniture };
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.Presets = {
    MAX_JSON_BYTES,
    FURNITURE_CATALOG,
    PRESETS,
    getPresetById,
    createOuterWalls,
    validateFloorplanJSON
  };
})(window);
