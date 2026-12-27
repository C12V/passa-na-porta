(function (global) {
  'use strict';

  const INF = 1e20;

  function edt1d(f, n, v, z, out) {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;

    for (let q = 1; q < n; q++) {
      const fq = f[q] + q * q;
      let vk = v[k];
      let s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk));
      while (s <= z[k]) {
        k--;
        vk = v[k];
        s = (fq - (f[vk] + vk * vk)) / (2 * (q - vk));
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }

    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) {
        k++;
      }
      const dx = q - v[k];
      out[q] = dx * dx + f[v[k]];
    }
  }

  function computeEDT(occupancy, cols, rows, cellSize) {
    const t0 = performance.now();
    const total = cols * rows;
    const grid = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      grid[i] = occupancy[i] ? 0 : INF;
    }

    const maxDim = Math.max(cols, rows);
    const f = new Float32Array(maxDim);
    const out = new Float32Array(maxDim);
    const v = new Int32Array(maxDim);
    const z = new Float32Array(maxDim + 1);

    for (let x = 0; x < cols; x++) {
      for (let y = 0; y < rows; y++) {
        f[y] = grid[y * cols + x];
      }
      edt1d(f, rows, v, z, out);
      for (let y = 0; y < rows; y++) {
        grid[y * cols + x] = out[y];
      }
    }

    for (let y = 0; y < rows; y++) {
      const rowOff = y * cols;
      for (let x = 0; x < cols; x++) {
        f[x] = grid[rowOff + x];
      }
      edt1d(f, cols, v, z, out);
      for (let x = 0; x < cols; x++) {
        grid[rowOff + x] = out[x];
      }
    }

    const distCm = new Float32Array(total);
    let maxDistCm = 0;
    for (let i = 0; i < total; i++) {
      const d = Math.sqrt(grid[i]) * cellSize;
      distCm[i] = d;
      if (d > maxDistCm && d < 1e6) maxDistCm = d;
    }

    const computeTimeMs = performance.now() - t0;

    function sample(xCm, yCm) {
      const gx = Math.round(xCm / cellSize - 0.5);
      const gy = Math.round(yCm / cellSize - 0.5);
      if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) return 0;
      return distCm[gy * cols + gx];
    }

    function sampleBilinear(xCm, yCm) {
      const fx = xCm / cellSize - 0.5;
      const fy = yCm / cellSize - 0.5;
      if (fx < 0 || fy < 0 || fx > cols - 1 || fy > rows - 1) return 0;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(cols - 1, x0 + 1);
      const y1 = Math.min(rows - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const d00 = distCm[y0 * cols + x0];
      const d10 = distCm[y0 * cols + x1];
      const d01 = distCm[y1 * cols + x0];
      const d11 = distCm[y1 * cols + x1];
      const d0 = d00 + (d10 - d00) * tx;
      const d1 = d01 + (d11 - d01) * tx;
      return d0 + (d1 - d0) * ty;
    }

    return {
      cols,
      rows,
      cellSize,
      widthCm: cols * cellSize,
      heightCm: rows * cellSize,
      occupancy,
      distCm,
      maxDistCm,
      computeTimeMs,
      sample,
      sampleBilinear
    };
  }

  function rasterizeAndComputeEDT(floorplan, polys, cellSize) {
    const cs = cellSize || 5;
    const cols = Math.max(1, Math.ceil(floorplan.widthCm / cs));
    const rows = Math.max(1, Math.ceil(floorplan.heightCm / cs));
    const occupancy = new Uint8Array(cols * rows);
    const geom = global.PassaNaPorta.Geometry;
    const halfCell = cs * 0.5;

    for (let i = 0; i < polys.length; i++) {
      const poly = polys[i];
      const a = poly.aabb;
      const x0 = Math.max(0, Math.floor((a.minX - cs) / cs));
      const y0 = Math.max(0, Math.floor((a.minY - cs) / cs));
      const x1 = Math.min(cols - 1, Math.ceil((a.maxX + cs) / cs));
      const y1 = Math.min(rows - 1, Math.ceil((a.maxY + cs) / cs));

      for (let gy = y0; gy <= y1; gy++) {
        const py = gy * cs + halfCell;
        const rowOff = gy * cols;
        for (let gx = x0; gx <= x1; gx++) {
          if (occupancy[rowOff + gx]) continue;
          const px = gx * cs + halfCell;
          if (geom.pointToPolyDist(px, py, poly) <= halfCell + 0.15) {
            occupancy[rowOff + gx] = 1;
          }
        }
      }
    }

    return computeEDT(occupancy, cols, rows, cs);
  }

  global.PassaNaPorta = global.PassaNaPorta || {};
  global.PassaNaPorta.EDT = {
    INF,
    edt1d,
    computeEDT,
    rasterizeAndComputeEDT
  };
})(window);
