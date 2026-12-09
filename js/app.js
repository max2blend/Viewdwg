// Viewdwg main app: Canvas 2D renderer (cached base layer), touch/mouse pan & zoom,
// magnetic snap, distance dim, area measurement, Quicknote markup, PNG export/share, PWA.
import { aciToHex } from './encoding.js';
import {
  makeFileId,
  saveDrawing,
  updateDrawingMeta,
  listDrawingsMeta,
  getDrawing,
  togglePinDrawing,
  deleteDrawing,
} from './storage.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');

const BG_MAP = { black: '#05070c', gray: '#1e2430', white: '#ffffff' };
const STORAGE_KEY = 'viewdwg.settings.v1';
const DEFAULT_SETTINGS = {
  theme: 'black',
  enc: 'auto',
  unit: 'mm',
  snap: true,
  showText: true,
  libView: 'timeline', // 'timeline' | 'grid' | 'list'
  libSort: 'openedAt', // 'openedAt' | 'lastModified' | 'name' | 'size'
};

const settings = { ...DEFAULT_SETTINGS, ...safeParse(localStorage.getItem(STORAGE_KEY)) };
function safeParse(str) {
  try { return str ? JSON.parse(str) : {}; } catch { return {}; }
}
function saveSettings() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch {}
}

const state = {
  scene: null,
  layerOn: [],
  view: { s: 1, tx: 0, ty: 0 }, // screenX = wx * s + tx; screenY = -wy * s + ty
  W: 0,
  H: 0,
  dpr: 1,
  baseCanvas: document.createElement('canvas'),
  baseDirty: true,
  tool: null, // null | 'dim' | 'area' | 'note'
  dimStart: null,
  areaPts: [],
  hoverSnap: null,
  cursorWorld: null,
  overlays: [], // { kind: 'dim'|'area'|'note', ... }
  activeNote: null,
  workerReady: false,
  deferredInstall: null,
  currentFileId: null,
  libraryItems: [],
};

const baseCtx = state.baseCanvas.getContext('2d');

// ---------- Coordinate conversions ----------
function worldToScreen(wx, wy) {
  return [wx * state.view.s + state.view.tx, -wy * state.view.s + state.view.ty];
}
function screenToWorld(sx, sy) {
  return [(sx - state.view.tx) / state.view.s, -(sy - state.view.ty) / state.view.s];
}

// ---------- Unit formatting ----------
function formatLength(distUnits) {
  if (settings.unit === 'mm') {
    if (distUnits >= 1000) return `${distUnits.toFixed(0)} mm (${(distUnits / 1000).toFixed(2)} m)`;
    return `${distUnits.toFixed(1)} mm`;
  }
  if (settings.unit === 'cm') return `${distUnits.toFixed(1)} cm (${(distUnits / 100).toFixed(2)} m)`;
  return `${distUnits.toFixed(3)} m`;
}

function formatArea(areaUnitsSq) {
  if (settings.unit === 'mm') return `${(areaUnitsSq / 1e6).toFixed(3)} m²`;
  if (settings.unit === 'cm') return `${(areaUnitsSq / 1e4).toFixed(3)} m²`;
  return `${areaUnitsSq.toFixed(3)} m²`;
}

// ---------- Magnetic snap ----------
function findSnap(sx, sy) {
  if (!settings.snap || !state.scene?.snaps?.length) return null;
  const snaps = state.scene.snaps;
  const radiusPx = 18;
  const maxWorldDist = radiusPx / state.view.s;
  const maxD2 = maxWorldDist * maxWorldDist;
  const [wx, wy] = screenToWorld(sx, sy);

  let bestX = 0, bestY = 0, bestD2 = maxD2;
  let found = false;
  for (let i = 0; i < snaps.length; i += 2) {
    const dx = snaps[i] - wx;
    if (Math.abs(dx) > maxWorldDist) continue;
    const dy = snaps[i + 1] - wy;
    if (Math.abs(dy) > maxWorldDist) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestX = snaps[i];
      bestY = snaps[i + 1];
      found = true;
    }
  }
  return found ? { x: bestX, y: bestY } : null;
}

// ---------- Resize & Fit ----------
function resize() {
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.W = window.innerWidth;
  state.H = window.innerHeight;
  canvas.width = Math.round(state.W * state.dpr);
  canvas.height = Math.round(state.H * state.dpr);
  state.baseCanvas.width = canvas.width;
  state.baseCanvas.height = canvas.height;
  state.baseDirty = true;
  scheduleRender();
}

