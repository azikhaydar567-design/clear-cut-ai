import { removeBackground } from 'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm';

// ============================================================================
// STATE MANAGEMENT
// ============================================================================
const state = {
  items: [], // { id, name, originalFile, originalImg, cutoutImg, status, error, settings }
  activeId: null,
  viewMode: 'result', // 'result' | 'compare' | 'original'
  cloudApiAvailable: false,
  isCropping: false,
  cropRect: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, // normalized 0..1
  cropAspect: 'free',
  lockAspect: true,
  exportFormat: 'png',
  jpgQuality: 0.92
};

// Default per-image editing settings
function createDefaultSettings(width, height) {
  return {
    bgType: 'transparent', // 'transparent' | 'color' | 'gradient' | 'image'
    bgColor: '#ffffff',
    bgGradient: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
    bgImage: null,
    bgBlur: 0,
    shadow: 0,
    objectScale: 100,
    crop: null, // { sx, sy, sw, sh } in pixels
    targetWidth: width,
    targetHeight: height
  };
}

// ============================================================================
// DOM ELEMENTS
// ============================================================================
const el = {
  uploadSection: document.getElementById('uploadSection'),
  studioSection: document.getElementById('studioSection'),
  dropZone: document.getElementById('dropZone'),
  fileInput: document.getElementById('fileInput'),
  selectFilesBtn: document.getElementById('selectFilesBtn'),
  addMoreBtnHeader: document.getElementById('addMoreBtnHeader'),
  aiEngineText: document.getElementById('aiEngineText'),

  // Batch bar
  batchQueueList: document.getElementById('batchQueueList'),
  addBatchBtn: document.getElementById('addBatchBtn'),
  downloadAllBtn: document.getElementById('downloadAllBtn'),
  readyCount: document.getElementById('readyCount'),
  clearAllBtn: document.getElementById('clearAllBtn'),

  // Viewport
  modeResultBtn: document.getElementById('modeResultBtn'),
  modeCompareBtn: document.getElementById('modeCompareBtn'),
  modeOriginalBtn: document.getElementById('modeOriginalBtn'),
  imageDimensionsBadge: document.getElementById('imageDimensionsBadge'),
  processingBadge: document.getElementById('processingBadge'),
  aiLoaderOverlay: document.getElementById('aiLoaderOverlay'),
  loaderTitle: document.getElementById('loaderTitle'),
  loaderSubtitle: document.getElementById('loaderSubtitle'),
  loaderProgressBar: document.getElementById('loaderProgressBar'),

  previewContainer: document.getElementById('previewContainer'),
  mainCanvas: document.getElementById('mainCanvas'),
  beforeCanvas: document.getElementById('beforeCanvas'),
  compareOverlay: document.getElementById('compareOverlay'),
  beforeClip: document.getElementById('beforeClip'),
  compareSliderLine: document.getElementById('compareSliderLine'),

  // Crop
  cropOverlay: document.getElementById('cropOverlay'),
  cropBox: document.getElementById('cropBox'),
  toggleCropBtn: document.getElementById('toggleCropBtn'),
  cropActionsGroup: document.getElementById('cropActionsGroup'),
  applyCropBtn: document.getElementById('applyCropBtn'),
  cancelCropBtn: document.getElementById('cancelCropBtn'),

  // Background controls
  bgColorControls: document.getElementById('bgColorControls'),
  bgGradientControls: document.getElementById('bgGradientControls'),
  bgImageControls: document.getElementById('bgImageControls'),
  customColorInput: document.getElementById('customColorInput'),
  bgImageInput: document.getElementById('bgImageInput'),
  uploadBgImgBtn: document.getElementById('uploadBgImgBtn'),
  bgBlurRange: document.getElementById('bgBlurRange'),
  bgBlurVal: document.getElementById('bgBlurVal'),
  shadowRange: document.getElementById('shadowRange'),
  shadowVal: document.getElementById('shadowVal'),
  scaleObjRange: document.getElementById('scaleObjRange'),
  scaleObjVal: document.getElementById('scaleObjVal'),

  // Resize controls
  resizeWidth: document.getElementById('resizeWidth'),
  resizeHeight: document.getElementById('resizeHeight'),
  lockAspectBtn: document.getElementById('lockAspectBtn'),
  applyResizeBtn: document.getElementById('applyResizeBtn'),
  resetTransformBtn: document.getElementById('resetTransformBtn'),

  // Export controls
  formatPngCard: document.getElementById('formatPngCard'),
  formatJpgCard: document.getElementById('formatJpgCard'),
  jpgQualityGroup: document.getElementById('jpgQualityGroup'),
  jpgQualityRange: document.getElementById('jpgQualityRange'),
  jpgQualityVal: document.getElementById('jpgQualityVal'),
  downloadSingleBtn: document.getElementById('downloadSingleBtn'),
  exportFileNamePreview: document.getElementById('exportFileNamePreview'),
  toastContainer: document.getElementById('toastContainer')
};

