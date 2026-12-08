'use strict';

// Pure-JS ISO/IEC 18004 QR Code Encoder (Byte mode, Versions 1-20, Error Correction L & M)
(() => {
  const EC_CODEWORDS_L = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28];
  const BLOCKS_L = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8];
  const ALIGN_POS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54],
    [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70],
    [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90]
  ];

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  for (let i = 0, v = 1; i < 255; i++) {
    EXP[i] = v;
    EXP[i + 255] = v;
    LOG[v] = i;
    v = v & 0x80 ? (v << 1) ^ 0x11d : v << 1;
  }

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = res[i];
      if (!factor) continue;
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
    return res.slice(data.length);
  }

  function totalModules(version) {
    const size = version * 4 + 17;
    let count = size * size - 3 * 64 - 2 * 15 - 1; // finders + format + dark module
    if (version >= 7) count -= 36; // version info
    const align = ALIGN_POS[version];
    if (align.length) {
      const n = align.length;
      count -= (n * n - 3) * 25;
      if (n > 2) count += (n - 2) * 2 * 5; // overlap with timing
    }
    count -= 2 * (size - 16); // timing patterns
    return count;
  }

  function bchFormat(bits5) {
    let d = bits5 << 10;
    const g = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((d >> i) & 1) d ^= g << (i - 10);
    }
    return ((bits5 << 10) | d) ^ 0x5412;
  }

  function bchVersion(ver) {
    let d = ver << 12;
    const g = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((d >> i) & 1) d ^= g << (i - 12);
    }
    return (ver << 12) | d;
  }

  function generateQrMatrix(text) {
    const bytes = new TextEncoder().encode(text);
    let version = 1;
    let dataCapacity = 0;
    for (; version <= 20; version++) {
      const totalCodewords = totalModules(version) >> 3;
      const ecTotal = EC_CODEWORDS_L[version] * BLOCKS_L[version];
      dataCapacity = totalCodewords - ecTotal;
      const headerBits = 4 + (version < 10 ? 8 : 16);
      if (headerBits + bytes.length * 8 <= dataCapacity * 8) break;
    }
    if (version > 20) throw new Error('Set list is too large for a single QR code. Use Download Set Lists (.json) instead.');

    const bitBuf = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bitBuf.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, version < 10 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);
    const maxBits = dataCapacity * 8;
    const termLen = Math.min(4, maxBits - bitBuf.length);
    pushBits(0, termLen);
    while (bitBuf.length % 8) bitBuf.push(0);
    const dataBytes = [];
    for (let i = 0; i < bitBuf.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bitBuf[i + j];
      dataBytes.push(v);
    }
    for (let pad = 0; dataBytes.length < dataCapacity; pad++) {
      dataBytes.push(pad % 2 === 0 ? 0xec : 0x11);
    }

    const numBlocks = BLOCKS_L[version];
    const ecPerBlock = EC_CODEWORDS_L[version];
    const shortLen = Math.floor(dataCapacity / numBlocks);
    const longBlocks = dataCapacity % numBlocks;
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const len = shortLen + (b >= numBlocks - longBlocks ? 1 : 0);
      const block = new Uint8Array(dataBytes.slice(offset, offset + len));
      offset += len;
      dataBlocks.push(block);
      ecBlocks.push(rsRemainder(block, ecPerBlock));
    }

    const codewords = [];
    const maxBlockLen = shortLen + (longBlocks ? 1 : 0);
    for (let i = 0; i < maxBlockLen; i++) {
      for (const blk of dataBlocks) if (i < blk.length) codewords.push(blk[i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecBlocks) codewords.push(ec[i]);
    }

    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));

    const setFixed = (r, c, val) => {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        grid[r][c] = val ? 1 : 0;
        fixed[r][c] = 1;
      }
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const on = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFixed(r, c, on ? 1 : 0);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setFixed(6, i, i % 2 === 0 ? 1 : 0);
      setFixed(i, 6, i % 2 === 0 ? 1 : 0);
    }

    const align = ALIGN_POS[version];
    for (const ar of align) {
      for (const ac of align) {
        if (fixed[ar][ac]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
            setFixed(ar + dr, ac + dc, on ? 1 : 0);
          }
        }
      }
    }

    // Reserve format & version areas
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        if (!fixed[8][i]) setFixed(8, i, 0);
        if (!fixed[i][8]) setFixed(i, 8, 0);
      }
    }
    for (let i = 0; i < 8; i++) {
      if (!fixed[8][size - 1 - i]) setFixed(8, size - 1 - i, 0);
      if (!fixed[size - 1 - i][8]) setFixed(size - 1 - i, 8, 0);
    }
    setFixed(size - 8, 8, 1);

    if (version >= 7) {
      const vBits = bchVersion(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vBits >> i) & 1;
        const r = Math.floor(i / 3), c = size - 11 + (i % 3);
        setFixed(r, c, bit);
        setFixed(c, r, bit);
      }
    }

    // Place data bits in zig-zag
    let bitIdx = 0;
    const totalDataBits = codewords.length * 8;
    let up = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = up ? size - 1 - step : step;
        for (const c of [col, col - 1]) {
          if (fixed[r][c]) continue;
          const bit = bitIdx < totalDataBits ? ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) : 0;
          grid[r][c] = bit;
          bitIdx++;
        }
      }
      up = !up;
    }

    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    ];

    function applyMask(m) {
      const out = grid.map(row => Int8Array.from(row));
      const fn = maskFn[m];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!fixed[r][c] && fn(r, c)) out[r][c] ^= 1;
        }
      }
      const fmt = bchFormat((0b01 << 3) | m); // EC Level L = 01
      for (let i = 0; i < 15; i++) {
        const bit = (fmt >> i) & 1;
        if (i < 6) out[8][i] = bit;
        else if (i < 8) out[8][i + 1] = bit;
        else out[8][size - 15 + i] = bit;

        if (i < 8) out[size - 1 - i][8] = bit;
        else if (i < 9) out[15 - i][8] = bit;
        else out[14 - i][8] = bit;
      }
      return out;
    }

    function penalty(mGrid) {
      let score = 0;
      for (let r = 0; r < size; r++) {
        let runR = 1, runC = 1;
        for (let c = 1; c < size; c++) {
          runR = mGrid[r][c] === mGrid[r][c - 1] ? runR + 1 : (score += runR >= 5 ? runR - 2 : 0, 1);
          runC = mGrid[c][r] === mGrid[c - 1][r] ? runC + 1 : (score += runC >= 5 ? runC - 2 : 0, 1);
        }
        if (runR >= 5) score += runR - 2;
        if (runC >= 5) score += runC - 2;
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = mGrid[r][c];
          if (v === mGrid[r][c + 1] && v === mGrid[r + 1][c] && v === mGrid[r + 1][c + 1]) score += 3;
        }
      }
      return score;
    }

    let bestGrid = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const candidate = applyMask(m);
      const s = penalty(candidate);
      if (s < bestScore) {
        bestScore = s;
        bestGrid = candidate;
      }
    }
    return bestGrid;
  }

  function renderQrCanvas(canvas, text, targetPx = 280) {
    const matrix = generateQrMatrix(text);
    const quiet = 4;
    const modules = matrix.length + quiet * 2;
    const scale = Math.max(2, Math.floor(targetPx / modules));
    const dim = modules * scale;
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = '#111111';
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return canvas;
  }

  window.GuitarSongsQR = { generateQrMatrix, renderQrCanvas };
})();