function fitToScreen() {
  if (!state.scene) return;
  const { minX, minY, maxX, maxY } = state.scene.bounds;
  const bw = Math.max(maxX - minX, 1e-6);
  const bh = Math.max(maxY - minY, 1e-6);
  const padX = 28;
  const padTop = 74;
  const padBot = 92;
  const availW = Math.max(state.W - padX * 2, 100);
  const availH = Math.max(state.H - padTop - padBot, 100);
  const s = Math.min(availW / bw, availH / bh);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  state.view.s = s;
  state.view.tx = state.W / 2 - cx * s;
  state.view.ty = padTop + availH / 2 + cy * s;
  state.baseDirty = true;
  scheduleRender();
}

// ---------- Base layer rendering (cached CAD geometry) ----------
function renderBaseLayer() {
  const bctx = baseCtx;
  const dpr = state.dpr;
  const isLight = settings.theme === 'white';
  bctx.setTransform(1, 0, 0, 1, 0, 0);
  bctx.fillStyle = BG_MAP[settings.theme] || BG_MAP.black;
  bctx.fillRect(0, 0, state.baseCanvas.width, state.baseCanvas.height);

  const scene = state.scene;
  if (!scene) {
    state.baseDirty = false;
    return;
  }

  bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { s, tx, ty } = state.view;
  const visMinX = (-40 - tx) / s;
  const visMaxX = (state.W + 40 - tx) / s;
  const visMinY = (ty - (state.H + 40)) / s;
  const visMaxY = (ty + 40) / s;

  // 1. Solid fills (HATCH / SOLID)
  bctx.globalAlpha = 0.32;
  for (const f of scene.fills) {
    if (!state.layerOn[f.layer]) continue;
    const pts = f.pts;
    if (pts.length < 6) continue;
    bctx.fillStyle = aciToHex(f.color, isLight);
    bctx.beginPath();
    bctx.moveTo(pts[0] * s + tx, -pts[1] * s + ty);
    for (let i = 2; i < pts.length; i += 2) {
      bctx.lineTo(pts[i] * s + tx, -pts[i + 1] * s + ty);
    }
    bctx.closePath();
    bctx.fill();
  }
  bctx.globalAlpha = 1;

  // 2. Batched line strokes
  bctx.lineWidth = 1.1;
  bctx.lineCap = 'round';
  const dashes = [[], [6, 4], [10, 4, 2, 4], [2, 4]];

  for (const batch of scene.strokes) {
    if (!state.layerOn[batch.layer]) continue;
    const pts = batch.pts;
    if (!pts.length) continue;
    bctx.strokeStyle = aciToHex(batch.color, isLight);
    bctx.setLineDash(dashes[batch.dash] || dashes[0]);
    bctx.beginPath();
    let drawn = 0;
    for (let i = 0; i < pts.length; i += 4) {
      const x1 = pts[i], y1 = pts[i + 1], x2 = pts[i + 2], y2 = pts[i + 3];
      // Fast AABB viewport cull
      if ((x1 < visMinX && x2 < visMinX) || (x1 > visMaxX && x2 > visMaxX) ||
          (y1 < visMinY && y2 < visMinY) || (y1 > visMaxY && y2 > visMaxY)) {
        continue;
      }
      bctx.moveTo(x1 * s + tx, -y1 * s + ty);
      bctx.lineTo(x2 * s + tx, -y2 * s + ty);
      drawn++;
    }
    if (drawn > 0) bctx.stroke();
  }
  bctx.setLineDash([]);

  // 3. Text & MText
  if (settings.showText && scene.texts.length) {
    bctx.textBaseline = 'alphabetic';
    for (const t of scene.texts) {
      if (!state.layerOn[t.layer]) continue;
      if (t.x < visMinX || t.x > visMaxX || t.y < visMinY || t.y > visMaxY) continue;
      const pxH = t.h * s;
      if (pxH < 3.5 || pxH > 220) continue; // skip microscopic or giant off-scale labels
      const [sx, sy] = worldToScreen(t.x, t.y);
      bctx.save();
      bctx.translate(sx, sy);
      if (t.rot) bctx.rotate(-t.rot);
      bctx.fillStyle = aciToHex(t.color, isLight);
      bctx.font = `${Math.max(7, Math.min(64, pxH))}px "Segoe UI", Roboto, sans-serif`;
      bctx.textAlign = t.align || 'left';
      const lines = t.text.split('\n');
      for (let li = 0; li < lines.length; li++) {
        bctx.fillText(lines[li], 0, li * pxH * 1.25);
      }
      bctx.restore();
    }
  }

  state.baseDirty = false;
}

// ---------- Interactive overlays rendering ----------
function drawTag(c, x, y, label, bg = '#0284c7') {
  c.save();
  c.font = '600 12px "Segoe UI", Roboto, sans-serif';
  const w = c.measureText(label).width + 12;
  const h = 22;
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(x - w / 2, y - h / 2, w, h, 6);
  c.fill();
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, x, y + 0.5);
  c.restore();
}

