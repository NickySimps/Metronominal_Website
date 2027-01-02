/* js/qrEncoder.js
 * Compact Zero-Dependency Offline QR Code Encoder (ISO/IEC 18004, Byte Mode, Level L, Versions 1-10)
 * Renders scannable QR codes onto any HTMLCanvasElement with zero external network/CDN dependencies.
 */

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// Level-L QR version specs (Versions 1..10, up to 271 bytes)
// [version, totalDataBytes, ecBytesPerBlock, blocksGroup1, dataPerBlockG1, blocksGroup2, dataPerBlockG2, alignCoords]
const QR_SPECS = [
  [1,  19,  7, 1, 19, 0, 0, []],
  [2,  34, 10, 1, 34, 0, 0, [6, 18]],
  [3,  55, 15, 1, 55, 0, 0, [6, 22]],
  [4,  80, 20, 1, 80, 0, 0, [6, 26]],
  [5, 108, 26, 1, 108, 0, 0, [6, 30]],
  [6, 136, 18, 2, 68, 0, 0, [6, 34]],
  [7, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
];

const VERSION_INFO_BITS = {
  7: 0x07c94, 8: 0x085bc, 9: 0x09a99, 10: 0x0a4d3,
};

function encodeBits(bytes, spec) {
  const [ver, totalData] = spec;
  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4); // Byte mode
  push(bytes.length, ver <= 9 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) push(bytes[i], 8);
  const capBits = totalData * 8;
  const term = Math.min(4, capBits - bits.length);
  for (let i = 0; i < term; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (bits.length < capBits) {
    push(padBytes[pi & 1], 8);
    pi++;
  }
  const out = new Uint8Array(totalData);
  for (let i = 0; i < totalData; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    out[i] = b;
  }
  return out;
}

function buildCodewords(dataBytes, spec) {
  const [, , ecPerBlock, b1, d1, b2, d2] = spec;
  const dataBlocks = [];
  const ecBlocks = [];
  let off = 0;
  for (let i = 0; i < b1; i++) {
    const blk = dataBytes.subarray(off, off + d1);
    off += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i++) {
    const blk = dataBytes.subarray(off, off + d2);
    off += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEc(blk, ecPerBlock));
  }
  const res = [];
  const maxD = Math.max(d1, d2);
  for (let i = 0; i < maxD; i++) {
    for (let b = 0; b < dataBlocks.length; b++) {
      if (i < dataBlocks[b].length) res.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < ecBlocks.length; b++) {
      res.push(ecBlocks[b][i]);
    }
  }
  return new Uint8Array(res);
}

function formatBits(maskId) {
  // Error correction Level L = 01
  const data = (0b01 << 3) | (maskId & 7);
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function encodeQrMatrix(text) {
  const raw = new TextEncoder().encode(String(text || ''));
  let spec = null;
  for (const s of QR_SPECS) {
    const overhead = s[0] <= 9 ? 2 : 3;
    if (raw.length <= s[1] - overhead) { spec = s; break; }
  }
  if (!spec) {
    // Gracefully truncate overly long payloads to Version 10 capacity so QR always renders cleanly
    spec = QR_SPECS[QR_SPECS.length - 1];
  }
  const [ver, , , , , , , aligns] = spec;
  const maxBytes = spec[1] - (ver <= 9 ? 2 : 3);
  const bytes = raw.length > maxBytes ? raw.subarray(0, maxBytes) : raw;
  const size = ver * 4 + 17;

  const mat = Array.from({ length: size }, () => new Uint8Array(size));
  const func = Array.from({ length: size }, () => new Uint8Array(size));
  const setFn = (r, c, v) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mat[r][c] = v ? 1 : 0;
    func[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r, cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const on = (r >= 0 && r <= 6 && c >= 0 && c <= 6) &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFn(rr, cc, on ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0 ? 1 : 0);
    setFn(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Alignment patterns
  for (let i = 0; i < aligns.length; i++) {
    for (let j = 0; j < aligns.length; j++) {
      const r0 = aligns[i], c0 = aligns[j];
      if ((i === 0 && j === 0) || (i === 0 && j === aligns.length - 1) || (i === aligns.length - 1 && j === 0)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(r0 + dr, c0 + dc, on ? 1 : 0);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) { setFn(8, i, 0); setFn(i, 8, 0); }
  }
  for (let i = size - 8; i < size; i++) {
    setFn(8, i, 0);
    setFn(i, 8, 0);
  }
  setFn(size - 8, 8, 1);

  // Version info for >= 7
  if (ver >= 7 && VERSION_INFO_BITS[ver]) {
    const vb = VERSION_INFO_BITS[ver];
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1;
      const a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  // Place interleaved data + EC codewords
  const dataBytes = encodeBits(bytes, spec);
  const codewords = buildCodewords(dataBytes, spec);
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? (size - 1 - step) : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (func[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        // Apply mask 0: (r + c) % 2 === 0
        mat[r][c] = bit ^ (((r + c) & 1) === 0 ? 1 : 0);
      }
    }
  }

  // Write format info for mask 0
  const fb = formatBits(0);
  const coordsA = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  const coordsB = [[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1]];
  for (let i = 0; i < 15; i++) {
    const bit = (fb >>> i) & 1;
    mat[coordsA[i][0]][coordsA[i][1]] = bit;
    mat[coordsB[i][0]][coordsB[i][1]] = bit;
  }

  return { size, matrix: mat, version: ver };
}

export function drawQrToCanvas(canvas, text, { sizePx = 176, fg = '#111118', bg = '#ffffff', quiet = 3 } = {}) {
  if (!canvas) return null;
  const qr = encodeQrMatrix(text);
  const total = qr.size + quiet * 2;
  const scale = Math.max(2, Math.floor(sizePx / total));
  const dim = total * scale;
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return qr;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = fg;
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.matrix[r][c]) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
  return qr;
}