// ============================================================================
// INITIALIZATION & BACKEND HEALTH CHECK
// ============================================================================
async function init() {
  try {
    const res = await fetch('/api/status');
    if (res.ok) {
      const data = await res.json();
      state.cloudApiAvailable = Boolean(data.cloudApiConfigured);
      el.aiEngineText.textContent = state.cloudApiAvailable
        ? 'Hybrid Cloud + Neural AI Tayyor'
        : 'Client Neural AI (WebAssembly) Tayyor';
    }
  } catch {
    el.aiEngineText.textContent = 'Client Neural AI Tayyor';
  }

  bindEvents();
}

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  el.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 250);
  }, 3400);
}

// ============================================================================
// FILE INGESTION & REAL AI BACKGROUND REMOVAL
// ============================================================================
function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = url;
  });
}

async function handleFiles(fileList) {
  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  const files = Array.from(fileList).filter((f) => validTypes.includes(f.type));

  if (files.length === 0) {
    showToast('Iltimos, faqat PNG, JPG yoki WebP formatidagi rasmlarni yuklang.', 'error');
    return;
  }

  // Switch to Studio View
  el.uploadSection.classList.add('hidden');
  el.studioSection.classList.remove('hidden');
  el.addMoreBtnHeader.classList.remove('hidden');

  const newItems = [];
  for (const file of files) {
    try {
      const originalImg = await loadImageFromBlob(file);
      const id = 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const item = {
        id,
        name: file.name.replace(/\.[^/.]+$/, ''),
        originalFile: file,
        originalImg,
        cutoutImg: null,
        status: 'queued', // 'queued' | 'processing' | 'done' | 'error'
        progress: 0,
        settings: createDefaultSettings(originalImg.naturalWidth, originalImg.naturalHeight)
      };
      state.items.push(item);
      newItems.push(item);
    } catch (err) {
      showToast(`${file.name} rasmini o‘qishda xatolik.`, 'error');
    }
  }

  if (!state.activeId && newItems.length > 0) {
    selectItem(newItems[0].id);
  } else {
    renderBatchQueue();
  }

  // Process queue sequentially so browser memory stays clean
  for (const item of newItems) {
    await processItemWithAI(item);
  }
}

async function processItemWithAI(item) {
  item.status = 'processing';
  item.progress = 15;
  updateUIState();

  try {
    let resultBlob = null;

    // 1. Try secure backend proxy if configured
    if (state.cloudApiAvailable) {
      try {
        updateLoaderProgress(item.id, 35, 'Server AI orqali qayta ishlanmoqda...');
        const formData = new FormData();
        formData.append('image', item.originalFile);
        const resp = await fetch('/api/remove-bg', { method: 'POST', body: formData });
        if (resp.ok) {
          resultBlob = await resp.blob();
        }
      } catch {
        // Fallback smoothly to local neural network
      }
    }

    // 2. Real Neural Network Segmentation in Browser (@imgly/background-removal)
    if (!resultBlob) {
      updateLoaderProgress(item.id, 25, 'AI neyron tarmoq obyektni ajratmoqda...');
      resultBlob = await removeBackground(item.originalFile, {
        progress: (key, current, total) => {
          if (total > 0) {
            const pct = Math.min(95, Math.round((current / total) * 100));
            const label = key.includes('fetch')
              ? 'AI model yuklanmoqda (birinchi marta keshlanadi)...'
              : 'Obyekt qirralari aniqlanmoqda...';
            updateLoaderProgress(item.id, pct, label);
          }
        }
      });
    }

    const cutoutImg = await loadImageFromBlob(resultBlob);
    item.cutoutImg = cutoutImg;
    item.status = 'done';
    item.progress = 100;

    if (state.activeId === item.id) {
      renderCanvas();
    }
    updateUIState();
    showToast(`"${item.name}" tayyor!`, 'success');
  } catch (err) {
    console.error('AI Segmentation Error:', err);
    item.status = 'error';
    updateUIState();
    showToast(`"${item.name}" ni qayta ishlashda xatolik: ${err.message}`, 'error');
  }
}

