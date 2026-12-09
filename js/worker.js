// Web Worker: parses DWG/DXF off the main thread via LibreDWG WASM and builds batched geometry.
import { LibreDwg, Dwg_File_Type } from '../lib/dist/libredwg-web.js';
import { buildScene } from './geometry.js';

let libPromise = null;
let cachedDb = null;
let cachedMeta = null;

function getLib() {
  if (!libPromise) {
    libPromise = LibreDwg.create();
  }
  return libPromise;
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'init') {
    try {
      await getLib();
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', msg: 'Không tải được lõi LibreDWG WASM: ' + (err?.message || err) });
    }
    return;
  }

  if (msg.type === 'rebuild') {
    if (!cachedDb) return;
    try {
      const { scene, transfer } = buildScene(cachedDb, msg.opts || {});
      Object.assign(scene.info, cachedMeta);
      self.postMessage({ type: 'done', scene, rebuild: true }, transfer);
    } catch (err) {
      self.postMessage({ type: 'error', msg: String(err?.message || err) });
    }
    return;
  }

  if (msg.type !== 'open') return;
  const { buf, name, opts = {} } = msg;

  try {
    const t0 = performance.now();
    self.postMessage({ type: 'progress', msg: 'Đang nạp lõi WASM...' });
    const lib = await getLib();

    const headBytes = new Uint8Array(buf, 0, Math.min(buf.byteLength, 32));
    const headStr = String.fromCharCode(...headBytes);
    const isDwg = /^AC10\d\d/.test(headStr) || /^AC1\.\d/.test(headStr) || /^AC2\.\d\d/.test(headStr);
    const fileType = isDwg ? Dwg_File_Type.DWG : Dwg_File_Type.DXF;
    const version = isDwg ? headStr.slice(0, 6) : 'DXF';

    self.postMessage({ type: 'progress', msg: `Đang giải mã ${version} (${(buf.byteLength / 1048576).toFixed(2)} MB)...` });
    const dwgPtr = lib.dwg_read_data(buf, fileType);
    if (!dwgPtr) {
      throw new Error('Không đọc được file bản vẽ (định dạng không hỗ trợ hoặc file hỏng).');
    }

    self.postMessage({ type: 'progress', msg: 'Đang chuyển đổi dữ liệu đối tượng...' });
    const db = lib.convert(dwgPtr);
    lib.dwg_free(dwgPtr);

    cachedDb = db;
    cachedMeta = {
      fileName: name,
      fileSize: buf.byteLength,
      version,
      parseMs: Math.round(performance.now() - t0),
    };

    self.postMessage({ type: 'progress', msg: 'Đang dựng hình học 2D...' });
    const { scene, transfer } = buildScene(db, opts);
    Object.assign(scene.info, cachedMeta);
    scene.info.totalMs = Math.round(performance.now() - t0);

    self.postMessage({ type: 'done', scene, rebuild: false }, transfer);
  } catch (err) {
    self.postMessage({ type: 'error', msg: err?.message || String(err) });
  }
};
