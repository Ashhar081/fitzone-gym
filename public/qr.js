// Lightweight Pure-JS QR Code Model 2 Generator (Byte mode, EC Level L, Versions 1-6)
(function (global) {
  'use strict';

  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    var poly = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Array(data.length + ecCount).fill(0);
    for (var i = 0; i < data.length; i++) res[i] = data[i];
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // EC Level L specs for versions 1..6: [maxBytes, totalData, ecPerBlock, blocks, alignPositions]
  var SPECS = [
    null,
    { cap: 17, data: 19, ec: 7, blocks: 1, align: [] },
    { cap: 32, data: 34, ec: 10, blocks: 1, align: [6, 18] },
    { cap: 53, data: 55, ec: 15, blocks: 1, align: [6, 22] },
    { cap: 78, data: 80, ec: 20, blocks: 1, align: [6, 26] },
    { cap: 106, data: 108, ec: 26, blocks: 1, align: [6, 30] },
    { cap: 134, data: 136, ec: 18, blocks: 2, align: [6, 34] }
  ];

  // Format info for EC Level L (01) and masks 0..7
  var FORMAT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function makeBitBuffer(bytes, totalDataCodewords) {
    var bits = [];
    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }
    pushBits(0x4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    var totalBits = totalDataCodewords * 8;
    for (var k = 0; k < 4 && bits.length < totalBits; k++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var pad = [0xec, 0x11];
    var pi = 0;
    while (bits.length < totalBits) {
      pushBits(pad[pi % 2], 8);
      pi++;
    }
    var codewords = [];
    for (var i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      codewords.push(b);
    }
    return codewords;
  }

  function encodeQrMatrix(text) {
    var bytes = utf8Bytes(String(text || 'FitZone'));
    var ver = 1;
    while (ver < SPECS.length && bytes.length > SPECS[ver].cap) ver++;
    if (ver >= SPECS.length) {
      bytes = bytes.slice(0, SPECS[6].cap);
      ver = 6;
    }
    var spec = SPECS[ver];
    var dataCw = makeBitBuffer(bytes, spec.data);

    var finalBytes = [];
    if (spec.blocks === 1) {
      var ec = rsEncode(dataCw, spec.ec);
      finalBytes = dataCw.concat(ec);
    } else {
      var perBlock = spec.data / spec.blocks;
      var dBlocks = [];
      var eBlocks = [];
      for (var b = 0; b < spec.blocks; b++) {
        var slice = dataCw.slice(b * perBlock, (b + 1) * perBlock);
        dBlocks.push(slice);
        eBlocks.push(rsEncode(slice, spec.ec));
      }
      for (var i = 0; i < perBlock; i++) {
        for (var b = 0; b < spec.blocks; b++) finalBytes.push(dBlocks[b][i]);
      }
      for (var i = 0; i < spec.ec; i++) {
        for (var b = 0; b < spec.blocks; b++) finalBytes.push(eBlocks[b][i]);
      }
    }

    var size = ver * 4 + 17;
    var bestMask = 0;
    var bestPenalty = Infinity;
    var bestGrid = null;

    for (var mask = 0; mask < 8; mask++) {
      var grid = Array.from({ length: size }, function () { return new Int8Array(size).fill(-1); });
      var reserved = Array.from({ length: size }, function () { return new Uint8Array(size); });

      function setMod(r, c, val, isRes) {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        grid[r][c] = val ? 1 : 0;
        if (isRes) reserved[r][c] = 1;
      }

      function placeFinder(r0, c0) {
        for (var r = -1; r <= 7; r++) {
          for (var c = -1; c <= 7; c++) {
            var rr = r0 + r, cc = c0 + c;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
            var dark =
              (r >= 0 && r <= 6 && c >= 0 && c <= 6) &&
              (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
            setMod(rr, cc, dark ? 1 : 0, true);
          }
        }
      }

      placeFinder(0, 0);
      placeFinder(0, size - 7);
      placeFinder(size - 7, 0);

      // Timing patterns
      for (var i = 8; i < size - 8; i++) {
        setMod(6, i, i % 2 === 0 ? 1 : 0, true);
        setMod(i, 6, i % 2 === 0 ? 1 : 0, true);
      }

      // Alignment patterns
      var ap = spec.align;
      for (var ai = 0; ai < ap.length; ai++) {
        for (var aj = 0; aj < ap.length; aj++) {
          var ar = ap[ai], ac = ap[aj];
          if (reserved[ar][ac]) continue;
          for (var dr = -2; dr <= 2; dr++) {
            for (var dc = -2; dc <= 2; dc++) {
              var dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
              setMod(ar + dr, ac + dc, dark ? 1 : 0, true);
            }
          }
        }
      }

      // Dark module & reserve format info areas
      setMod(size - 8, 8, 1, true);
      for (var i = 0; i < 9; i++) {
        if (!reserved[8][i]) reserved[8][i] = 1;
        if (!reserved[i][8]) reserved[i][8] = 1;
      }
      for (var i = size - 8; i < size; i++) {
        reserved[8][i] = 1;
        if (i !== size - 8) reserved[i][8] = 1;
      }

      // Place data bits zig-zag
      var bitIdx = 0;
      var totalBits = finalBytes.length * 8;
      var dir = -1;
      for (var col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (var step = 0; step < size; step++) {
          var row = dir === -1 ? size - 1 - step : step;
          for (var dx = 0; dx < 2; dx++) {
            var c = col - dx;
            if (reserved[row][c]) continue;
            var bit = 0;
            if (bitIdx < totalBits) {
              bit = (finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            var m = false;
            if (mask === 0) m = (row + c) % 2 === 0;
            else if (mask === 1) m = row % 2 === 0;
            else if (mask === 2) m = c % 3 === 0;
            else if (mask === 3) m = (row + c) % 3 === 0;
            else if (mask === 4) m = (Math.floor(row / 2) + Math.floor(c / 3)) % 2 === 0;
            else if (mask === 5) m = ((row * c) % 2) + ((row * c) % 3) === 0;
            else if (mask === 6) m = (((row * c) % 2) + ((row * c) % 3)) % 2 === 0;
            else m = (((row + c) % 2) + ((row * c) % 3)) % 2 === 0;
            grid[row][c] = bit ^ (m ? 1 : 0);
          }
        }
        dir = -dir;
      }

      // Write format info
      var fmt = FORMAT_L[mask];
      for (var i = 0; i < 15; i++) {
        var bit = (fmt >> i) & 1;
        if (i < 6) grid[i][8] = bit;
        else if (i < 8) grid[i + 1][8] = bit;
        else grid[size - 15 + i][8] = bit;

        if (i < 8) grid[8][size - 1 - i] = bit;
        else if (i < 9) grid[8][15 - i] = bit;
        else grid[8][14 - i] = bit;
      }

      // Evaluate simple run penalty
      var penalty = 0;
      for (var r = 0; r < size; r++) {
        var run = 1;
        for (var c = 1; c < size; c++) {
          if (grid[r][c] === grid[r][c - 1]) {
            run++;
            if (run === 5) penalty += 3;
            else if (run > 5) penalty += 1;
          } else run = 1;
        }
      }
      for (var c = 0; c < size; c++) {
        var run = 1;
        for (var r = 1; r < size; r++) {
          if (grid[r][c] === grid[r - 1][c]) {
            run++;
            if (run === 5) penalty += 3;
            else if (run > 5) penalty += 1;
          } else run = 1;
        }
      }
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestMask = mask;
        bestGrid = grid;
      }
    }

    return bestGrid;
  }

  function renderQrSvg(text, pxSize, darkColor) {
    var grid = encodeQrMatrix(text);
    var n = grid.length;
    var quiet = 2;
    var total = n + quiet * 2;
    var fill = darkColor || '#111827';
    var paths = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (grid[r][c] === 1) {
          paths.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" ' +
      'width="' + (pxSize || 160) + '" height="' + (pxSize || 160) + '" shape-rendering="crispEdges">' +
      '<rect width="' + total + '" height="' + total + '" fill="#FFFFFF" rx="1.5"/>' +
      '<path d="' + paths.join('') + '" fill="' + fill + '"/>' +
      '</svg>'
    );
  }

  global.FitZoneQR = {
    encode: encodeQrMatrix,
    toSvg: renderQrSvg
  };
})(window);