function updateLoaderProgress(itemId, percent, subtitle) {
  const item = state.items.find((i) => i.id === itemId);
  if (item) item.progress = percent;
  if (state.activeId === itemId) {
    el.loaderProgressBar.style.width = `${percent}%`;
    if (subtitle) el.loaderSubtitle.textContent = subtitle;
  }
}

// ============================================================================
// BATCH QUEUE & ITEM SELECTION
// ============================================================================
function getActiveItem() {
  return state.items.find((i) => i.id === state.activeId) || null;
}

function selectItem(id) {
  state.activeId = id;
  exitCropMode();
  const item = getActiveItem();
  if (!item) return;

  syncControlsWithItem(item);
  updateUIState();
  renderCanvas();
}

function removeItem(id, e) {
  if (e) e.stopPropagation();
  const idx = state.items.findIndex((i) => i.id === id);
  if (idx === -1) return;

  state.items.splice(idx, 1);
  if (state.items.length === 0) {
    state.activeId = null;
    el.studioSection.classList.add('hidden');
    el.addMoreBtnHeader.classList.add('hidden');
    el.uploadSection.classList.remove('hidden');
    return;
  }

  if (state.activeId === id) {
    const nextItem = state.items[Math.min(idx, state.items.length - 1)];
    selectItem(nextItem.id);
  } else {
    updateUIState();
  }
}

function renderBatchQueue() {
  el.batchQueueList.innerHTML = '';
  let doneCount = 0;

  state.items.forEach((item) => {
    if (item.status === 'done') doneCount++;

    const thumb = document.createElement('div');
    thumb.className = `batch-thumb ${item.id === state.activeId ? 'active' : ''}`;
    thumb.title = item.name;
    thumb.onclick = () => selectItem(item.id);

    const img = document.createElement('img');
    img.src = item.cutoutImg ? item.cutoutImg.src : item.originalImg.src;
    thumb.appendChild(img);

    const statusBadge = document.createElement('span');
    statusBadge.className = 'thumb-status';
    if (item.status === 'done') statusBadge.textContent = '✓';
    else if (item.status === 'processing') statusBadge.textContent = '⏳';
    else if (item.status === 'error') statusBadge.textContent = '!';
    else statusBadge.textContent = '•';
    thumb.appendChild(statusBadge);

    const removeBtn = document.createElement('button');
    removeBtn.className = 'thumb-remove';
    removeBtn.innerHTML = '✕';
    removeBtn.title = 'O‘chirish';
    removeBtn.onclick = (e) => removeItem(item.id, e);
    thumb.appendChild(removeBtn);

    el.batchQueueList.appendChild(thumb);
  });

  el.readyCount.textContent = doneCount;
  el.downloadAllBtn.disabled = doneCount === 0;
}

function updateUIState() {
  renderBatchQueue();
  const item = getActiveItem();
  if (!item) return;

  const isProcessing = item.status === 'processing' || item.status === 'queued';
  el.aiLoaderOverlay.classList.toggle('hidden', !isProcessing);
  el.processingBadge.classList.toggle('hidden', !isProcessing);

  if (isProcessing) {
    el.loaderTitle.textContent =
      item.status === 'queued' ? 'Navbat kutilmoqda...' : 'AI obyektni fondan ajratmoqda...';
    el.loaderProgressBar.style.width = `${item.progress || 15}%`;
  }

  el.imageDimensionsBadge.textContent = `${item.settings.targetWidth} × ${item.settings.targetHeight} px`;
  updateExportFileNamePreview();
}