function drawOverlays(targetCtx) {
  targetCtx.save();
  targetCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

  // Saved overlays
  for (const ov of state.overlays) {
    if (ov.kind === 'dim') {
      const [x1, y1] = worldToScreen(ov.p1.x, ov.p1.y);
      const [x2, y2] = worldToScreen(ov.p2.x, ov.p2.y);
      targetCtx.strokeStyle = '#38bdf8';
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      targetCtx.moveTo(x1, y1);
      targetCtx.lineTo(x2, y2);
      targetCtx.stroke();
      for (const [px, py] of [[x1, y1], [x2, y2]]) {
        targetCtx.fillStyle = '#38bdf8';
        targetCtx.beginPath();
        targetCtx.arc(px, py, 4, 0, Math.PI * 2);
        targetCtx.fill();
      }
      const dist = Math.hypot(ov.p2.x - ov.p1.x, ov.p2.y - ov.p1.y);
      drawTag(targetCtx, (x1 + x2) / 2, (y1 + y2) / 2 - 14, formatLength(dist));
    } else if (ov.kind === 'area' && ov.pts.length >= 3) {
      targetCtx.fillStyle = 'rgba(34, 197, 94, 0.22)';
      targetCtx.strokeStyle = '#22c55e';
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      let cx = 0, cy = 0, area2 = 0;
      for (let i = 0; i < ov.pts.length; i++) {
        const p = ov.pts[i], q = ov.pts[(i + 1) % ov.pts.length];
        const [sx, sy] = worldToScreen(p.x, p.y);
        if (i === 0) targetCtx.moveTo(sx, sy); else targetCtx.lineTo(sx, sy);
        cx += sx; cy += sy;
        area2 += p.x * q.y - q.x * p.y;
      }
      targetCtx.closePath();
      targetCtx.fill();
      targetCtx.stroke();
      drawTag(targetCtx, cx / ov.pts.length, cy / ov.pts.length, formatArea(Math.abs(area2) / 2), '#15803d');
    } else if (ov.kind === 'note' && ov.pts.length >= 2) {
      targetCtx.strokeStyle = '#f43f5e';
      targetCtx.lineWidth = 3;
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      targetCtx.beginPath();
      for (let i = 0; i < ov.pts.length; i++) {
        const [sx, sy] = worldToScreen(ov.pts[i].x, ov.pts[i].y);
        if (i === 0) targetCtx.moveTo(sx, sy); else targetCtx.lineTo(sx, sy);
      }
      targetCtx.stroke();
    }
  }

  // Active in-progress dim
  if (state.tool === 'dim' && state.dimStart) {
    const [x1, y1] = worldToScreen(state.dimStart.x, state.dimStart.y);
    const target = state.hoverSnap || state.cursorWorld;
    targetCtx.fillStyle = '#38bdf8';
    targetCtx.beginPath();
    targetCtx.arc(x1, y1, 5, 0, Math.PI * 2);
    targetCtx.fill();
    if (target) {
      const [x2, y2] = worldToScreen(target.x, target.y);
      targetCtx.strokeStyle = '#38bdf8';
      targetCtx.setLineDash([5, 4]);
      targetCtx.lineWidth = 2;
      targetCtx.beginPath();
      targetCtx.moveTo(x1, y1);
      targetCtx.lineTo(x2, y2);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      const dist = Math.hypot(target.x - state.dimStart.x, target.y - state.dimStart.y);
      drawTag(targetCtx, (x1 + x2) / 2, (y1 + y2) / 2 - 14, formatLength(dist));
    }
  }

  // Active in-progress area polygon
  if (state.tool === 'area' && state.areaPts.length) {
    targetCtx.strokeStyle = '#22c55e';
    targetCtx.fillStyle = 'rgba(34, 197, 94, 0.16)';
    targetCtx.lineWidth = 2;
    targetCtx.beginPath();
    for (let i = 0; i < state.areaPts.length; i++) {
      const [sx, sy] = worldToScreen(state.areaPts[i].x, state.areaPts[i].y);
      if (i === 0) targetCtx.moveTo(sx, sy); else targetCtx.lineTo(sx, sy);
    }
    if (state.areaPts.length >= 3) targetCtx.closePath();
    targetCtx.fill();
    targetCtx.stroke();
    for (const p of state.areaPts) {
      const [sx, sy] = worldToScreen(p.x, p.y);
      targetCtx.fillStyle = '#22c55e';
      targetCtx.beginPath();
      targetCtx.arc(sx, sy, 4.5, 0, Math.PI * 2);
      targetCtx.fill();
    }
  }

  // Active freehand note
  if (state.activeNote && state.activeNote.pts.length >= 2) {
    targetCtx.strokeStyle = '#f43f5e';
    targetCtx.lineWidth = 3;
    targetCtx.lineCap = 'round';
    targetCtx.lineJoin = 'round';
    targetCtx.beginPath();
    for (let i = 0; i < state.activeNote.pts.length; i++) {
      const [sx, sy] = worldToScreen(state.activeNote.pts[i].x, state.activeNote.pts[i].y);
      if (i === 0) targetCtx.moveTo(sx, sy); else targetCtx.lineTo(sx, sy);
    }
    targetCtx.stroke();
  }

  // Snap marker
  if (state.hoverSnap && (state.tool === 'dim' || state.tool === 'area')) {
    const [sx, sy] = worldToScreen(state.hoverSnap.x, state.hoverSnap.y);
    targetCtx.strokeStyle = '#facc15';
    targetCtx.lineWidth = 2;
    targetCtx.strokeRect(sx - 6, sy - 6, 12, 12);
  }

  targetCtx.restore();
}

