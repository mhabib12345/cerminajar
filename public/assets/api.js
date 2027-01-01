/**
 * Wrapper API Frontend -> Cloudflare Worker (/api) -> GAS
 * Dioptimasi dengan:
 * 1. Cache GET di memori + sessionStorage (perpindahan tab instan)
 * 2. Deduplikasi request GET yang sedang berjalan (in-flight)
 * 3. Invalidasi cache terarah setiap kali ada operasi simpan/hapus (POST)
 * 4. Kompresi foto Canvas API & Blob CSV (;)
 */
const API_BASE = '/api';
const MAX_RAW_PHOTO_BYTES = 10 * 1024 * 1024;
const CACHE_PREFIX = 'ca_cache_v1:';
const CACHE_TTL_MS = 120 * 1000; // 2 menit cache segar

const memCache = new Map();
const inFlight = new Map();

const INVALIDATE_MAP = {
  saveJurnal: ['listJurnal', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  deleteJurnal: ['listJurnal', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  uploadFoto: ['listJurnal'],
  saveJadwal: ['listJadwal'],
  saveJadwalBatch: ['listJadwal'],
  deleteJadwal: ['listJadwal'],
  importSiswa: ['listSiswa'],
  saveTemplate: ['listTemplate'],
  deleteTemplate: ['listTemplate'],
  saveRencana: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  saveRencanaBatch: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  reorderRencana: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  deleteRencana: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  deleteRencanaBatch: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  importRencana: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  copyRencanaSemester: ['listRencana', 'dashboardSummary', 'progressTP', 'progressKelasMapel', 'pertemuanBelum'],
  savePengaturan: ['getPengaturan'],
  saveKegiatanKustom: ['listKegiatanKustom'],
  deleteKegiatanKustom: ['listKegiatanKustom'],
  applyPresetKegiatan: ['listKegiatanKustom'],
};

function makeCacheKey(action, params = {}) {
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return `${action}?${entries.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}`;
}

function readCache(key) {
  const now = Date.now();
  const mem = memCache.get(key);
  if (mem && now - mem.ts < CACHE_TTL_MS) return mem.data;
  try {
    const raw = sessionStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && now - parsed.ts < CACHE_TTL_MS) {
      memCache.set(key, parsed);
      return parsed.data;
    }
    sessionStorage.removeItem(CACHE_PREFIX + key);
  } catch { /* abaikan */ }
  return null;
}

function writeCache(key, data) {
  const entry = { ts: Date.now(), data };
  memCache.set(key, entry);
  try {
    sessionStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch { /* abaikan bila kuota penuh */ }
}

function invalidateActions(actions = []) {
  if (!actions.length) return;
  for (const k of Array.from(memCache.keys())) {
    if (actions.some((a) => k.startsWith(a + '?'))) memCache.delete(k);
  }
  try {
    const toDel = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const sk = sessionStorage.key(i);
      if (sk && sk.startsWith(CACHE_PREFIX)) {
        const inner = sk.slice(CACHE_PREFIX.length);
        if (actions.some((a) => inner.startsWith(a + '?'))) toDel.push(sk);
      }
    }
    toDel.forEach((sk) => sessionStorage.removeItem(sk));
  } catch { /* abaikan */ }
}

export function clearApiCache() {
  memCache.clear();
  try {
    const toDel = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const sk = sessionStorage.key(i);
      if (sk && sk.startsWith(CACHE_PREFIX)) toDel.push(sk);
    }
    toDel.forEach((sk) => sessionStorage.removeItem(sk));
  } catch { /* abaikan */ }
}

async function req(method, action, { params = {}, body = null, skipCache = false } = {}) {
  const url = new URL(`${window.location.origin}${API_BASE}`);
  url.searchParams.set('action', action);

  if (method === 'GET') {
    const cacheKey = makeCacheKey(action, params);
    if (!skipCache && action !== 'exportCSV') {
      const hit = readCache(cacheKey);
      if (hit !== null) return hit;
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);
    }
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    });
    const p = fetch(url.toString(), { method: 'GET' })
      .then((res) => res.json().catch(() => ({ status: 'err', message: `HTTP ${res.status}` })))
      .then((json) => {
        if (json.status !== 'ok') throw new Error(json.message || 'Gagal memproses permintaan.');
        if (action !== 'exportCSV') writeCache(cacheKey, json.data);
        return json.data;
      })
      .finally(() => { inFlight.delete(cacheKey); });

    if (action !== 'exportCSV') inFlight.set(cacheKey, p);
    return p;
  }

  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body || {}),
  };
  const res = await fetch(url.toString(), init);
  const json = await res.json().catch(() => ({ status: 'err', message: `HTTP ${res.status}` }));
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memproses permintaan.');
  invalidateActions(INVALIDATE_MAP[action] || []);
  return json.data;
}

