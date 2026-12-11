import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeEan13, decodeScanline, isValidEan13 } from '../public/js/barcode.js';

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

const withCheck = (body12) => {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(body12[i]) * (i % 2 === 0 ? 1 : 3);
  return body12 + ((10 - (sum % 10)) % 10);
};

function modules(code) {
  const parity = PARITY[Number(code[0])];
  let bits = '101';
  for (let i = 0; i < 6; i += 1) bits += (parity[i] === 'L' ? L : G)[Number(code[i + 1])];
  bits += '01010';
  for (let i = 0; i < 6; i += 1) bits += R[Number(code[i + 7])];
  return `${bits}101`;
}

let seed = 12345;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

function render(code, { scale = 3, quiet = 10, noise = 0, blur = 0, flip = false, contrast = 1, offset = 0 } = {}) {
  let bits = '0'.repeat(quiet) + modules(code) + '0'.repeat(quiet);
  if (flip) bits = bits.split('').reverse().join('');
  const width = Math.round(bits.length * scale);
  let line = Array.from({ length: width }, (_, x) => (bits[Math.min(bits.length - 1, Math.floor(x / scale))] === '1' ? 30 : 225));
  for (let pass = 0; pass < blur; pass += 1) line = line.map((_, i) => (line[Math.max(0, i - 1)] + line[i] + line[Math.min(width - 1, i + 1)]) / 3);
  const out = new Uint8Array(width);
  for (let x = 0; x < width; x += 1) out[x] = Math.max(0, Math.min(255, (line[x] - 128) * contrast + 128 + offset + (random() - 0.5) * 2 * noise));
  return out;
}

const image = (row, height = 40) => {
  const luma = new Uint8Array(row.length * height);
  for (let y = 0; y < height; y += 1) luma.set(row, y * row.length);
  return { luma, width: row.length, height };
};

const CODES = ['750100000001', '750105530076', '012345678905', '400638133393', '978020137962'].map(withCheck);

test('el digito verificador EAN-13 se valida', () => {
  assert.equal(isValidEan13('4006381333931'), true);
  assert.equal(isValidEan13('4006381333932'), false);
  assert.equal(isValidEan13('12345'), false);
});

test('decodifica EAN-13 a distintos tamanos', () => {
  for (const code of CODES) {
    for (const scale of [1.6, 2, 2.7, 3, 4.3, 6]) {
      assert.equal(decodeScanline(render(code, { scale })), code, `${code} escala ${scale}`);
    }
  }
});

test('decodifica con ruido, desenfoque, bajo contraste y al reves', () => {
  for (const code of CODES) {
    assert.equal(decodeScanline(render(code, { scale: 3, noise: 25 })), code, 'ruido');
    assert.equal(decodeScanline(render(code, { scale: 4, blur: 2 })), code, 'desenfoque');
    assert.equal(decodeScanline(render(code, { scale: 3, contrast: 0.45, offset: 20 })), code, 'bajo contraste');
    assert.equal(decodeScanline(render(code, { scale: 3, flip: true })), code, 'al reves');
  }
});

test('decodifica dentro de una imagen con varias filas', () => {
  const { luma, width, height } = image(render(CODES[0], { scale: 3, noise: 10 }), 60);
  assert.equal(decodeEan13(luma, width, height), CODES[0]);
});

test('no inventa codigos con ruido ni con rayas al azar', () => {
  let found = 0;
  for (let i = 0; i < 400; i += 1) {
    const row = new Uint8Array(400);
    let value = 128;
    for (let x = 0; x < row.length; x += 1) {
      if (random() < 0.15) value = random() < 0.5 ? 30 : 225;
      row[x] = i % 2 ? value : Math.floor(random() * 256);
    }
    if (decodeScanline(row)) found += 1;
  }
  assert.equal(found, 0);
});

test('rechaza un codigo con digito verificador incorrecto', () => {
  const bad = `${CODES[0].slice(0, 12)}${(Number(CODES[0][12]) + 1) % 10}`;
  assert.equal(decodeScanline(render(bad, { scale: 3 })), null);
});