let rafId = 0;
function scheduleRender() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    if (state.baseDirty) renderBaseLayer();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(state.baseCanvas, 0, 0);
    drawOverlays(ctx);
  });
}

// ---------- Worker management ----------
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

worker.onmessage = (ev) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'ready') {
    state.workerReady = true;
    const st = $('engineStatus');
    st.textContent = 'Sẵn sàng đọc DWG / DXF offline (LibreDWG WASM)';
    st.dataset.state = 'ready';
    return;
  }

  if (msg.type === 'progress') {
    $('loaderText').textContent = msg.msg;
    return;
  }

  if (msg.type === 'error') {
    $('loader').hidden = true;
    if (!state.workerReady) {
      const st = $('engineStatus');
      st.textContent = msg.msg;
      st.dataset.state = 'error';
    }
    alert('Lỗi: ' + msg.msg);
    return;
  }

  if (msg.type === 'done') {
    $('loader').hidden = true;
    const scene = msg.scene;
    state.scene = scene;
    if (!msg.rebuild) {
      state.layerOn = scene.layers.map((l) => l.on);
      state.overlays = [];
      state.dimStart = null;
      state.areaPts = [];
    }
    $('welcome').hidden = true;
    $('topbar').hidden = false;
    $('toolbar').hidden = false;
    $('fileName').textContent = scene.info.fileName || 'Bản vẽ';
    const warn = scene.info.truncated ? ' (rút gọn RAM)' : '';
    $('fileStats').textContent = `${scene.info.version} · ${scene.info.segmentCount.toLocaleString()} nét · ${scene.info.layerCount} layer · ${scene.info.totalMs || scene.info.parseMs}ms${warn}`;
    renderLayerList();
    if (!msg.rebuild) {
      fitToScreen();
      if (state.currentFileId) {
        requestAnimationFrame(() => captureAndSaveThumb(state.currentFileId, scene.info));
      }
    } else {
      state.baseDirty = true;
      scheduleRender();
    }
  }
};

worker.postMessage({ type: 'init' });

function captureAndSaveThumb(id, info) {
  try {
    if (state.baseDirty) renderBaseLayer();
    const tw = 320;
    const th = 220;
    const tc = document.createElement('canvas');
    tc.width = tw;
    tc.height = th;
    const tctx = tc.getContext('2d');
    tctx.fillStyle = BG_MAP[settings.theme] || BG_MAP.black;
    tctx.fillRect(0, 0, tw, th);
    const srcW = state.baseCanvas.width;
    const srcH = state.baseCanvas.height;
    const scale = Math.min(tw / srcW, th / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    tctx.drawImage(state.baseCanvas, (tw - dw) / 2, (th - dh) / 2, dw, dh);
    const thumb = tc.toDataURL('image/jpeg', 0.72);
    updateDrawingMeta(id, {
      thumb,
      version: info.version,
      layerCount: info.layerCount,
      segmentCount: info.segmentCount,
    }).then(() => refreshLibrary()).catch(() => {});
  } catch {}
}

async function openFile(file) {
  if (!file) return;
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.dwg') && !lower.endsWith('.dxf')) {
    alert(`File "${file.name}" không phải định dạng .dwg hoặc .dxf.`);
    return;
  }
  $('loader').hidden = false;
  $('loaderText').textContent = `Đang đọc ${file.name}...`;
  const buf = await file.arrayBuffer();
  const id = makeFileId(file.name, file.size, file.lastModified);
  state.currentFileId = id;
  // Save a copy in IndexedDB before transferring buffer to Worker
  const copyBuf = buf.slice(0);
  saveDrawing({
    id,
    name: file.name,
    size: file.size,
    lastModified: file.lastModified || Date.now(),
    buf: copyBuf,
  }).then(() => refreshLibrary()).catch(() => {});
  worker.postMessage({ type: 'open', buf, name: file.name, opts: { enc: settings.enc } }, [buf]);
}

