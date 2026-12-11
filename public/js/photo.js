const MAX_BYTES = 140 * 1024;

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

export async function compressImage(file) {
  if (!file || !/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || 'image/jpeg')) throw new Error('Elige una imagen JPG, PNG o WebP');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let max = 640;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58]) {
      const blob = await toBlob(canvas, quality);
      if (blob && blob.size <= MAX_BYTES) { bitmap.close?.(); return blob; }
    }
    max = Math.round(max * 0.75);
  }
  bitmap.close?.();
  throw new Error('No se pudo reducir la imagen lo suficiente');
}

export const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
  reader.readAsDataURL(blob);
});