function syncControlsWithItem(item) {
  const s = item.settings;

  // Background type buttons
  document.querySelectorAll('.bg-type-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bgtype === s.bgType);
  });
  el.bgColorControls.classList.toggle('hidden', s.bgType !== 'color');
  el.bgGradientControls.classList.toggle('hidden', s.bgType !== 'gradient');
  el.bgImageControls.classList.toggle('hidden', s.bgType !== 'image');

  el.bgBlurRange.value = s.bgBlur;
  el.bgBlurVal.textContent = s.bgBlur;

  el.shadowRange.value = s.shadow;
  el.shadowVal.textContent = s.shadow;

  el.scaleObjRange.value = s.objectScale;
  el.scaleObjVal.textContent = s.objectScale;

  el.resizeWidth.value = s.targetWidth;
  el.resizeHeight.value = s.targetHeight;
}

// ============================================================================
// CANVAS RENDERING ENGINE (TRANSPARENT, SOLID, GRADIENT, IMAGE, CROP, RESIZE)
// ============================================================================
function renderCompositionToCanvas(targetCanvas, item, options = { forceOriginal: false, forceTransparent: false }) {
  const s = item.settings;
  const origW = item.originalImg.naturalWidth;
  const origH = item.originalImg.naturalHeight;

  // Determine source crop box
  const crop = s.crop || { sx: 0, sy: 0, sw: origW, sh: origH };

  // Target output dimensions
  const outW = Math.max(1, Math.round(s.targetWidth));
  const outH = Math.max(1, Math.round(s.targetHeight));

  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, outW, outH);

  // If rendering Original image (for comparison or original view)
  if (options.forceOriginal || !item.cutoutImg) {
    ctx.drawImage(item.originalImg, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, outW, outH);
    return;
  }

  // 1. Draw Background Layer (unless forceTransparent)
  if (!options.forceTransparent) {
    if (s.bgType === 'color') {
      ctx.fillStyle = s.bgColor;
      ctx.fillRect(0, 0, outW, outH);
    } else if (s.bgType === 'gradient') {
      const grad = parseCssGradient(ctx, s.bgGradient, outW, outH);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    } else if (s.bgType === 'image' && s.bgImage) {
      ctx.save();
      if (s.bgBlur > 0) {
        ctx.filter = `blur(${s.bgBlur}px)`;
      }
      // Cover fit background image
      const bgW = s.bgImage.naturalWidth || s.bgImage.width;
      const bgH = s.bgImage.naturalHeight || s.bgImage.height;
      const scale = Math.max(outW / bgW, outH / bgH);
      const drawW = bgW * scale;
      const drawH = bgH * scale;
      const offsetX = (outW - drawW) / 2;
      const offsetY = (outH - drawH) / 2;
      // Expand slightly when blurred to avoid white edges
      const pad = s.bgBlur * 2;
      ctx.drawImage(s.bgImage, offsetX - pad, offsetY - pad, drawW + pad * 2, drawH + pad * 2);
      ctx.restore();
    }
  }

  // 2. Draw Cutout Foreground Object with optional scale & drop shadow
  ctx.save();
  if (s.shadow > 0) {
    const blurRadius = Math.round((s.shadow / 100) * 35);
    const offsetY = Math.round((s.shadow / 100) * 14);
    ctx.shadowColor = `rgba(0, 0, 0, ${Math.min(0.65, s.shadow / 120)})`;
    ctx.shadowBlur = blurRadius;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY;
  }

  const objScale = s.objectScale / 100;
  const fgW = outW * objScale;
  const fgH = outH * objScale;
  const fgX = (outW - fgW) / 2;
  const fgY = (outH - fgH) / 2;

  ctx.drawImage(item.cutoutImg, crop.sx, crop.sy, crop.sw, crop.sh, fgX, fgY, fgW, fgH);
  ctx.restore();
}

function parseCssGradient(ctx, cssGrad, w, h) {
  // Extracts hex colors from linear-gradient string
  const hexMatches = cssGrad.match(/#[0-9a-fA-F]{6}/g) || ['#6366f1', '#a855f7'];
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, hexMatches[0]);
  grad.addColorStop(1, hexMatches[1] || hexMatches[0]);
  return grad;
}

