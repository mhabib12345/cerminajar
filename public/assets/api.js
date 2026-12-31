/**
 * Wrapper API Frontend -> Cloudflare Pages Function (/api) -> GAS
 * Tanpa token/login server (single teacher); termasuk kompresi Canvas & Blob CSV (;)
 */
const API_BASE = '/api';
const MAX_RAW_PHOTO_BYTES = 10 * 1024 * 1024;

async function req(method, action, { params = {}, body = null } = {}) {
  const url = new URL(`${window.location.origin}${API_BASE}`);
  url.searchParams.set('action', action);
  if (method === 'GET') {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    });
  }
  const init = { method };
  if (method === 'POST') {
    init.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
    init.body = JSON.stringify(body || {});
  }
  const res = await fetch(url.toString(), init);
  const json = await res.json().catch(() => ({ status: 'err', message: `HTTP ${res.status}` }));
  if (json.status !== 'ok') throw new Error(json.message || 'Gagal memproses permintaan.');
  return json.data;
}

export const api = {
  listJurnal: (params) => req('GET', 'listJurnal', { params }),
  saveJurnal: (body) => req('POST', 'saveJurnal', { body }),
  deleteJurnal: (id) => req('POST', 'deleteJurnal', { body: { id } }),

  listJadwal: () => req('GET', 'listJadwal'),
  saveJadwal: (body) => req('POST', 'saveJadwal', { body }),
  deleteJadwal: (hari, jam_ke) => req('POST', 'deleteJadwal', { body: { hari, jam_ke } }),

  listSiswa: (params) => req('GET', 'listSiswa', { params }),
  importSiswa: (csvText) => req('POST', 'importSiswa', { body: { csvText } }),

  listTemplate: () => req('GET', 'listTemplate'),
  saveTemplate: (body) => req('POST', 'saveTemplate', { body }),
  deleteTemplate: (nama) => req('POST', 'deleteTemplate', { body: { nama } }),

  listRencana: (params) => req('GET', 'listRencana', { params }),
  saveRencana: (body) => req('POST', 'saveRencana', { body }),
  deleteRencana: (id_rencana) => req('POST', 'deleteRencana', { body: { id_rencana } }),
  importRencana: (csvText, semester) => req('POST', 'importRencana', { body: { csvText, semester } }),
  copyRencanaSemester: (body) => req('POST', 'copyRencanaSemester', { body }),

  dashboardSummary: (params) => req('GET', 'dashboardSummary', { params }),
  progressKelasMapel: (params) => req('GET', 'progressKelasMapel', { params }),
  progressTP: (params) => req('GET', 'progressTP', { params }),
  pertemuanBelum: (params) => req('GET', 'pertemuanBelum', { params }),

  getPengaturan: () => req('GET', 'getPengaturan'),
  savePengaturan: (body) => req('POST', 'savePengaturan', { body }),

  listKegiatanKustom: () => req('GET', 'listKegiatanKustom'),
  saveKegiatanKustom: (body) => req('POST', 'saveKegiatanKustom', { body }),
  deleteKegiatanKustom: (id) => req('POST', 'deleteKegiatanKustom', { body: { id } }),
  applyPresetKegiatan: (preset) => req('POST', 'applyPresetKegiatan', { body: { preset } }),

  uploadFoto: (body) => req('POST', 'uploadFoto', { body }),
  exportCSV: (params) => req('GET', 'exportCSV', { params }),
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
