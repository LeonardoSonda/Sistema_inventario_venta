import { html, setHtml, $ } from './util.js';
import { compressImage, blobToDataUrl } from './photo.js';
import { startScanner, cameraAvailable } from './scanner.js';
import { api, state, thumb, toast } from './core.js';
import { fillProductForm, resetProductForm } from './inventory.js';
import { lookupAndAdd } from './pos.js';

export function setPhotoPreview(source) {
  const image = $('#product-photo');
  image.classList.toggle('hidden', !source);
  if (source) image.src = source; else image.removeAttribute('src');
  $('#photo-remove').classList.toggle('hidden', !source);
}

export async function choosePhoto(file) {
  try {
    const blob = await compressImage(file);
    state.pendingPhoto = { blob };
    setPhotoPreview(await blobToDataUrl(blob));
  } catch (error) {
    toast(error.message);
  }
}

export async function applyPendingPhoto(productId) {
  const photo = state.pendingPhoto;
  if (!photo) return null;
  try {
    if (photo.remove) {
      await api(`/api/products/${productId}/image`, { method: 'DELETE' });
    } else if (photo.url) {
      await api(`/api/products/${productId}/image`, { method: 'POST', body: JSON.stringify({ url: photo.url }) });
    } else {
      const response = await fetch(`/api/products/${productId}/image`, {
        method: 'POST',
        headers: { 'Content-Type': photo.blob.type, 'X-Requested-With': 'tienda' },
        credentials: 'same-origin',
        body: photo.blob
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Error al subir la foto');
    }
    return null;
  } catch (error) {
    return error.message;
  }
}

export function openScanner(onCode) {
  if (!cameraAvailable()) return toast('Este navegador no permite usar la camara.');
  const modal = $('#scanner-modal');
  const close = () => {
    state.stopScanner?.();
    state.stopScanner = null;
    modal.classList.add('hidden');
  };
  $('#scanner-status').textContent = 'Abriendo camara...';
  modal.classList.remove('hidden');
  startScanner($('#scanner-video'), (code) => { close(); onCode(code); })
    .then((stop) => {
      state.stopScanner = stop;
      $('#scanner-status').textContent = 'Apunta al codigo de barras, a unos 15 cm.';
    })
    .catch((error) => {
      close();
      toast(`No se pudo abrir la camara: ${error.message}`);
    });
}

export function renderSuggestions(localRows, onlineRows) {
  state.suggestions = [
    ...localRows.map((product) => ({ kind: 'local', product })),
    ...onlineRows.map((row) => ({ kind: row.local_id ? 'local-online' : 'online', row }))
  ];
  setHtml($('#quick-suggestions'), state.suggestions.map((item, index) => {
    if (item.kind === 'local') {
      return html`<button type="button" class="suggestion" data-suggestion="${index}">${thumb(item.product)}<div><strong>${item.product.name}</strong><span>${item.product.brand || ''} ${item.product.internal_code}</span><span class="badge">Ya en tu tienda</span></div></button>`;
    }
    const row = item.row;
    const image = row.image_url ? html`<img class="thumb" alt="" loading="lazy" src="/api/catalog/image?url=${encodeURIComponent(row.image_url)}" />` : html`<span class="thumb empty"></span>`;
    return html`<button type="button" class="suggestion" data-suggestion="${index}">${image}<div><strong>${row.name}</strong><span>${[row.brand, row.quantity].filter(Boolean).join(' · ')}</span>${row.local_id ? html`<span class="badge">Ya en tu tienda</span>` : ''}</div></button>`;
  }));
}

export function useOnlineProduct(row) {
  resetProductForm();
  const form = $('#product-form');
  form.elements.name.value = row.name;
  form.elements.brand.value = row.brand || '';
  form.elements.barcode.value = row.barcode || '';
  const contenido = form.elements.attr_contenido;
  if (contenido && row.quantity) contenido.value = row.quantity;
  if (row.image_url) {
    state.pendingPhoto = { url: row.image_url };
    setPhotoPreview(`/api/catalog/image?url=${encodeURIComponent(row.image_url)}`);
  }
  $('#quick-source').textContent = `Datos de ${row.source} (comunidad abierta). Revisa y agrega precio y existencia.`;
  form.elements.sale_price.focus();
}

export async function handleBarcode(code) {
  $('#quick-add-input').value = code;
  try {
    const result = await api(`/api/catalog/barcode/${encodeURIComponent(code)}`);
    if (result.local) {
      fillProductForm(result.local);
      $('#quick-source').textContent = 'Este codigo ya esta registrado: puedes editarlo o sumar existencia.';
      return toast('Ese producto ya existe en tu tienda.');
    }
    if (result.found) return useOnlineProduct(result.product);
    resetProductForm();
    $('#product-form').elements.barcode.value = code;
    $('#quick-source').textContent = result.offline
      ? 'Sin conexion al catalogo en linea. Captura el producto a mano.'
      : 'No esta en el catalogo en linea. Captura el nombre y toma una foto.';
    $('#product-form').elements.name.focus();
  } catch (error) {
    toast(error.message);
  }
}

export async function quickSearch(query) {
  const q = query.trim();
  if (q.length < 3) {
    setHtml($('#quick-suggestions'), '');
    return;
  }
  const needle = q.toLowerCase();
  const local = state.products.filter((p) => [p.name, p.brand, p.internal_code, p.barcode].some((v) => String(v || '').toLowerCase().includes(needle))).slice(0, 4);
  renderSuggestions(local, []);
  $('#quick-source').textContent = 'Buscando en el catalogo en linea...';
  try {
    const { results, offline } = await api(`/api/catalog/search?q=${encodeURIComponent(q)}`);
    if ($('#quick-add-input').value.trim() !== q) return;
    renderSuggestions(local, results.filter((row) => !local.some((p) => p.barcode && p.barcode === row.barcode)));
    $('#quick-source').textContent = offline
      ? 'Sin conexion al catalogo en linea. Puedes capturar el producto a mano.'
      : results.length ? 'Datos: Open Food Facts y proyectos hermanos (comunidad abierta).' : 'Sin resultados en linea. Captura el producto a mano.';
  } catch (error) {
    $('#quick-source').textContent = error.message;
  }
}

export function bindCatalogEvents() {
  let timer = null;
  const input = $('#quick-add-input');
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => (/^\d{6,14}$/.test(input.value.trim()) ? handleBarcode(input.value.trim()) : quickSearch(input.value)), 450);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    clearTimeout(timer);
    if (/^\d{6,14}$/.test(input.value.trim())) handleBarcode(input.value.trim()); else quickSearch(input.value);
  });
  $('#quick-scan-button').addEventListener('click', () => openScanner(handleBarcode));
  $('#pos-camera-button').addEventListener('click', () => openScanner((code) => {
    $('#scan-input').value = code;
    lookupAndAdd();
  }));
  $('#scanner-close').addEventListener('click', () => {
    state.stopScanner?.();
    state.stopScanner = null;
    $('#scanner-modal').classList.add('hidden');
  });
  $('#quick-suggestions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-suggestion]');
    if (!button) return;
    const item = state.suggestions[Number(button.dataset.suggestion)];
    if (item.kind === 'local') return fillProductForm(item.product);
    if (item.kind === 'local-online') return fillProductForm(state.products.find((p) => p.id === item.row.local_id));
    useOnlineProduct(item.row);
  });
  $('#photo-input').addEventListener('change', (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (file) choosePhoto(file);
  });
  $('#photo-remove').addEventListener('click', () => {
    state.pendingPhoto = $('#product-form').elements.id.value ? { remove: true } : null;
    setPhotoPreview(null);
  });
  document.addEventListener('paste', (event) => {
    if ($('#inventory-view').classList.contains('active') === false) return;
    const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    choosePhoto(file);
  });
}