function renderCanvas() {
  const item = getActiveItem();
  if (!item) return;

  if (state.viewMode === 'original') {
    el.compareOverlay.classList.add('hidden');
    renderCompositionToCanvas(el.mainCanvas, item, { forceOriginal: true });
  } else if (state.viewMode === 'compare') {
    renderCompositionToCanvas(el.mainCanvas, item, { forceOriginal: false });
    renderCompositionToCanvas(el.beforeCanvas, item, { forceOriginal: true });
    el.compareOverlay.classList.remove('hidden');
  } else {
    el.compareOverlay.classList.add('hidden');
    renderCompositionToCanvas(el.mainCanvas, item, { forceOriginal: false });
  }

  el.imageDimensionsBadge.textContent = `${item.settings.targetWidth} × ${item.settings.targetHeight} px`;
}

// ============================================================================
// PRESET PROCEDURAL STUDIO BACKGROUNDS
// ============================================================================
function generatePresetBackground(presetName) {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1200;
  const ctx = c.getContext('2d');

  if (presetName === 'studio-soft') {
    const g = ctx.createRadialGradient(800, 500, 100, 800, 600, 1000);
    g.addColorStop(0, '#f8fafc');
    g.addColorStop(0.6, '#cbd5e1');
    g.addColorStop(1, '#64748b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1600, 1200);
  } else if (presetName === 'abstract-mesh') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1600, 1200);
    const blobs = [
      { x: 350, y: 300, r: 520, color: 'rgba(99, 102, 241, 0.75)' },
      { x: 1250, y: 350, r: 480, color: 'rgba(236, 72, 153, 0.65)' },
      { x: 800, y: 950, r: 580, color: 'rgba(14, 165, 233, 0.65)' }
    ];
    blobs.forEach((b) => {
      const g = ctx.createRadialGradient(b.x, b.y, 10, b.x, b.y, b.r);
      g.addColorStop(0, b.color);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1600, 1200);
    });
  } else if (presetName === 'warm-sunset') {
    const g = ctx.createLinearGradient(0, 0, 1600, 1200);
    g.addColorStop(0, '#ffedd5');
    g.addColorStop(0.45, '#fb923c');
    g.addColorStop(1, '#9a3412');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1600, 1200);
  } else if (presetName === 'cyber-grid') {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 1600, 1200);
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.28)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 1600; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1200);
      ctx.stroke();
    }
    for (let y = 0; y <= 1200; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1600, y);
      ctx.stroke();
    }
  }
  return c;
}

// ============================================================================
// CROP INTERACTION
// ============================================================================
function enterCropMode() {
  const item = getActiveItem();
  if (!item) return;

  // Switch to result mode first
  setViewMode('result');
  state.isCropping = true;
  state.cropRect = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  el.cropOverlay.classList.remove('hidden');
  el.cropActionsGroup.classList.remove('hidden');
  el.toggleCropBtn.classList.add('hidden');
  updateCropBoxDOM();
}

function exitCropMode() {
  state.isCropping = false;
  el.cropOverlay.classList.add('hidden');
  el.cropActionsGroup.classList.add('hidden');
  el.toggleCropBtn.classList.remove('hidden');
}

function updateCropBoxDOM() {
  const { x, y, w, h } = state.cropRect;
  el.cropBox.style.left = `${x * 100}%`;
  el.cropBox.style.top = `${y * 100}%`;
  el.cropBox.style.width = `${w * 100}%`;
  el.cropBox.style.height = `${h * 100}%`;
}

function applyCropToActiveItem() {
  const item = getActiveItem();
  if (!item) return;

  const origW = item.originalImg.naturalWidth;
  const origH = item.originalImg.naturalHeight;
  const baseCrop = item.settings.crop || { sx: 0, sy: 0, sw: origW, sh: origH };

  const newCrop = {
    sx: Math.round(baseCrop.sx + state.cropRect.x * baseCrop.sw),
    sy: Math.round(baseCrop.sy + state.cropRect.y * baseCrop.sh),
    sw: Math.max(20, Math.round(state.cropRect.w * baseCrop.sw)),
    sh: Math.max(20, Math.round(state.cropRect.h * baseCrop.sh))
  };

  item.settings.crop = newCrop;
  item.settings.targetWidth = newCrop.sw;
  item.settings.targetHeight = newCrop.sh;
  el.resizeWidth.value = newCrop.sw;
  el.resizeHeight.value = newCrop.sh;

  exitCropMode();
  renderCanvas();
  showToast('Rasm muvaffaqiyatli kesildi!', 'success');
}

