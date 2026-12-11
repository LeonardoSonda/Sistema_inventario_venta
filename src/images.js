import fs from 'fs';
import path from 'path';
import { IMAGES_DIR } from './config.js';

export function sniffImage(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

const fileFor = (productId) => path.join(IMAGES_DIR, `p${Number(productId)}.img`);

export function saveImage(productId, buffer) {
  const mime = sniffImage(buffer);
  if (!mime) throw new Error('El archivo no es una imagen JPG, PNG o WebP valida');
  fs.mkdirSync(IMAGES_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(fileFor(productId), buffer, { mode: 0o600 });
  return { mime, version: Date.now(), bytes: buffer.length };
}

export function readImage(productId) {
  const file = fileFor(productId);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

export function removeImage(productId) {
  const file = fileFor(productId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
