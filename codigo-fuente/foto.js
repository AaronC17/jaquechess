// Solo la miniatura confirmada forma parte del perfil. El original vive en el editor.
let crop = null, lastCrop = null, photoRead = 0, cropDrag = null;
const cropCanvas = $('pfCanvas');
function showCrop(editing) {
  $('pfForm').hidden = $('pfActions').hidden = editing;
  $('pfCrop').hidden = $('pfCropActions').hidden = !editing;
  $('mProfT').textContent = editing ? 'Ajusta tu foto' : PROF ? 'Editar perfil' : 'Crea tu perfil';
  $('mProf').querySelector('.mBody').scrollTop = 0;
}
function resetPhotoEditor() {
  photoRead++;
  crop = lastCrop = cropDrag = null;
  $('pfSave').disabled = false;
  $('pfFile').value = '';
  $('pfDrop').classList.remove('dragging');
  cropCanvas.getContext('2d').clearRect(0, 0, cropCanvas.width, cropCanvas.height);
}
function photoError(message) {
  $('pfPhotoErr').textContent = message;
  $('pfPhotoErr').hidden = false;
  $('pfPhotoErr').scrollIntoView({ block: 'nearest' });
}
function cancelCrop() {
  crop = cropDrag = null;
  showCrop(false);
  $('pfUpload').focus({ preventScroll: true });
}
// x e y son el centro en píxeles de la imagen, independiente del tamaño de pantalla.
function drawCrop() {
  if (!crop) return;
  const { image, zoom } = crop;
  const w = image.naturalWidth, h = image.naturalHeight, size = Math.min(w, h) * 100 / zoom;
  const edge = size / 2;
  crop.x = Math.max(edge, Math.min(w - edge, crop.x));
  crop.y = Math.max(edge, Math.min(h - edge, crop.y));
  crop.size = size;
  const ctx = cropCanvas.getContext('2d'), n = cropCanvas.width;
  ctx.fillStyle = '#392218';
  ctx.fillRect(0, 0, n, n);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, crop.x - edge, crop.y - edge, size, size, 0, 0, n, n);
  $('pfZoom').value = zoom;
  $('pfZoom').style.setProperty('--played', (zoom - 100) / 3 + '%');
  $('pfZoomVal').value = zoom + ' %';
}
function startCrop(state) {
  crop = { ...state };
  showCrop(true);
  drawCrop();
  cropCanvas.focus({ preventScroll: true });
}
async function loadPhoto(file) {
  const ticket = ++photoRead;
  $('pfPhotoErr').hidden = true;
  $('pfSave').disabled = false;
  if (file && (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 12 * 1024 * 1024)) {
    photoError('Elige una foto JPG, PNG o WebP de hasta 12 MB.');
    return;
  }
  const image = new Image();
  const src = file ? URL.createObjectURL(file) : PF.photo;
  $('pfSave').disabled = true;
  try {
    image.src = src;
    await image.decode();
    if (ticket !== photoRead) return;
    startCrop({ image, x: image.naturalWidth / 2, y: image.naturalHeight / 2, zoom: 100 });
  } catch (e) {
    if (ticket === photoRead) photoError('No se pudo abrir la imagen. Prueba con otra foto.');
  } finally {
    if (file) URL.revokeObjectURL(src);
    if (ticket === photoRead) $('pfSave').disabled = false;
  }
}
on('pfUpload', 'click', () => $('pfFile').click());
on('pfPortrait', 'click', () => $('pfFile').click());
on('pfFile', 'change', e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) loadPhoto(file);
});
on('pfDrop', 'dragover', e => { e.preventDefault(); $('pfDrop').classList.add('dragging'); });
on('pfDrop', 'dragleave', e => { if (!$('pfDrop').contains(e.relatedTarget)) $('pfDrop').classList.remove('dragging'); });
on('pfDrop', 'drop', e => {
  e.preventDefault();
  $('pfDrop').classList.remove('dragging');
  if (e.dataTransfer.files.length) loadPhoto(e.dataTransfer.files[0]);
});
on('pfRemove', 'click', () => {
  resetPhotoEditor();
  PF.photo = '';
  $('pfPhotoErr').hidden = true;
  renderPfPreview();
  $('pfUpload').focus();
});
on('pfAdjust', 'click', () => lastCrop ? startCrop(lastCrop) : loadPhoto());
on('pfZoom', 'input', e => { crop.zoom = e.target.valueAsNumber; drawCrop(); });
on('pfCenter', 'click', () => {
  crop.zoom = 100;
  crop.x = crop.image.naturalWidth / 2;
  crop.y = crop.image.naturalHeight / 2;
  drawCrop();
});
on('pfCanvas', 'pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return;
  cropCanvas.setPointerCapture(e.pointerId);
  cropDrag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
on('pfCanvas', 'pointermove', e => {
  if (!crop || cropDrag?.id !== e.pointerId) return;
  const scale = crop.size / cropCanvas.getBoundingClientRect().width;
  crop.x += (cropDrag.x - e.clientX) * scale;
  crop.y += (cropDrag.y - e.clientY) * scale;
  cropDrag.x = e.clientX; cropDrag.y = e.clientY;
  drawCrop();
});
on('pfCanvas', 'lostpointercapture', () => { cropDrag = null; });
on('pfCanvas', 'keydown', e => {
  const delta = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!delta) return;
  e.preventDefault();
  const step = crop.size / (e.shiftKey ? 10 : 100);
  crop.x += delta[0] * step; crop.y += delta[1] * step;
  drawCrop();
});
on('pfBack', 'click', cancelCrop);
on('pfUse', 'click', () => {
  const thumb = document.createElement('canvas');
  thumb.width = thumb.height = 192;
  const ctx = thumb.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(cropCanvas, 0, 0, thumb.width, thumb.height);
  let photo;
  for (const quality of [.91, .82, .69, .5, .32]) {
    photo = profilePhoto(thumb.toDataURL('image/jpeg', quality));
    if (photo) break;
  }
  if (!photo) {
    cancelCrop();
    photoError('No se pudo preparar la miniatura. Elige otra imagen.');
    return;
  }
  PF.photo = photo;
  lastCrop = crop;
  $('pfPhotoErr').hidden = true;
  renderPfPreview();
  cancelCrop();
});