// ============================================================================
// DOWNLOAD & EXPORT ENGINE
// ============================================================================
function updateExportFileNamePreview() {
  const item = getActiveItem();
  const baseName = item ? item.name : 'clearcut-result';
  const ext = state.exportFormat === 'jpeg' ? 'jpg' : 'png';
  el.exportFileNamePreview.textContent = `${baseName}-clearcut.${ext}`;
}

function exportItemToBlob(item, format = state.exportFormat, quality = state.jpgQuality) {
  return new Promise((resolve) => {
    const exportCanvas = document.createElement('canvas');
    renderCompositionToCanvas(exportCanvas, item);

    // If exporting as JPEG and background was transparent, composite onto white background
    if (format === 'jpeg' && item.settings.bgType === 'transparent') {
      const jpgCanvas = document.createElement('canvas');
      jpgCanvas.width = exportCanvas.width;
      jpgCanvas.height = exportCanvas.height;
      const ctx = jpgCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, jpgCanvas.width, jpgCanvas.height);
      ctx.drawImage(exportCanvas, 0, 0);
      jpgCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    } else {
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      exportCanvas.toBlob((blob) => resolve(blob), mime, quality);
    }
  });
}

async function downloadSingleItem(item) {
  if (!item || item.status !== 'done') {
    showToast('Rasm hali tayyor emas.', 'error');
    return;
  }
  const blob = await exportItemToBlob(item);
  const ext = state.exportFormat === 'jpeg' ? 'jpg' : 'png';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${item.name}-clearcut.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Rasm yuklab olindi!', 'success');
}

async function downloadAllDoneItems() {
  const readyItems = state.items.filter((i) => i.status === 'done');
  if (readyItems.length === 0) return;

  showToast(`${readyItems.length} ta rasm yuklab olinmoqda...`, 'info');
  for (let i = 0; i < readyItems.length; i++) {
    await downloadSingleItem(readyItems[i]);
    await new Promise((r) => setTimeout(r, 250));
  }
}

// ============================================================================
// VIEW MODES & EVENT BINDINGS
// ============================================================================
function setViewMode(mode) {
  state.viewMode = mode;
  el.modeResultBtn.classList.toggle('active', mode === 'result');
  el.modeCompareBtn.classList.toggle('active', mode === 'compare');
  el.modeOriginalBtn.classList.toggle('active', mode === 'original');
  renderCanvas();
}

