// Geometry builder: flattens LibreDWG DwgDatabase into batched 2D Float32Array buffers
// grouped by layer + color + dash style, plus snap points for mobile dimension/area tools.
import { ACI, decodeCadText } from './encoding.js';

const TAU = Math.PI * 2;
const FG = -1; // foreground color (ACI 7: white on dark, black on light)
const MAX_DEPTH = 16;
const MAX_FLOATS = 40_000_000; // ~160 MB safety ceiling for mobile browsers
const MAX_SNAP_FLOATS = 400_000; // 200k snap points max

const I = [1, 0, 0, 1, 0, 0];

function mul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

const tr = (x, y) => [1, 0, 0, 1, x, y];
const rot = (a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, 0, 0];
};
const sc = (x, y) => [x, 0, 0, y, 0, 0];

function tx(m, x, y) { return m[0] * x + m[2] * y + m[4]; }
function ty(m, x, y) { return m[1] * x + m[3] * y + m[5]; }

// AutoCAD Arbitrary Axis Algorithm (OCS -> WCS projected onto XY)
function ocsMatrix(n) {
  if (!n) return null;
  let { x = 0, y = 0, z = 1 } = n;
  const len = Math.hypot(x, y, z);
  if (!len) return null;
  x /= len; y /= len; z /= len;
  if (Math.abs(x) < 1e-7 && Math.abs(y) < 1e-7 && z > 0) return null;
  let ax;
  if (Math.abs(x) < 1 / 64 && Math.abs(y) < 1 / 64) {
    ax = [z, 0, -x];
  } else {
    ax = [-y, x, 0];
  }
  const al = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  ax = [ax[0] / al, ax[1] / al, ax[2] / al];
  const ay = [
    y * ax[2] - z * ax[1],
    z * ax[0] - x * ax[2],
    x * ax[1] - y * ax[0],
  ];
  return [ax[0], ax[1], ay[0], ay[1], 0, 0];
}

function classifyLineType(name) {
  if (!name) return 0; // solid
  const n = name.toUpperCase();
  if (n === 'CONTINUOUS' || n === 'BYLAYER' || n === 'BYBLOCK') return 0;
  if (n.includes('CENTER') || n.includes('DASHDOT') || n.includes('PHANTOM')) return 2; // dash-dot
  if (n.includes('DOT')) return 3; // dotted
  if (n.includes('DASH') || n.includes('HIDDEN') || n.includes('BORDER')) return 1; // dashed
  return 0;
}

// Dynamic growable Float32Array bucket
class FloatBucket {
  constructor(initCap = 256) {
    this.buf = new Float32Array(initCap);
    this.len = 0;
  }
  push4(x1, y1, x2, y2) {
    if (this.len + 4 > this.buf.length) {
      const next = new Float32Array(this.buf.length * 2);
      next.set(this.buf);
      this.buf = next;
    }
    const b = this.buf;
    let i = this.len;
    b[i++] = x1; b[i++] = y1; b[i++] = x2; b[i++] = y2;
    this.len = i;
  }
  trim() {
    return this.buf.slice(0, this.len);
  }
}

// Evaluate cubic/arbitrary-degree B-spline via De Boor
function evalBSpline(t, degree, pts, knots) {
  const n = pts.length - 1;
  let k = degree;
  for (let i = degree; i <= n; i++) {
    if (t >= knots[i] && t <= knots[i + 1]) { k = i; break; }
  }
  const d = [];
  for (let j = 0; j <= degree; j++) {
    const idx = Math.max(0, Math.min(n, k - degree + j));
    d.push([pts[idx].x, pts[idx].y]);
  }
  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const i = k - degree + j;
      const denom = knots[i + degree - r + 1] - knots[i];
      const alpha = denom > 1e-12 ? (t - knots[i]) / denom : 0;
      d[j][0] = (1 - alpha) * d[j - 1][0] + alpha * d[j][0];
      d[j][1] = (1 - alpha) * d[j - 1][1] + alpha * d[j][1];
    }
  }
  return d[degree];
}