export const api = {
  clearCache: clearApiCache,

  listJurnal: (params, opts) => req('GET', 'listJurnal', { params, ...opts }),
  saveJurnal: (body) => req('POST', 'saveJurnal', { body }),
  deleteJurnal: (id) => req('POST', 'deleteJurnal', { body: { id } }),

  listJadwal: (opts) => req('GET', 'listJadwal', { ...opts }),
  saveJadwal: (body) => req('POST', 'saveJadwal', { body }),
  saveJadwalBatch: (items) => req('POST', 'saveJadwalBatch', { body: { items } }),
  deleteJadwal: (hari, jam_ke) => req('POST', 'deleteJadwal', { body: { hari, jam_ke } }),

  listSiswa: (params, opts) => req('GET', 'listSiswa', { params, ...opts }),
  importSiswa: (csvText) => req('POST', 'importSiswa', { body: { csvText } }),

  listTemplate: (opts) => req('GET', 'listTemplate', { ...opts }),
  saveTemplate: (body) => req('POST', 'saveTemplate', { body }),
  deleteTemplate: (nama) => req('POST', 'deleteTemplate', { body: { nama } }),

  listRencana: (params, opts) => req('GET', 'listRencana', { params, ...opts }),
  saveRencana: (body) => req('POST', 'saveRencana', { body }),
  saveRencanaBatch: (items) => req('POST', 'saveRencanaBatch', { body: { items } }),
  reorderRencana: (order) => req('POST', 'reorderRencana', { body: { order } }),
  deleteRencana: (id_rencana) => req('POST', 'deleteRencana', { body: { id_rencana } }),
  deleteRencanaBatch: (ids) => req('POST', 'deleteRencanaBatch', { body: { ids } }),
  importRencana: (csvText, semester) => req('POST', 'importRencana', { body: { csvText, semester } }),
  copyRencanaSemester: (body) => req('POST', 'copyRencanaSemester', { body }),

  dashboardSummary: (params, opts) => req('GET', 'dashboardSummary', { params, ...opts }),
  progressKelasMapel: (params, opts) => req('GET', 'progressKelasMapel', { params, ...opts }),
  progressTP: (params, opts) => req('GET', 'progressTP', { params, ...opts }),
  pertemuanBelum: (params, opts) => req('GET', 'pertemuanBelum', { params, ...opts }),

  getPengaturan: (opts) => req('GET', 'getPengaturan', { ...opts }),
  savePengaturan: (body) => req('POST', 'savePengaturan', { body }),

  listKegiatanKustom: (opts) => req('GET', 'listKegiatanKustom', { ...opts }),
  saveKegiatanKustom: (body) => req('POST', 'saveKegiatanKustom', { body }),
  deleteKegiatanKustom: (id) => req('POST', 'deleteKegiatanKustom', { body: { id } }),
  applyPresetKegiatan: (preset) => req('POST', 'applyPresetKegiatan', { body: { preset } }),

  uploadFoto: (body) => req('POST', 'uploadFoto', { body }),
  exportCSV: (params) => req('GET', 'exportCSV', { params, skipCache: true }),
};

/** Validasi <= 10 MB & kompres via Canvas API ke JPEG <= 1280px quality 0.75 */
export async function compressImageToBase64(file, maxWidth = 1280, quality = 0.75) {
  if (!file || !file.type.startsWith('image/')) throw new Error('File harus berupa gambar.');
  if (file.size > MAX_RAW_PHOTO_BYTES) throw new Error('Ukuran foto maksimal 10 MB.');
  const dataUrl = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('Gagal membaca file.'));
    r.readAsDataURL(file);
  });
  const img = await new Promise((res, rej) => {
    const el = new Image();
    el.onload = () => res(el);
    el.onerror = () => rej(new Error('Gambar rusak.'));
    el.src = dataUrl;
  });
  let { width, height } = img;
  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').drawImage(img, 0, 0, width, height);
  const url = canvas.toDataURL('image/jpeg', quality);
  return { mimeType: 'image/jpeg', base64Data: url.split(',')[1] || '', previewUrl: url };
}

export function downloadCsvBlob(filename, csvText) {
  const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