function bindEvents() {
  // File upload triggers
  el.selectFilesBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    el.fileInput.click();
  });
  el.dropZone.addEventListener('click', () => el.fileInput.click());
  el.addMoreBtnHeader.addEventListener('click', () => el.fileInput.click());
  el.addBatchBtn.addEventListener('click', () => el.fileInput.click());

  el.fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFiles(e.target.files);
      el.fileInput.value = '';
    }
  });

  // Drag & Drop
  ['dragenter', 'dragover'].forEach((evt) => {
    el.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropZone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    el.dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('drag-over');
    });
  });

  el.dropZone.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  });

  // Global drag & drop on studio
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    if (!el.studioSection.classList.contains('hidden') && e.dataTransfer?.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  });

  // Paste image from clipboard (Ctrl+V)
  window.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      handleFiles(files);
    }
  });

  // View Mode Buttons
  el.modeResultBtn.addEventListener('click', () => setViewMode('result'));
  el.modeCompareBtn.addEventListener('click', () => setViewMode('compare'));
  el.modeOriginalBtn.addEventListener('click', () => setViewMode('original'));

  // Before/After Comparison Slider Drag
  let draggingCompare = false;
  const updateComparePosition = (clientX) => {
    const rect = el.compareOverlay.getBoundingClientRect();
    let ratio = (clientX - rect.left) / rect.width;
    ratio = Math.max(0.02, Math.min(0.98, ratio));
    const pct = ratio * 100;
    el.beforeClip.style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    el.compareSliderLine.style.left = `${pct}%`;
  };

  el.compareOverlay.addEventListener('mousedown', (e) => {
    draggingCompare = true;
    updateComparePosition(e.clientX);
  });
  window.addEventListener('mousemove', (e) => {
    if (draggingCompare) updateComparePosition(e.clientX);
  });
  window.addEventListener('mouseup', () => {
    draggingCompare = false;
  });
  el.compareOverlay.addEventListener('touchmove', (e) => {
    if (e.touches[0]) updateComparePosition(e.touches[0].clientX);
  }, { passive: true });

  // Inspector Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Background Type Selection
  document.querySelectorAll('.bg-type-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getActiveItem();
      if (!item) return;
      item.settings.bgType = btn.dataset.bgtype;
      syncControlsWithItem(item);
      if (state.viewMode === 'original') setViewMode('result');
      else renderCanvas();
    });
  });

  // Solid Color Swatches
  document.querySelectorAll('.swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getActiveItem();
      if (!item) return;
      document.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      item.settings.bgColor = btn.dataset.color;
      renderCanvas();
    });
  });

  el.customColorInput.addEventListener('input', (e) => {
    const item = getActiveItem();
    if (!item) return;
    document.querySelectorAll('.swatch-btn').forEach((b) => b.classList.remove('active'));
    item.settings.bgColor = e.target.value;
    renderCanvas();
  });

  // Gradient Presets
  document.querySelectorAll('.grad-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getActiveItem();
      if (!item) return;
      document.querySelectorAll('.grad-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      item.settings.bgGradient = btn.dataset.grad;
      renderCanvas();
    });
  });

  // Custom Background Image Upload
  el.uploadBgImgBtn.addEventListener('click', () => el.bgImageInput.click());
  el.bgImageInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    const item = getActiveItem();
    if (!file || !item) return;
    try {
      const bgImg = await loadImageFromBlob(file);
      item.settings.bgImage = bgImg;
      renderCanvas();
      showToast('Yangi fon rasmi qo‘llandi!', 'success');
    } catch {
      showToast('Fon rasmini yuklashda xatolik.', 'error');
    }
  });

  // Preset Procedural Studio Backgrounds
  document.querySelectorAll('.preset-bg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = getActiveItem();
      if (!item) return;
      item.settings.bgImage = generatePresetBackground(btn.dataset.preset);
      renderCanvas();
    });
  });

  // Sliders (Blur, Shadow, Object Scale)
  el.bgBlurRange.addEventListener('input', (e) => {
    const item = getActiveItem();
    if (!item) return;
    item.settings.bgBlur = Number(e.target.value);
    el.bgBlurVal.textContent = e.target.value;
    renderCanvas();
  });

  el.shadowRange.addEventListener('input', (e) => {
    const item = getActiveItem();
    if (!item) return;
    item.settings.shadow = Number(e.target.value);
    el.shadowVal.textContent = e.target.value;
    renderCanvas();
  });

  el.scaleObjRange.addEventListener('input', (e) => {
    const item = getActiveItem();
    if (!item) return;
    item.settings.objectScale = Number(e.target.value);
    el.scaleObjVal.textContent = e.target.value;
    renderCanvas();
  });

  // Crop Controls
  el.toggleCropBtn.addEventListener('click', enterCropMode);
  el.cancelCropBtn.addEventListener('click', exitCropMode);
  el.applyCropBtn.addEventListener('click', applyCropToActiveItem);

  document.querySelectorAll('.ratio-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ratio-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.cropAspect = btn.dataset.ratio;

      const stageRect = el.cropOverlay.getBoundingClientRect();
      if (state.cropAspect !== 'free' && stageRect.width > 0 && stageRect.height > 0) {
        const [rw, rh] = state.cropAspect.split(':').map(Number);
        const targetRatio = rw / rh;
        const containerRatio = stageRect.width / stageRect.height;
        let w = 0.7;
        let h = (w * containerRatio) / targetRatio;
        if (h > 0.85) {
          h = 0.85;
          w = (h * targetRatio) / containerRatio;
        }
        state.cropRect = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
        updateCropBoxDOM();
      }
    });
  });

  // Interactive Crop Box Dragging & Resizing
  let cropDragMode = null;
  let cropStartMouse = { x: 0, y: 0 };
  let cropStartRect = { x: 0, y: 0, w: 0, h: 0 };

  el.cropBox.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    cropDragMode = e.target.dataset.dir || 'move';
    cropStartMouse = { x: e.clientX, y: e.clientY };
    cropStartRect = { ...state.cropRect };
  });

  window.addEventListener('mousemove', (e) => {
    if (!cropDragMode || !state.isCropping) return;
    const bounds = el.cropOverlay.getBoundingClientRect();
    const dx = (e.clientX - cropStartMouse.x) / bounds.width;
    const dy = (e.clientY - cropStartMouse.y) / bounds.height;

    let { x, y, w, h } = cropStartRect;
    if (cropDragMode === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      if (cropDragMode.includes('e')) w = Math.max(0.1, Math.min(1 - x, w + dx));
      if (cropDragMode.includes('s')) h = Math.max(0.1, Math.min(1 - y, h + dy));
      if (cropDragMode.includes('w')) {
        const newX = Math.max(0, Math.min(x + w - 0.1, x + dx));
        w += x - newX;
        x = newX;
      }
      if (cropDragMode.includes('n')) {
        const newY = Math.max(0, Math.min(y + h - 0.1, y + dy));
        h += y - newY;
        y = newY;
      }
    }
    state.cropRect = { x, y, w, h };
    updateCropBoxDOM();
  });

  window.addEventListener('mouseup', () => {
    cropDragMode = null;
  });

  // Resize Controls
  el.lockAspectBtn.addEventListener('click', () => {
    state.lockAspect = !state.lockAspect;
    el.lockAspectBtn.classList.toggle('active', state.lockAspect);
  });

  el.resizeWidth.addEventListener('input', () => {
    const item = getActiveItem();
    if (!item || !state.lockAspect) return;
    const ratio = item.settings.targetHeight / item.settings.targetWidth;
    const w = Number(el.resizeWidth.value);
    if (w > 0) el.resizeHeight.value = Math.round(w * ratio);
  });

  el.resizeHeight.addEventListener('input', () => {
    const item = getActiveItem();
    if (!item || !state.lockAspect) return;
    const ratio = item.settings.targetWidth / item.settings.targetHeight;
    const h = Number(el.resizeHeight.value);
    if (h > 0) el.resizeWidth.value = Math.round(h * ratio);
  });

  document.querySelectorAll('.size-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      el.resizeWidth.value = chip.dataset.w;
      el.resizeHeight.value = chip.dataset.h;
    });
  });

  el.applyResizeBtn.addEventListener('click', () => {
    const item = getActiveItem();
    if (!item) return;
    const w = Math.max(32, Math.min(8000, Number(el.resizeWidth.value) || item.settings.targetWidth));
    const h = Math.max(32, Math.min(8000, Number(el.resizeHeight.value) || item.settings.targetHeight));
    item.settings.targetWidth = w;
    item.settings.targetHeight = h;
    renderCanvas();
    showToast(`O‘lcham ${w}×${h} px ga o‘zgartirildi.`, 'success');
  });

  el.resetTransformBtn.addEventListener('click', () => {
    const item = getActiveItem();
    if (!item) return;
    item.settings.crop = null;
    item.settings.targetWidth = item.originalImg.naturalWidth;
    item.settings.targetHeight = item.originalImg.naturalHeight;
    el.resizeWidth.value = item.settings.targetWidth;
    el.resizeHeight.value = item.settings.targetHeight;
    exitCropMode();
    renderCanvas();
    showToast('Asl o‘lcham qayta tiklandi.', 'info');
  });

  // Export Controls
  document.querySelectorAll('input[name="exportFormat"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      state.exportFormat = e.target.value;
      el.formatPngCard.classList.toggle('active', state.exportFormat === 'png');
      el.formatJpgCard.classList.toggle('active', state.exportFormat === 'jpeg');
      el.jpgQualityGroup.classList.toggle('hidden', state.exportFormat !== 'jpeg');
      updateExportFileNamePreview();
    });
  });

  el.jpgQualityRange.addEventListener('input', (e) => {
    state.jpgQuality = Number(e.target.value) / 100;
    el.jpgQualityVal.textContent = e.target.value;
  });

  el.downloadSingleBtn.addEventListener('click', () => downloadSingleItem(getActiveItem()));
  el.downloadAllBtn.addEventListener('click', downloadAllDoneItems);

  el.clearAllBtn.addEventListener('click', () => {
    state.items = [];
    state.activeId = null;
    el.studioSection.classList.add('hidden');
    el.addMoreBtnHeader.classList.add('hidden');
    el.uploadSection.classList.remove('hidden');
  });
}

init();