export function buildScene(db, opts = {}) {
  const encMode = opts.enc || 'auto';
  const layers = [];
  const layerByName = new Map();

  const layerEntries = db?.tables?.LAYER?.entries || [];
  for (const l of layerEntries) {
    const name = l.name || '0';
    if (layerByName.has(name)) continue;
    const rawCi = l.colorIndex ?? 7;
    const isOff = l.off === true || rawCi < 0 || l.frozen === true;
    const ci = Math.abs(rawCi);
    const color = l.color != null && l.color > 0
      ? l.color
      : (ci === 7 || ci === 0 ? FG : (ACI[ci] ?? FG));
    const idx = layers.length;
    layers.push({
      name,
      color,
      dash: classifyLineType(l.lineType),
      on: !isOff,
      count: 0,
    });
    layerByName.set(name, idx);
  }

  function getLayerIdx(name) {
    const key = name || '0';
    let idx = layerByName.get(key);
    if (idx === undefined) {
      idx = layers.length;
      layers.push({ name: key, color: FG, dash: 0, on: true, count: 0 });
      layerByName.set(key, idx);
    }
    return idx;
  }

  // Style -> font map for Vietnamese auto-detection
  const styleFont = new Map();
  for (const st of (db?.tables?.STYLE?.entries || [])) {
    if (st.name) styleFont.set(st.name.toUpperCase(), (st.font || '') + ' ' + (st.bigFont || ''));
  }

  // Block dictionary
  const blocks = new Map();
  for (const br of (db?.tables?.BLOCK_RECORD?.entries || [])) {
    if (br.name && br.entities) {
      blocks.set(br.name, br);
    }
  }

  const strokeMap = new Map(); // key = `${layerIdx}|${color}|${dash}` -> FloatBucket
  const fills = []; // { layer, color, pts: Float32Array }
  const texts = []; // { layer, color, text, x, y, h, rot, align }
  const snapBuf = new Float32Array(MAX_SNAP_FLOATS);
  let snapLen = 0;
  let totalFloats = 0;
  let truncated = false;
  let entityCount = 0;

  // Bounding box
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  function expandBounds(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (Math.abs(x) > 1e12 || Math.abs(y) > 1e12) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  function addSnap(x, y) {
    if (snapLen + 2 > MAX_SNAP_FLOATS) return;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    snapBuf[snapLen++] = x;
    snapBuf[snapLen++] = y;
  }

  function addSeg(layerIdx, color, dash, x1, y1, x2, y2) {
    if (totalFloats + 4 > MAX_FLOATS) { truncated = true; return; }
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
    const key = `${layerIdx}|${color}|${dash}`;
    let bucket = strokeMap.get(key);
    if (!bucket) {
      bucket = new FloatBucket(256);
      strokeMap.set(key, bucket);
    }
    bucket.push4(x1, y1, x2, y2);
    totalFloats += 4;
    expandBounds(x1, y1);
    expandBounds(x2, y2);
  }

  function resolveColor(ent, layerIdx, parentColor) {
    if (ent.color != null && ent.color > 0) return ent.color;
    const ci = ent.colorIndex;
    if (ci == null || ci === 256) return layers[layerIdx].color; // BYLAYER
    if (ci === 0) return parentColor; // BYBLOCK
    const absCi = Math.abs(ci);
    return absCi === 7 ? FG : (ACI[absCi] ?? FG);
  }

  function resolveDash(ent, layerIdx, parentDash) {
    if (!ent.lineType || ent.lineType.toUpperCase() === 'BYLAYER') return layers[layerIdx].dash;
    if (ent.lineType.toUpperCase() === 'BYBLOCK') return parentDash;
    return classifyLineType(ent.lineType);
  }

  function emitArc(layerIdx, color, dash, m, cx, cy, r, a0, a1, ccw = true) {
    if (!Number.isFinite(r) || r <= 0) return;
    let sweep = ccw ? (a1 - a0) : (a0 - a1);
    while (sweep <= 0) sweep += TAU;
    if (sweep > TAU + 1e-6) sweep = TAU;
    const steps = Math.max(8, Math.min(96, Math.ceil((sweep / TAU) * 64)));
    const dir = ccw ? 1 : -1;
    let px = tx(m, cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    let py = ty(m, cx + r * Math.cos(a0), cy + r * Math.sin(a0));
    addSnap(px, py);
    for (let i = 1; i <= steps; i++) {
      const a = a0 + dir * (sweep * i) / steps;
      const nx = tx(m, cx + r * Math.cos(a), cy + r * Math.sin(a));
      const ny = ty(m, cx + r * Math.cos(a), cy + r * Math.sin(a));
      addSeg(layerIdx, color, dash, px, py, nx, ny);
      px = nx; py = ny;
    }
    addSnap(px, py);
  }

  function emitBulgeSeg(layerIdx, color, dash, m, p1, p2, bulge) {
    if (!bulge || Math.abs(bulge) < 1e-6) {
      const x1 = tx(m, p1.x, p1.y), y1 = ty(m, p1.x, p1.y);
      const x2 = tx(m, p2.x, p2.y), y2 = ty(m, p2.x, p2.y);
      addSeg(layerIdx, color, dash, x1, y1, x2, y2);
      return;
    }
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-9) return;
    const theta = 4 * Math.atan(bulge);
    const r = dist / (2 * Math.sin(Math.abs(theta) / 2));
    const h = (dist / 2) * (1 - bulge * bulge) / (2 * bulge);
    const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
    const ux = -dy / dist, uy = dx / dist;
    const cx = mx + ux * h, cy = my + uy * h;
    const a0 = Math.atan2(p1.y - cy, p1.x - cx);
    const a1 = Math.atan2(p2.y - cy, p2.x - cx);
    emitArc(layerIdx, color, dash, m, cx, cy, Math.abs(r), a0, a1, bulge > 0);
  }

  function walkEntity(ent, m, parentLayerIdx, parentColor, parentDash, depth) {
    if (!ent || truncated || depth > MAX_DEPTH) return;
    if (ent.isVisible === false) return;

    const rawLayer = ent.layer;
    const layerIdx = (rawLayer && rawLayer !== '0')
      ? getLayerIdx(rawLayer)
      : (depth > 0 ? parentLayerIdx : getLayerIdx('0'));
    const color = resolveColor(ent, layerIdx, parentColor);
    const dash = resolveDash(ent, layerIdx, parentDash);
    layers[layerIdx].count++;
    entityCount++;

    const type = ent.type;

    if (type === 'LINE') {
      const s = ent.startPoint, e = ent.endPoint;
      if (!s || !e) return;
      const x1 = tx(m, s.x, s.y), y1 = ty(m, s.x, s.y);
      const x2 = tx(m, e.x, e.y), y2 = ty(m, e.x, e.y);
      addSeg(layerIdx, color, dash, x1, y1, x2, y2);
      addSnap(x1, y1);
      addSnap(x2, y2);
      return;
    }

    if (type === 'LWPOLYLINE' || type === 'POLYLINE2D' || type === 'POLYLINE3D') {
      const verts = ent.vertices;
      if (!verts || verts.length < 2) return;
      const om = type !== 'POLYLINE3D' ? ocsMatrix(ent.extrusionDirection) : null;
      const lm = om ? mul(m, om) : m;
      const closed = (ent.flag & 1) === 1;
      const n = verts.length;
      for (let i = 0; i < n; i++) {
        const v = verts[i];
        addSnap(tx(lm, v.x, v.y), ty(lm, v.x, v.y));
        if (i + 1 < n) {
          emitBulgeSeg(layerIdx, color, dash, lm, v, verts[i + 1], v.bulge || 0);
        } else if (closed && n > 2) {
          emitBulgeSeg(layerIdx, color, dash, lm, v, verts[0], v.bulge || 0);
        }
      }
      return;
    }

    if (type === 'CIRCLE') {
      const c = ent.center;
      if (!c || !ent.radius) return;
      const om = ocsMatrix(ent.extrusionDirection);
      const lm = om ? mul(m, om) : m;
      addSnap(tx(lm, c.x, c.y), ty(lm, c.x, c.y));
      emitArc(layerIdx, color, dash, lm, c.x, c.y, ent.radius, 0, TAU, true);
      return;
    }

    if (type === 'ARC') {
      const c = ent.center;
      if (!c || !ent.radius) return;
      const om = ocsMatrix(ent.extrusionDirection);
      const lm = om ? mul(m, om) : m;
      addSnap(tx(lm, c.x, c.y), ty(lm, c.x, c.y));
      emitArc(layerIdx, color, dash, lm, c.x, c.y, ent.radius, ent.startAngle || 0, ent.endAngle || TAU, true);
      return;
    }

    if (type === 'ELLIPSE') {
      const c = ent.center, maj = ent.majorAxisEndPoint;
      if (!c || !maj) return;
      const rx = Math.hypot(maj.x, maj.y);
      const ry = rx * (ent.axisRatio ?? 1);
      if (rx <= 0) return;
      const phi = Math.atan2(maj.y, maj.x);
      const a0 = ent.startAngle ?? 0;
      const a1 = ent.endAngle ?? TAU;
      let sweep = a1 - a0;
      while (sweep <= 0) sweep += TAU;
      const steps = Math.max(16, Math.min(96, Math.ceil((sweep / TAU) * 64)));
      const cp = Math.cos(phi), sp = Math.sin(phi);
      let px, py;
      for (let i = 0; i <= steps; i++) {
        const t = a0 + (sweep * i) / steps;
        const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
        const wx = c.x + ex * cp - ey * sp;
        const wy = c.y + ex * sp + ey * cp;
        const sx = tx(m, wx, wy), sy = ty(m, wx, wy);
        if (i > 0) addSeg(layerIdx, color, dash, px, py, sx, sy);
        px = sx; py = sy;
      }
      addSnap(tx(m, c.x, c.y), ty(m, c.x, c.y));
      return;
    }

    if (type === 'SPLINE') {
      const pts = ent.controlPoints?.length >= 2 ? ent.controlPoints : ent.fitPoints;
      if (!pts || pts.length < 2) return;
      const deg = Math.min(ent.degree || 3, pts.length - 1);
      const knots = ent.knots;
      if (knots && knots.length >= pts.length + deg + 1) {
        const tMin = knots[deg], tMax = knots[pts.length];
        const steps = Math.max(16, Math.min(128, pts.length * 8));
        let px, py;
        for (let i = 0; i <= steps; i++) {
          const t = tMin + ((tMax - tMin) * i) / steps;
          const [wx, wy] = evalBSpline(t, deg, pts, knots);
          const sx = tx(m, wx, wy), sy = ty(m, wx, wy);
          if (i > 0) addSeg(layerIdx, color, dash, px, py, sx, sy);
          px = sx; py = sy;
        }
      } else {
        for (let i = 0; i + 1 < pts.length; i++) {
          addSeg(
            layerIdx, color, dash,
            tx(m, pts[i].x, pts[i].y), ty(m, pts[i].x, pts[i].y),
            tx(m, pts[i + 1].x, pts[i + 1].y), ty(m, pts[i + 1].x, pts[i + 1].y)
          );
        }
      }
      return;
    }

    if (type === 'SOLID' || type === '3DFACE') {
      const c1 = ent.corner1, c2 = ent.corner2, c3 = ent.corner3, c4 = ent.corner4;
      if (!c1 || !c2 || !c3) return;
      // AutoCAD SOLID orders corners as 1-2-4-3 (bowtie); 3DFACE is 1-2-3-4
      const order = type === 'SOLID' && c4 ? [c1, c2, c4, c3] : (c4 ? [c1, c2, c3, c4] : [c1, c2, c3]);
      const pts = new Float32Array(order.length * 2);
      for (let i = 0; i < order.length; i++) {
        const sx = tx(m, order[i].x, order[i].y);
        const sy = ty(m, order[i].x, order[i].y);
        pts[i * 2] = sx; pts[i * 2 + 1] = sy;
        expandBounds(sx, sy);
      }
      if (type === 'SOLID') {
        fills.push({ layer: layerIdx, color, pts });
      } else {
        for (let i = 0; i < order.length; i++) {
          const j = (i + 1) % order.length;
          addSeg(layerIdx, color, dash, pts[i * 2], pts[i * 2 + 1], pts[j * 2], pts[j * 2 + 1]);
        }
      }
      return;
    }

    if (type === 'HATCH') {
      const paths = ent.boundaryPaths;
      if (!paths || !paths.length) return;
      const om = ocsMatrix(ent.extrusionDirection);
      const lm = om ? mul(m, om) : m;
      const isSolid = ent.solidFill === 1;
      for (const path of paths) {
        if (path.vertices && path.vertices.length >= 2) {
          const vs = path.vertices;
          const polyPts = [];
          for (let i = 0; i < vs.length; i++) {
            const p1 = vs[i], p2 = vs[(i + 1) % vs.length];
            const x1 = tx(lm, p1.x, p1.y), y1 = ty(lm, p1.x, p1.y);
            polyPts.push(x1, y1);
            if (!isSolid && (i + 1 < vs.length || path.isClosed)) {
              emitBulgeSeg(layerIdx, color, dash, lm, p1, p2, p1.bulge || 0);
            }
          }
          if (isSolid && polyPts.length >= 6) {
            const f = new Float32Array(polyPts);
            fills.push({ layer: layerIdx, color, pts: f });
            for (let i = 0; i < f.length; i += 2) expandBounds(f[i], f[i + 1]);
          }
        } else if (path.edges && path.edges.length) {
          const polyPts = [];
          for (const edge of path.edges) {
            if (edge.type === 1 && edge.start && edge.end) {
              const x1 = tx(lm, edge.start.x, edge.start.y), y1 = ty(lm, edge.start.x, edge.start.y);
              const x2 = tx(lm, edge.end.x, edge.end.y), y2 = ty(lm, edge.end.x, edge.end.y);
              polyPts.push(x1, y1, x2, y2);
              if (!isSolid) addSeg(layerIdx, color, dash, x1, y1, x2, y2);
            } else if (edge.type === 2 && edge.center && edge.radius) {
              emitArc(layerIdx, color, dash, lm, edge.center.x, edge.center.y, edge.radius, edge.startAngle || 0, edge.endAngle || TAU, edge.isCCW !== false);
            }
          }
          if (isSolid && polyPts.length >= 6) {
            const f = new Float32Array(polyPts);
            fills.push({ layer: layerIdx, color, pts: f });
          }
        }
      }
      return;
    }

    if (type === 'TEXT' || type === 'ATTRIB' || type === 'ATTDEF') {
      if (type === 'ATTDEF' && (ent.flags & 1)) return; // invisible attdef
      const raw = ent.text;
      if (!raw) return;
      const font = styleFont.get((ent.styleName || '').toUpperCase()) || '';
      const text = decodeCadText(raw, encMode, ent.styleName || '', font);
      if (!text) return;
      const p = (ent.halign || ent.valign) && ent.endPoint ? ent.endPoint : ent.startPoint;
      if (!p) return;
      const om = ocsMatrix(ent.extrusionDirection);
      const lm = om ? mul(m, om) : m;
      const wx = tx(lm, p.x, p.y), wy = ty(lm, p.x, p.y);
      const scaleLen = Math.hypot(lm[0], lm[1]) || 1;
      const h = (ent.textHeight || 2.5) * scaleLen;
      const rAngle = (ent.rotation || 0) + Math.atan2(lm[1], lm[0]);
      const align = ent.halign === 1 || ent.halign === 4 ? 'center' : (ent.halign === 2 ? 'right' : 'left');
      texts.push({ layer: layerIdx, color, text, x: wx, y: wy, h, rot: rAngle, align });
      expandBounds(wx, wy);
      return;
    }

    if (type === 'MTEXT') {
      const raw = ent.text;
      if (!raw || !ent.insertionPoint) return;
      const font = styleFont.get((ent.styleName || '').toUpperCase()) || '';
      const text = decodeCadText(raw, encMode, ent.styleName || '', font);
      if (!text) return;
      const p = ent.insertionPoint;
      const wx = tx(m, p.x, p.y), wy = ty(m, p.x, p.y);
      const scaleLen = Math.hypot(m[0], m[1]) || 1;
      const h = (ent.textHeight || 2.5) * scaleLen;
      let rAngle = ent.rotation || 0;
      if (!rAngle && ent.direction && (ent.direction.x || ent.direction.y)) {
        rAngle = Math.atan2(ent.direction.y, ent.direction.x);
      }
      rAngle += Math.atan2(m[1], m[0]);
      const ap = ent.attachmentPoint || 1;
      const align = (ap === 2 || ap === 5 || ap === 8) ? 'center' : ((ap === 3 || ap === 6 || ap === 9) ? 'right' : 'left');
      texts.push({ layer: layerIdx, color, text, x: wx, y: wy, h, rot: rAngle, align });
      expandBounds(wx, wy);
      return;
    }

    if (type === 'LEADER') {
      const vs = ent.vertices;
      if (!vs || vs.length < 2) return;
      for (let i = 0; i + 1 < vs.length; i++) {
        addSeg(
          layerIdx, color, dash,
          tx(m, vs[i].x, vs[i].y), ty(m, vs[i].x, vs[i].y),
          tx(m, vs[i + 1].x, vs[i + 1].y), ty(m, vs[i + 1].x, vs[i + 1].y)
        );
      }
      return;
    }

    if (type === 'DIMENSION') {
      // AutoCAD stores pre-rendered dimension geometry inside an anonymous block (*D1, *D2...)
      const blk = ent.name ? blocks.get(ent.name) : null;
      if (blk && blk.entities?.length) {
        const bp = blk.basePoint || { x: 0, y: 0 };
        const bm = mul(m, tr(-bp.x, -bp.y));
        for (const sub of blk.entities) {
          walkEntity(sub, bm, layerIdx, color, dash, depth + 1);
        }
        return;
      }
      // Fallback if block missing
      if (ent.subDefinitionPoint1 && ent.subDefinitionPoint2) {
        const a = ent.subDefinitionPoint1, b = ent.subDefinitionPoint2;
        addSeg(layerIdx, color, dash, tx(m, a.x, a.y), ty(m, a.x, a.y), tx(m, b.x, b.y), ty(m, b.x, b.y));
      }
      return;
    }

    if (type === 'INSERT') {
      const blk = ent.name ? blocks.get(ent.name) : null;
      if (blk && blk.entities?.length) {
        const ip = ent.insertionPoint || { x: 0, y: 0 };
        const sx = ent.xScale || 1, sy = ent.yScale || 1;
        const angle = ent.rotation || 0;
        const bp = blk.basePoint || { x: 0, y: 0 };
        const rows = Math.max(1, ent.rowCount || 1);
        const cols = Math.max(1, ent.columnCount || 1);
        const rSp = ent.rowSpacing || 0, cSp = ent.columnSpacing || 0;
        const om = ocsMatrix(ent.extrusionDirection);
        const baseM = om ? mul(m, om) : m;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const ox = c * cSp, oy = r * rSp;
            const ca = Math.cos(angle), sa = Math.sin(angle);
            const px = ip.x + ox * ca - oy * sa;
            const py = ip.y + ox * sa + oy * ca;
            const bm = mul(baseM, mul(tr(px, py), mul(rot(angle), mul(sc(sx, sy), tr(-bp.x, -bp.y)))));
            for (const sub of blk.entities) {
              walkEntity(sub, bm, layerIdx, color, dash, depth + 1);
            }
          }
        }
      }
      if (ent.attribs?.length) {
        for (const att of ent.attribs) {
          walkEntity(att, m, layerIdx, color, dash, depth + 1);
        }
      }
    }
  }

  const rootEntities = db?.entities || [];
  for (const ent of rootEntities) {
    walkEntity(ent, I, 0, FG, 0, 0);
  }

  // Finalize transferable stroke arrays
  const strokes = [];
  const transfer = [];
  for (const [key, bucket] of strokeMap.entries()) {
    const [layerStr, colorStr, dashStr] = key.split('|');
    const pts = bucket.trim();
    strokes.push({
      layer: Number(layerStr),
      color: Number(colorStr),
      dash: Number(dashStr),
      pts,
    });
    transfer.push(pts.buffer);
  }

  for (const f of fills) {
    transfer.push(f.pts.buffer);
  }

  const snaps = snapBuf.slice(0, snapLen);
  transfer.push(snaps.buffer);

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 100; maxY = 100;
  }

  const scene = {
    layers,
    strokes,
    fills,
    texts,
    snaps,
    bounds: { minX, minY, maxX, maxY },
    info: {
      entityCount,
      segmentCount: Math.floor(totalFloats / 4),
      textCount: texts.length,
      layerCount: layers.length,
      snapCount: Math.floor(snapLen / 2),
      truncated,
    },
  };

  return { scene, transfer };
}
