const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

const widthsOf = (bits) => {
  const widths = [];
  let run = 1;
  for (let i = 1; i < bits.length; i += 1) {
    if (bits[i] === bits[i - 1]) run += 1;
    else { widths.push(run); run = 1; }
  }
  widths.push(run);
  return widths;
};

const TABLE = { L: L.map(widthsOf), G: G.map(widthsOf), R: R.map(widthsOf) };

export function isValidEan13(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10 === Number(code[12]);
}

function toRuns(luma) {
  const n = luma.length;
  const window = Math.max(15, Math.floor(n / 6));
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) prefix[i + 1] = prefix[i] + luma[i];
  let min = 255;
  let max = 0;
  for (let i = 0; i < n; i += 1) { if (luma[i] < min) min = luma[i]; if (luma[i] > max) max = luma[i]; }
  if (max - min < 40) return [];
  const runs = [];
  for (let i = 0; i < n; i += 1) {
    const from = Math.max(0, i - window);
    const to = Math.min(n, i + window);
    const mean = (prefix[to] - prefix[from]) / (to - from);
    const dark = luma[i] < mean - 4;
    const last = runs[runs.length - 1];
    if (last && last.dark === dark) last.len += 1;
    else runs.push({ dark, len: 1 });
  }
  return runs;
}

function matchDigit(widths, module, tables) {
  const total = widths[0] + widths[1] + widths[2] + widths[3];
  if (total < 5 * module || total > 9.5 * module) return null;
  let best = null;
  for (const name of tables) {
    TABLE[name].forEach((pattern, digit) => {
      let error = 0;
      for (let k = 0; k < 4; k += 1) error += (widths[k] * 7 / total - pattern[k]) ** 2;
      if (!best || error < best.error) best = { error, digit, name };
    });
  }
  return best && best.error < 1.1 ? best : null;
}

function decodeFrom(runs, start) {
  if (start + 59 > runs.length || !runs[start].dark) return null;
  const guard = [runs[start].len, runs[start + 1].len, runs[start + 2].len];
  const module = (guard[0] + guard[1] + guard[2]) / 3;
  if (Math.max(...guard) > 2 * Math.min(...guard) + 1) return null;
  if (start > 0 && runs[start - 1].len < 4 * module) return null;
  let index = start + 3;
  let parity = '';
  const digits = [];
  for (let d = 0; d < 6; d += 1) {
    const hit = matchDigit([runs[index].len, runs[index + 1].len, runs[index + 2].len, runs[index + 3].len], module, ['L', 'G']);
    if (!hit) return null;
    parity += hit.name;
    digits.push(hit.digit);
    index += 4;
  }
  for (let k = 0; k < 5; k += 1) if (runs[index + k].len > 2.2 * module || runs[index + k].len < 0.4 * module) return null;
  index += 5;
  for (let d = 0; d < 6; d += 1) {
    const hit = matchDigit([runs[index].len, runs[index + 1].len, runs[index + 2].len, runs[index + 3].len], module, ['R']);
    if (!hit) return null;
    digits.push(hit.digit);
    index += 4;
  }
  const first = PARITY.indexOf(parity);
  if (first < 0) return null;
  const code = `${first}${digits.join('')}`;
  return isValidEan13(code) ? code : null;
}

export function decodeScanline(luma) {
  const runs = toRuns(luma);
  for (const sequence of [runs, runs.slice().reverse()]) {
    for (let i = 0; i + 59 <= sequence.length; i += 1) {
      const code = decodeFrom(sequence, i);
      if (code) return code;
    }
  }
  return null;
}

export function rgbaToLuma(data, width, height) {
  const luma = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < luma.length; i += 1, p += 4) luma[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  return luma;
}

export function decodeEan13(luma, width, height, rows = 28) {
  const votes = new Map();
  for (let r = 0; r < rows; r += 1) {
    const y = Math.floor(height * (0.15 + (0.7 * r) / (rows - 1)));
    const code = decodeScanline(luma.subarray(y * width, (y + 1) * width));
    if (code) {
      const count = (votes.get(code) || 0) + 1;
      votes.set(code, count);
      if (count >= 2) return code;
    }
  }
  return null;
}
