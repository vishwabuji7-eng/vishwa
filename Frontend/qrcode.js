/* =========================================================
   VISWA - small QR code generator (no external library)
   Used on the payment screen to show a UPI QR code that
   customers scan with Google Pay, PhonePe, Paytm, BHIM...

   QRCode.toSVG(text, { size, margin }) -> '<svg ...>' string
   Byte mode, error correction level M, versions 1-15
   (up to ~400 characters - a UPI link is about 120).
   Follows the QR Code standard (ISO/IEC 18004).
========================================================= */

(function () {
    'use strict';

    // Level M tables, index = version (0 unused)
    const ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24];
    const NUM_BLOCKS    = [-1,  1,  1,  1,  2,  2,  4,  4,  4,  5,  5,  5,  8,  9,  9, 10];
    const ECC_FORMAT_BITS_M = 0;   // L=1, M=0, Q=3, H=2
    const MAX_VERSION = 15;

    // ---------- helpers ----------

    const getBit = (value, i) => ((value >>> i) & 1) !== 0;

    function rawDataModules(ver) {
        let result = (16 * ver + 128) * ver + 64;
        if (ver >= 2) {
            const numAlign = Math.floor(ver / 7) + 2;
            result -= (25 * numAlign - 10) * numAlign - 55;
            if (ver >= 7) result -= 36;
        }
        return result;
    }

    function dataCodewords(ver) {
        return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];
    }

    function alignmentPositions(ver, size) {
        if (ver === 1) return [];
        const numAlign = Math.floor(ver / 7) + 2;
        const step = Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
        const result = [6];
        for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
        return result;
    }

    // ---------- Reed-Solomon over GF(256), polynomial 0x11D ----------

    function gfMultiply(x, y) {
        let z = 0;
        for (let i = 7; i >= 0; i--) {
            z = (z << 1) ^ ((z >>> 7) * 0x11D);
            z ^= ((y >>> i) & 1) * x;
        }
        return z & 0xFF;
    }

    function rsDivisor(degree) {
        const result = new Array(degree).fill(0);
        result[degree - 1] = 1;
        let root = 1;
        for (let i = 0; i < degree; i++) {
            for (let j = 0; j < result.length; j++) {
                result[j] = gfMultiply(result[j], root);
                if (j + 1 < result.length) result[j] ^= result[j + 1];
            }
            root = gfMultiply(root, 0x02);
        }
        return result;
    }

    function rsRemainder(data, divisor) {
        const result = divisor.map(() => 0);
        for (const b of data) {
            const factor = b ^ result.shift();
            result.push(0);
            divisor.forEach((coef, i) => { result[i] ^= gfMultiply(coef, factor); });
        }
        return result;
    }

    // ---------- data codewords ----------

    function utf8Bytes(text) {
        return Array.from(new TextEncoder().encode(text));
    }

    function buildCodewords(bytes, ver) {
        const capacityBits = dataCodewords(ver) * 8;
        const bits = [];
        const push = (value, len) => { for (let i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1); };

        push(0x4, 4);                              // byte mode
        push(bytes.length, ver <= 9 ? 8 : 16);     // character count
        bytes.forEach(b => push(b, 8));

        push(0, Math.min(4, capacityBits - bits.length));   // terminator
        push(0, (8 - bits.length % 8) % 8);                  // byte align
        for (let pad = 0xEC; bits.length < capacityBits; pad ^= 0xEC ^ 0x11) push(pad, 8);

        const codewords = [];
        for (let i = 0; i < bits.length; i += 8) {
            let byte = 0;
            for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
            codewords.push(byte);
        }
        return codewords;
    }

    function addEccAndInterleave(data, ver) {
        const numBlocks = NUM_BLOCKS[ver];
        const blockEccLen = ECC_PER_BLOCK[ver];
        const rawCodewords = Math.floor(rawDataModules(ver) / 8);
        const numShortBlocks = numBlocks - rawCodewords % numBlocks;
        const shortBlockLen = Math.floor(rawCodewords / numBlocks);
        const divisor = rsDivisor(blockEccLen);

        const blocks = [];
        for (let i = 0, k = 0; i < numBlocks; i++) {
            const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
            k += dat.length;
            const ecc = rsRemainder(dat, divisor);
            if (i < numShortBlocks) dat.push(0);
            blocks.push(dat.concat(ecc));
        }

        const result = [];
        for (let i = 0; i < blocks[0].length; i++) {
            blocks.forEach((block, j) => {
                if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(block[i]);
            });
        }
        return result;
    }

    // ---------- the symbol ----------

    function encode(text) {
        const bytes = utf8Bytes(text);
        let ver = 1;
        while (ver <= MAX_VERSION && 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 > dataCodewords(ver) * 8) ver++;
        if (ver > MAX_VERSION) throw new Error('Text is too long for this QR code');

        const size = ver * 4 + 17;
        const modules = Array.from({ length: size }, () => new Array(size).fill(false));
        const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));

        const setFunction = (x, y, dark) => { modules[y][x] = dark; isFunction[y][x] = true; };

        // Timing patterns
        for (let i = 0; i < size; i++) {
            setFunction(6, i, i % 2 === 0);
            setFunction(i, 6, i % 2 === 0);
        }

        // Finder patterns (with separators)
        const finder = (cx, cy) => {
            for (let dy = -4; dy <= 4; dy++) {
                for (let dx = -4; dx <= 4; dx++) {
                    const dist = Math.max(Math.abs(dx), Math.abs(dy));
                    const x = cx + dx, y = cy + dy;
                    if (x >= 0 && x < size && y >= 0 && y < size) setFunction(x, y, dist !== 2 && dist !== 4);
                }
            }
        };
        finder(3, 3);
        finder(size - 4, 3);
        finder(3, size - 4);

        // Alignment patterns
        const align = alignmentPositions(ver, size);
        const last = align.length - 1;
        align.forEach((ay, i) => {
            align.forEach((ax, j) => {
                if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
                for (let dy = -2; dy <= 2; dy++) {
                    for (let dx = -2; dx <= 2; dx++) {
                        setFunction(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
                    }
                }
            });
        });

        // Format bits (real values drawn after choosing the mask)
        const drawFormat = (mask) => {
            const data = (ECC_FORMAT_BITS_M << 3) | mask;
            let rem = data;
            for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
            const bits = ((data << 10) | rem) ^ 0x5412;

            for (let i = 0; i <= 5; i++) setFunction(8, i, getBit(bits, i));
            setFunction(8, 7, getBit(bits, 6));
            setFunction(8, 8, getBit(bits, 7));
            setFunction(7, 8, getBit(bits, 8));
            for (let i = 9; i < 15; i++) setFunction(14 - i, 8, getBit(bits, i));

            for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, getBit(bits, i));
            for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, getBit(bits, i));
            setFunction(8, size - 8, true);   // dark module
        };
        drawFormat(0);

        // Version information (version 7 and above)
        if (ver >= 7) {
            let rem = ver;
            for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
            const bits = (ver << 12) | rem;
            for (let i = 0; i < 18; i++) {
                const bit = getBit(bits, i);
                const a = size - 11 + i % 3;
                const b = Math.floor(i / 3);
                setFunction(a, b, bit);
                setFunction(b, a, bit);
            }
        }

        // Data in the zig-zag order
        const allCodewords = addEccAndInterleave(buildCodewords(bytes, ver), ver);
        let bitIndex = 0;
        for (let right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (let vert = 0; vert < size; vert++) {
                for (let j = 0; j < 2; j++) {
                    const x = right - j;
                    const upward = ((right + 1) & 2) === 0;
                    const y = upward ? size - 1 - vert : vert;
                    if (!isFunction[y][x] && bitIndex < allCodewords.length * 8) {
                        modules[y][x] = getBit(allCodewords[bitIndex >>> 3], 7 - (bitIndex & 7));
                        bitIndex++;
                    }
                }
            }
        }

        // Try the 8 masks, keep the one with the lowest penalty
        const maskTest = [
            (x, y) => (x + y) % 2 === 0,
            (x, y) => y % 2 === 0,
            (x, y) => x % 3 === 0,
            (x, y) => (x + y) % 3 === 0,
            (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
            (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
            (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
            (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
        ];
        const applyMask = (mask) => {
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    if (!isFunction[y][x] && maskTest[mask](x, y)) modules[y][x] = !modules[y][x];
                }
            }
        };

        let bestMask = 0;
        let bestPenalty = Infinity;
        for (let mask = 0; mask < 8; mask++) {
            applyMask(mask);
            drawFormat(mask);
            const p = penalty(modules, size);
            if (p < bestPenalty) { bestPenalty = p; bestMask = mask; }
            applyMask(mask);   // undo (XOR)
        }
        applyMask(bestMask);
        drawFormat(bestMask);

        return modules;
    }

    // Standard penalty rules: long runs, 2x2 blocks, finder look-alikes, dark balance
    function penalty(modules, size) {
        let result = 0;
        const lines = [];
        for (let y = 0; y < size; y++) lines.push(modules[y].map(m => (m ? '1' : '0')).join(''));
        for (let x = 0; x < size; x++) lines.push(modules.map(row => (row[x] ? '1' : '0')).join(''));

        for (const line of lines) {
            (line.match(/0{5,}|1{5,}/g) || []).forEach(run => { result += 3 + run.length - 5; });
            const padded = '0000' + line + '0000';
            for (let i = 0; i + 11 <= padded.length; i++) {
                const part = padded.substr(i, 11);
                if (part === '10111010000' || part === '00001011101') result += 40;
            }
        }

        let dark = 0;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                if (modules[y][x]) dark++;
                if (x < size - 1 && y < size - 1) {
                    const c = modules[y][x];
                    if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
                }
            }
        }
        const total = size * size;
        result += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
        return result;
    }

    function toSVG(text, { size = 220, margin = 4 } = {}) {
        const modules = encode(text);
        const count = modules.length;
        const full = count + margin * 2;
        let path = '';
        for (let y = 0; y < count; y++) {
            for (let x = 0; x < count; x++) {
                if (modules[y][x]) path += `M${x + margin},${y + margin}h1v1h-1z`;
            }
        }
        return `<svg class="qr-code" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="UPI payment QR code">` +
            `<rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
    }

    window.QRCode = { encode, toSVG };
})();
