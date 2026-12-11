import { decodeEan13, rgbaToLuma } from './barcode.js';

export const cameraAvailable = () => Boolean(navigator.mediaDevices?.getUserMedia);

export async function startScanner(video, onCode) {
  if (!window.isSecureContext) throw new Error('La camara solo funciona en localhost o con HTTPS');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
  video.srcObject = stream;
  await video.play();
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }) : null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let active = true;

  const read = async () => {
    if (detector) {
      const found = await detector.detect(video);
      return found[0]?.rawValue || null;
    }
    const width = Math.min(video.videoWidth, 960);
    const height = Math.round(width * (video.videoHeight / video.videoWidth));
    canvas.width = width;
    canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    return decodeEan13(rgbaToLuma(data, width, height), width, height);
  };

  const tick = async () => {
    if (!active) return;
    try {
      if (video.readyState >= 2) {
        const code = await read();
        if (code && /^\d{6,14}$/.test(code)) { onCode(code); return; }
      }
    } catch (_error) { /* un cuadro fallido no detiene el escaneo */ }
    setTimeout(tick, 140);
  };
  tick();

  return () => {
    active = false;
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };
}