async function openFilesBatch(fileList) {
  const files = [...(fileList || [])].filter((f) => /\.(dwg|dxf)$/i.test(f.name));
  if (!files.length) {
    if (fileList?.length) alert('Vui lòng chọn file có đuôi .dwg hoặc .dxf.');
    return;
  }
  // Save additional files straight into library, open the first one immediately
  for (let i = 1; i < files.length; i++) {
    const f = files[i];
    const b = await f.arrayBuffer();
    await saveDrawing({
      id: makeFileId(f.name, f.size, f.lastModified),
      name: f.name,
      size: f.size,
      lastModified: f.lastModified || Date.now(),
      buf: b,
    }).catch(() => {});
  }
  await openFile(files[0]);
}

async function openSavedDrawing(id) {
  $('loader').hidden = false;
  $('loaderText').textContent = 'Đang mở bản vẽ từ bộ nhớ máy...';
  const rec = await getDrawing(id);
  if (!rec || !rec.buf) {
    $('loader').hidden = true;
    alert('Không tìm thấy dữ liệu bản vẽ trong bộ nhớ.');
    return;
  }
  state.currentFileId = id;
  updateDrawingMeta(id, { openedAt: Date.now() }).then(() => refreshLibrary()).catch(() => {});
  const buf = rec.buf.slice(0);
  worker.postMessage({ type: 'open', buf, name: rec.name, opts: { enc: settings.enc } }, [buf]);
}

// ---------- Drawing Library UI ----------
function formatSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + ' MB';
  if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return bytes + ' B';
}

function formatDateShort(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${mi}`;
}

function getTimeBucket(ts) {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= startToday) return 'Hôm nay';
  if (ts >= startToday - 86400000) return 'Hôm qua';
  if (ts >= startToday - 7 * 86400000) return '7 ngày qua';
  if (ts >= startToday - 30 * 86400000) return '30 ngày qua';
  return 'Cũ hơn';
}

function makeFileCard(item, rowMode) {
  const card = document.createElement('div');
  card.className = 'file-card' + (rowMode ? ' row-mode' : '');
  const timeVal = settings.libSort === 'lastModified' ? item.lastModified : item.openedAt;
  const subParts = [formatDateShort(timeVal), formatSize(item.size)];
  if (item.version) subParts.push(item.version);

  card.innerHTML = `
    <div class="file-thumb">
      ${item.thumb ? `<img src="${item.thumb}" alt="">` : `<span class="thumb-ph">${item.name.toLowerCase().endsWith('.dxf') ? 'DXF' : 'DWG'}</span>`}
    </div>
    <div class="file-card-info">
      <div class="file-card-name"></div>
      <div class="file-card-sub"></div>
    </div>
    <div class="file-card-actions">
      <button type="button" class="mini-btn ${item.pinned ? 'pinned' : ''}" data-act="pin" title="Ghim">★</button>
      <button type="button" class="mini-btn" data-act="del" title="Xóa">✕</button>
    </div>
  `;
  card.querySelector('.file-card-name').textContent = item.name;
  card.querySelector('.file-card-sub').textContent = subParts.join(' · ');

  card.addEventListener('click', async (e) => {
    const actBtn = e.target.closest('[data-act]');
    if (actBtn) {
      e.stopPropagation();
      const act = actBtn.dataset.act;
      if (act === 'pin') {
        await togglePinDrawing(item.id);
        await refreshLibrary();
      } else if (act === 'del') {
        await deleteDrawing(item.id);
        await refreshLibrary();
      }
      return;
    }
    openSavedDrawing(item.id);
  });
  return card;
}

function renderLibrary() {
  const sec = $('librarySection');
  const body = $('libraryBody');
  const items = state.libraryItems || [];
  if (!items.length) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  const q = ($('libSearch')?.value || '').trim().toLowerCase();
  let list = q ? items.filter((it) => it.name.toLowerCase().includes(q)) : [...items];

  const sortKey = settings.libSort || 'openedAt';
  list.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (sortKey === 'name') return a.name.localeCompare(b.name, 'vi');
    if (sortKey === 'size') return (b.size || 0) - (a.size || 0);
    return (b[sortKey] || 0) - (a[sortKey] || 0);
  });

  body.innerHTML = '';
  if (!list.length) {
    body.innerHTML = '<p style="text-align:center;color:var(--muted);font-size:13px">Không tìm thấy bản vẽ phù hợp.</p>';
    return;
  }

  const viewMode = settings.libView || 'timeline';
  if (viewMode === 'timeline') {
    const groups = new Map();
    const timeKey = sortKey === 'lastModified' ? 'lastModified' : 'openedAt';
    for (const it of list) {
      const label = it.pinned ? 'Đã ghim' : getTimeBucket(it[timeKey] || 0);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(it);
    }
    for (const [label, gItems] of groups.entries()) {
      const h = document.createElement('div');
      h.className = 'lib-group-title';
      h.textContent = `${label} (${gItems.length})`;
      body.appendChild(h);
      const wrap = document.createElement('div');
      wrap.className = 'lib-list';
      gItems.forEach((it) => wrap.appendChild(makeFileCard(it, true)));
      body.appendChild(wrap);
    }
  } else {
    const wrap = document.createElement('div');
    wrap.className = viewMode === 'grid' ? 'lib-grid' : 'lib-list';
    list.forEach((it) => wrap.appendChild(makeFileCard(it, viewMode === 'list')));
    body.appendChild(wrap);
  }
}

async function refreshLibrary() {
  try {
    state.libraryItems = await listDrawingsMeta();
    renderLibrary();
  } catch {}
}

function showHome() {
  toggleDrawer('');
  setTool(null);
  $('welcome').hidden = false;
  $('topbar').hidden = true;
  $('toolbar').hidden = true;
  refreshLibrary();
}

// ---------- Layers panel ----------
function renderLayerList(filter = '') {
  const ul = $('layerList');
  ul.innerHTML = '';
  if (!state.scene) return;
  const q = filter.trim().toLowerCase();
  const isLight = settings.theme === 'white';
  $('layerCount').textContent = state.scene.layers.length;

  state.scene.layers.forEach((layer, idx) => {
    if (q && !layer.name.toLowerCase().includes(q)) return;
    const li = document.createElement('li');
    li.className = 'layer-item';
    li.innerHTML = `
      <input type="checkbox" ${state.layerOn[idx] ? 'checked' : ''}>
      <span class="layer-dot" style="background:${aciToHex(layer.color, isLight)}"></span>
      <span class="layer-name"></span>
      <span class="layer-cnt">${layer.count}</span>
    `;
    li.querySelector('.layer-name').textContent = layer.name;
    const chk = li.querySelector('input');
    li.addEventListener('click', (e) => {
      if (e.target !== chk) chk.checked = !chk.checked;
      state.layerOn[idx] = chk.checked;
      state.baseDirty = true;
      scheduleRender();
    });
    ul.appendChild(li);
  });
}

// ---------- Tool state ----------
function setHud(text) {
  const hud = $('hud');
  if (!text) { hud.hidden = true; return; }
  hud.textContent = text;
  hud.hidden = false;
}

function setTool(name) {
  state.tool = state.tool === name ? null : name;
  state.dimStart = null;
  state.areaPts = [];
  state.hoverSnap = null;
  $('tDim').classList.toggle('active', state.tool === 'dim');
  $('tArea').classList.toggle('active', state.tool === 'area');
  $('tNote').classList.toggle('active', state.tool === 'note');
  $('subbar').hidden = !state.tool;
  $('sFinish').hidden = state.tool !== 'area';

  if (state.tool === 'dim') setHud('Chạm điểm 1 rồi chạm điểm 2 để đo kích thước');
  else if (state.tool === 'area') setHud('Chạm các đỉnh đa giác rồi bấm "Chốt đo"');
  else if (state.tool === 'note') setHud('Kéo ngón tay / chuột để vẽ ghi chú');
  else setHud('');
  scheduleRender();
}

// ---------- Pointer / Touch interactions ----------
const pointers = new Map();
let pinchInit = null;
let dragStart = null;
let moved = false;
let lastTapTime = 0;

function zoomAt(sx, sy, factor) {
  const nextS = Math.max(1e-6, Math.min(1e6, state.view.s * factor));
  const ratio = nextS / state.view.s;
  state.view.tx = sx - (sx - state.view.tx) * ratio;
  state.view.ty = sy - (sy - state.view.ty) * ratio;
  state.view.s = nextS;
  state.baseDirty = true;
  scheduleRender();
}

canvas.addEventListener('pointerdown', (e) => {
  if (!state.scene) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 2) {
    const pts = [...pointers.values()];
    pinchInit = {
      dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
      cx: (pts[0].x + pts[1].x) / 2,
      cy: (pts[0].y + pts[1].y) / 2,
      view: { ...state.view },
    };
    state.activeNote = null;
    return;
  }

  if (state.tool === 'note' && pointers.size === 1) {
    const [wx, wy] = screenToWorld(e.clientX, e.clientY);
    state.activeNote = { kind: 'note', pts: [{ x: wx, y: wy }] };
    scheduleRender();
    return;
  }

  dragStart = { x: e.clientX, y: e.clientY, tx: state.view.tx, ty: state.view.ty };
  moved = false;
});

canvas.addEventListener('pointermove', (e) => {
  if (!state.scene) return;
  if (pointers.has(e.pointerId)) {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  if (pointers.size === 2 && pinchInit) {
    const pts = [...pointers.values()];
    const curDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const curCx = (pts[0].x + pts[1].x) / 2;
    const curCy = (pts[0].y + pts[1].y) / 2;
    const ratio = curDist / pinchInit.dist;
    const nextS = Math.max(1e-6, Math.min(1e6, pinchInit.view.s * ratio));
    const r = nextS / pinchInit.view.s;
    state.view.s = nextS;
    state.view.tx = curCx - (pinchInit.cx - pinchInit.view.tx) * r;
    state.view.ty = curCy - (pinchInit.cy - pinchInit.view.ty) * r;
    state.baseDirty = true;
    scheduleRender();
    return;
  }

  if (state.activeNote && pointers.size === 1) {
    const [wx, wy] = screenToWorld(e.clientX, e.clientY);
    state.activeNote.pts.push({ x: wx, y: wy });
    scheduleRender();
    return;
  }

  if (dragStart && pointers.size === 1) {
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (moved) {
      state.view.tx = dragStart.tx + dx;
      state.view.ty = dragStart.ty + dy;
      state.baseDirty = true;
      scheduleRender();
    }
    return;
  }

  if (state.tool === 'dim' || state.tool === 'area') {
    const [wx, wy] = screenToWorld(e.clientX, e.clientY);
    state.cursorWorld = { x: wx, y: wy };
    state.hoverSnap = findSnap(e.clientX, e.clientY);
    scheduleRender();
  }
});

canvas.addEventListener('pointerup', (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchInit = null;

  if (state.activeNote) {
    if (state.activeNote.pts.length >= 2) state.overlays.push(state.activeNote);
    state.activeNote = null;
    scheduleRender();
    return;
  }

  if (dragStart && !moved) {
    if (state.tool === 'dim') {
      const snap = findSnap(e.clientX, e.clientY);
      const [wx, wy] = screenToWorld(e.clientX, e.clientY);
      const pt = snap || { x: wx, y: wy };
      if (!state.dimStart) {
        state.dimStart = pt;
        setHud('Chạm điểm thứ 2 để hoàn tất đo');
      } else {
        const dist = Math.hypot(pt.x - state.dimStart.x, pt.y - state.dimStart.y);
        state.overlays.push({ kind: 'dim', p1: state.dimStart, p2: pt });
        setHud(`Khoảng cách: ${formatLength(dist)}`);
        state.dimStart = null;
      }
      scheduleRender();
    } else if (state.tool === 'area') {
      const snap = findSnap(e.clientX, e.clientY);
      const [wx, wy] = screenToWorld(e.clientX, e.clientY);
      state.areaPts.push(snap || { x: wx, y: wy });
      setHud(`Đã chọn ${state.areaPts.length} điểm - chạm tiếp hoặc bấm "Chốt đo"`);
      scheduleRender();
    } else {
      // Double-tap to fit screen
      const now = Date.now();
      if (now - lastTapTime < 280) fitToScreen();
      lastTapTime = now;
    }
  }
  dragStart = null;
});

canvas.addEventListener('pointercancel', (e) => {
  pointers.delete(e.pointerId);
  pinchInit = null;
  dragStart = null;
  state.activeNote = null;
});

canvas.addEventListener('wheel', (e) => {
  if (!state.scene) return;
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
  zoomAt(e.clientX, e.clientY, factor);
}, { passive: false });

// ---------- Export / Share PNG ----------
async function exportPng() {
  if (!state.scene) return;
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const octx = out.getContext('2d');
  if (state.baseDirty) renderBaseLayer();
  octx.drawImage(state.baseCanvas, 0, 0);
  drawOverlays(octx);

  const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
  if (!blob) return;
  const baseName = (state.scene.info.fileName || 'viewdwg').replace(/\.(dwg|dxf)$/i, '');
  const pngFile = new File([blob], `${baseName}.png`, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [pngFile] })) {
    try {
      await navigator.share({ files: [pngFile], title: baseName });
      return;
    } catch {}
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

// ---------- UI wiring ----------
function toggleDrawer(id) {
  for (const d of ['panelLayers', 'panelSettings']) {
    $(d).hidden = d === id ? !$(d).hidden : true;
  }
}

$('btnOpenWelcome').addEventListener('click', () => $('fileInput').click());
$('tOpen').addEventListener('click', () => $('fileInput').click());
$('btnBackHome').addEventListener('click', showHome);
$('fileInput').addEventListener('change', (e) => {
  openFilesBatch(e.target.files);
  e.target.value = '';
});
$('libSearch').addEventListener('input', () => renderLibrary());
$('libSort').value = settings.libSort;
$('libSort').addEventListener('change', (e) => {
  settings.libSort = e.target.value;
  saveSettings();
  renderLibrary();
});

$('tFit').addEventListener('click', fitToScreen);
$('tLayers').addEventListener('click', () => toggleDrawer('panelLayers'));
$('tSettings').addEventListener('click', () => toggleDrawer('panelSettings'));
$('tDim').addEventListener('click', () => setTool('dim'));
$('tArea').addEventListener('click', () => setTool('area'));
$('tNote').addEventListener('click', () => setTool('note'));
$('tExport').addEventListener('click', exportPng);

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => { $(btn.dataset.close).hidden = true; });
});

$('layerSearch').addEventListener('input', (e) => renderLayerList(e.target.value));
$('btnAllOn').addEventListener('click', () => {
  state.layerOn.fill(true);
  renderLayerList($('layerSearch').value);
  state.baseDirty = true;
  scheduleRender();
});
$('btnAllOff').addEventListener('click', () => {
  state.layerOn.fill(false);
  renderLayerList($('layerSearch').value);
  state.baseDirty = true;
  scheduleRender();
});

$('sUndo').addEventListener('click', () => {
  if (state.tool === 'area' && state.areaPts.length) state.areaPts.pop();
  else state.overlays.pop();
  scheduleRender();
});
$('sClear').addEventListener('click', () => {
  state.overlays = [];
  state.dimStart = null;
  state.areaPts = [];
  scheduleRender();
});
$('sFinish').addEventListener('click', () => {
  if (state.areaPts.length < 3) return;
  let area2 = 0;
  for (let i = 0; i < state.areaPts.length; i++) {
    const p = state.areaPts[i], q = state.areaPts[(i + 1) % state.areaPts.length];
    area2 += p.x * q.y - q.x * p.y;
  }
  state.overlays.push({ kind: 'area', pts: [...state.areaPts] });
  setHud(`Diện tích: ${formatArea(Math.abs(area2) / 2)}`);
  state.areaPts = [];
  scheduleRender();
});
$('sExit').addEventListener('click', () => setTool(null));

// Settings segmented controls
function bindSeg(containerId, key, onChange) {
  const el = $(containerId);
  const refresh = () => {
    el.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b.dataset.val === settings[key]);
    });
  };
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-val]');
    if (!btn) return;
    settings[key] = btn.dataset.val;
    saveSettings();
    refresh();
    onChange(settings[key]);
  });
  refresh();
}

bindSeg('segTheme', 'theme', () => {
  document.documentElement.dataset.theme = settings.theme;
  state.baseDirty = true;
  renderLayerList($('layerSearch').value);
  scheduleRender();
});

bindSeg('segEnc', 'enc', () => {
  if (state.scene) {
    $('loader').hidden = false;
    $('loaderText').textContent = 'Đang chuyển bảng mã chữ Việt...';
    worker.postMessage({ type: 'rebuild', opts: { enc: settings.enc } });
  }
});

bindSeg('segUnit', 'unit', () => scheduleRender());
bindSeg('segLibView', 'libView', () => renderLibrary());

$('chkSnap').checked = settings.snap;
$('chkSnap').addEventListener('change', (e) => { settings.snap = e.target.checked; saveSettings(); });

$('chkText').checked = settings.showText;
$('chkText').addEventListener('change', (e) => {
  settings.showText = e.target.checked;
  saveSettings();
  state.baseDirty = true;
  scheduleRender();
});

// Drag and drop on desktop
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (f) openFile(f);
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'f') fitToScreen();
  else if (k === 'l') toggleDrawer('panelLayers');
  else if (k === 'd') setTool('dim');
  else if (k === 'a') setTool('area');
  else if (k === 'n') setTool('note');
  else if (k === 'escape') { setTool(null); toggleDrawer(''); }
});

// PWA Service Worker + Install + File Handler launchQueue
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.deferredInstall = e;
  $('btnInstall').hidden = false;
});

$('btnInstall').addEventListener('click', async () => {
  if (!state.deferredInstall) return;
  state.deferredInstall.prompt();
  await state.deferredInstall.userChoice;
  state.deferredInstall = null;
  $('btnInstall').hidden = true;
});

if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (launchParams) => {
    const handle = launchParams.files?.[0];
    if (!handle) return;
    const file = await handle.getFile();
    openFile(file);
  });
}

window.addEventListener('resize', resize);
resize();
refreshLibrary();
