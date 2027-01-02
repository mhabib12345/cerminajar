/**
 * Controller Utama CerminAjar (Single Teacher + Rotary Dial PIN + Custom Theme)
 */
import { api } from './api.js';

export const APP_CONFIG = {
  MAPEL_LIST: [
    'Matematika', 'B.Indonesia', 'B.Inggris', 'IPA', 'IPS', 'PPKn',
    'Informatika', 'PJOK', 'Seni Budaya', 'Prakarya', 'B.Daerah', 'Agama', 'BK',
  ],
  KELAS_LIST: [
    'VII-A', 'VII-B', 'VII-C', 'VII-D', 'VII-E', 'VII-F',
    'VIII-A', 'VIII-B', 'VIII-C', 'VIII-D', 'VIII-E', 'VIII-F',
    'IX-A', 'IX-B', 'IX-C', 'IX-D', 'IX-E', 'IX-F',
  ],
  SEMESTER_LIST: ['Ganjil 2026/2027', 'Genap 2026/2027'],
  HARI_LIST: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
  FONT_MAP: {
    Inter: '"Inter", system-ui, sans-serif',
    'Plus Jakarta Sans': '"Plus Jakarta Sans", system-ui, sans-serif',
    Nunito: '"Nunito", system-ui, sans-serif',
    'System UI': 'system-ui, -apple-system, sans-serif',
  },
};

const TITLES = {
  dashboard: 'Dashboard',
  jurnal: 'Jurnal Mengajar',
  jadwal: 'Jadwal Mengajar',
  rencana: 'Master TP & Materi',
  rekap: 'Rekap & Laporan',
  pengaturan: 'Pengaturan & Jam',
};

const PENG_CACHE_KEY = 'cerminajar_pengaturan_v1';
const PENG_DIRTY_KEY = 'cerminajar_pengaturan_dirty';

const DEFAULT_PENGATURAN = {
  durasi_jam: '40',
  jumlah_jam: '8',
  jam_mulai: '07:00',
  istirahat: '[{"setelah_jam":3,"durasi":15,"nama":"Istirahat 1"},{"setelah_jam":6,"durasi":30,"nama":"Ishoma"}]',
  override_hari: '{"Jumat":{"durasi_jam":35,"jumlah_jam":6,"jam_mulai":"07:00"},"Sabtu":{"aktif":false}}',
  warna_dasar: '#3d2e22',
  warna_aksen: '#2f9e58',
  tema_tint: 'pastel',
  font: 'Inter',
  pin_login: '1234',
  mapel_default: 'Matematika',
  mapel_ampu: '',
  kelas_ampu: '',
  tahun_ajaran: '2026/2027',
  semester_jenis: 'Ganjil',
  semester_aktif: 'Ganjil 2026/2027',
};

export function normalizeTime(val, fallback = '07:00') {
  if (val === undefined || val === null || val === '') return fallback;
  const s = String(val).trim();
  const hm = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (hm) return `${hm[1].padStart(2, '0')}:${hm[2]}`;
  // Tangani kasus Google Sheets mengubah "07:00" menjadi Date string (mis. "Sat Dec 30 1899 07:00:00 GMT+0700" atau ISO)
  if (s.includes('1899') || s.includes('GMT') || s.includes('T')) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }
  const anyHm = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (anyHm) return `${anyHm[1].padStart(2, '0')}:${anyHm[2]}`;
  return fallback;
}

export function loadLocalPengaturan() {
  let cached = {};
  try {
    const raw = localStorage.getItem(PENG_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') cached = parsed;
    }
  } catch {
    cached = {};
  }
  const merged = { ...DEFAULT_PENGATURAN, ...cached };
  // Kompatibilitas mundur dengan kunci localStorage lama jika cache baru belum ada
  if (!cached.pin_login && localStorage.getItem('cerminajar_pin')) merged.pin_login = localStorage.getItem('cerminajar_pin');
  if (!cached.mapel_default && localStorage.getItem('cerminajar_mapel_default')) merged.mapel_default = localStorage.getItem('cerminajar_mapel_default');
  if (cached.kelas_ampu === undefined && localStorage.getItem('cerminajar_kelas_ampu') !== null) merged.kelas_ampu = localStorage.getItem('cerminajar_kelas_ampu') || '';
  if (cached.mapel_ampu === undefined && localStorage.getItem('cerminajar_mapel_ampu') !== null) merged.mapel_ampu = localStorage.getItem('cerminajar_mapel_ampu') || '';
  if (!cached.tema_tint && localStorage.getItem('cerminajar_tema_tint')) merged.tema_tint = localStorage.getItem('cerminajar_tema_tint');
  if (!cached.tahun_ajaran && localStorage.getItem('cerminajar_tahun_ajaran')) merged.tahun_ajaran = localStorage.getItem('cerminajar_tahun_ajaran');
  if (!cached.semester_jenis && localStorage.getItem('cerminajar_semester_jenis')) merged.semester_jenis = localStorage.getItem('cerminajar_semester_jenis');
  if (!cached.semester_aktif && localStorage.getItem('cerminajar_semester')) merged.semester_aktif = localStorage.getItem('cerminajar_semester');
  merged.jam_mulai = normalizeTime(merged.jam_mulai, '07:00');
  return merged;
}

export function saveLocalPengaturan(peng, { dirty } = {}) {
  const next = { ...loadLocalPengaturan(), ...(peng || {}) };
  next.jam_mulai = normalizeTime(next.jam_mulai, '07:00');
  try {
    localStorage.setItem(PENG_CACHE_KEY, JSON.stringify(next));
    if (next.pin_login) localStorage.setItem('cerminajar_pin', String(next.pin_login));
    if (next.mapel_default) localStorage.setItem('cerminajar_mapel_default', String(next.mapel_default));
    if (next.kelas_ampu !== undefined) localStorage.setItem('cerminajar_kelas_ampu', String(next.kelas_ampu));
    if (next.mapel_ampu !== undefined) localStorage.setItem('cerminajar_mapel_ampu', String(next.mapel_ampu));
    if (next.tema_tint) localStorage.setItem('cerminajar_tema_tint', String(next.tema_tint));
    if (next.tahun_ajaran) localStorage.setItem('cerminajar_tahun_ajaran', String(next.tahun_ajaran));
    if (next.semester_jenis) localStorage.setItem('cerminajar_semester_jenis', String(next.semester_jenis));
    if (next.semester_aktif) localStorage.setItem('cerminajar_semester', String(next.semester_aktif));
    if (dirty === true) localStorage.setItem(PENG_DIRTY_KEY, '1');
    else if (dirty === false) localStorage.removeItem(PENG_DIRTY_KEY);
  } catch {
    // Abaikan jika localStorage penuh / diblokir
  }
  return next;
}

export function isPengaturanDirty() {
  return localStorage.getItem(PENG_DIRTY_KEY) === '1';
}

const initialPengaturan = loadLocalPengaturan();

export const state = {
  unlocked: sessionStorage.getItem('cerminajar_unlocked') === '1',
  route: 'dashboard',
  semester: initialPengaturan.semester_aktif || 'Ganjil 2026/2027',
  pengaturan: initialPengaturan,
  prefillJurnal: null,
};



export function getSemesterOptions() {
  const ta = String(state.pengaturan.tahun_ajaran || '2026/2027').trim();
  const list = [`Ganjil ${ta}`, `Genap ${ta}`, ...APP_CONFIG.SEMESTER_LIST];
  if (state.semester && !list.includes(state.semester)) list.unshift(state.semester);
  return [...new Set(list)];
}

export function getKelasOptions() {
  const raw = String(state.pengaturan.kelas_ampu || '').trim();
  if (!raw) return APP_CONFIG.KELAS_LIST;
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : APP_CONFIG.KELAS_LIST;
}

export function getMapelOptions() {
  const raw = String(state.pengaturan.mapel_ampu || '').trim();
  if (!raw) return APP_CONFIG.MAPEL_LIST;
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : APP_CONFIG.MAPEL_LIST;
}


export function getJenjang(kelas) {
  const s = String(kelas || '').trim().toUpperCase();
  if (/^IX\b|^IX-|^9\b|^9[A-Z-]|KELAS\s*9/.test(s)) return '9';
  if (/^VIII\b|^VIII-|^8\b|^8[A-Z-]|KELAS\s*8/.test(s)) return '8';
  if (/^VII\b|^VII-|^7\b|^7[A-Z-]|KELAS\s*7/.test(s)) return '7';
  return s;
}

export function getSemesterJenis(sem) {
  return String(sem || '').toLowerCase().includes('genap') ? 'Genap' : 'Ganjil';
}

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toast(msg, type = 'info') {
  const box = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? 'toast-ok' : type === 'err' ? 'toast-err' : ''}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

export function confirmDialog(title, msg, okLabel = 'Ya, Hapus') {
  return new Promise((resolve) => {
    const dlg = document.getElementById('confirm-dialog');
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = msg;
    document.getElementById('confirm-ok-btn').textContent = okLabel;
    const onClose = () => { dlg.removeEventListener('close', onClose); resolve(dlg.returnValue === 'ok'); };
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  });
}

export function openDialog(title, nodeOrHtml) {
  const dlg = document.getElementById('form-dialog');
  document.getElementById('form-dialog-title').textContent = title;
  const body = document.getElementById('form-dialog-body');
  body.innerHTML = '';
  if (typeof nodeOrHtml === 'string') body.innerHTML = nodeOrHtml;
  else body.appendChild(nodeOrHtml);
  dlg.showModal();
  return dlg;
}

export function closeDialog() {
  const dlg = document.getElementById('form-dialog');
  if (dlg.open) dlg.close();
}


export function openPhotoLightbox(url) {
  if (!url) return;
  const dlg = document.getElementById('photo-dialog');
  const img = document.getElementById('photo-zoom-img');
  const lbl = document.getElementById('photo-zoom-label');
  const stage = document.getElementById('photo-stage');
  const openNew = document.getElementById('photo-open-new');

  let scale = 1, tx = 0, ty = 0;
  let dragging = false, sx = 0, sy = 0;

  const apply = (animate = false) => {
    img.style.transition = animate ? 'transform 0.18s ease' : 'none';
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    lbl.textContent = `${Math.round(scale * 100)}%`;
  };
  const setScale = (next) => {
    scale = Math.max(1, Math.min(4, next));
    if (scale === 1) { tx = 0; ty = 0; }
    apply(true);
  };

  img.src = url;
  openNew.href = url;
  scale = 1; tx = 0; ty = 0;
  apply(false);

  document.getElementById('photo-zoom-in').onclick = () => setScale(scale + 0.5);
  document.getElementById('photo-zoom-out').onclick = () => setScale(scale - 0.5);
  document.getElementById('photo-zoom-reset').onclick = () => setScale(1);
  document.getElementById('photo-close').onclick = () => dlg.close();

  img.ondblclick = () => setScale(scale > 1 ? 1 : 2);
  stage.onwheel = (ev) => {
    ev.preventDefault();
    setScale(scale + (ev.deltaY < 0 ? 0.3 : -0.3));
  };
  stage.onpointerdown = (ev) => {
    if (scale <= 1) return;
    dragging = true;
    sx = ev.clientX - tx;
    sy = ev.clientY - ty;
    stage.setPointerCapture(ev.pointerId);
  };
  stage.onpointermove = (ev) => {
    if (!dragging) return;
    tx = ev.clientX - sx;
    ty = ev.clientY - sy;
    apply(false);
  };
  stage.onpointerup = () => { dragging = false; };
  stage.onpointercancel = () => { dragging = false; };

  dlg.showModal();
}

function hexToRgb_(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
  if (!m) return { r: 61, g: 46, b: 34 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function mixHex_(hex, targetHex, ratio) {
  const a = hexToRgb_(hex), b = hexToRgb_(targetHex);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + c(a.r + (b.r - a.r) * ratio) + c(a.g + (b.g - a.g) * ratio) + c(a.b + (b.b - a.b) * ratio);
}
function luminance_(hex) {
  const { r, g, b } = hexToRgb_(hex);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function applyVisualTheme(peng = state.pengaturan) {
  const root = document.documentElement;
  const isDark = root.getAttribute('data-theme') === 'dark';
  const base = /^#[0-9a-fA-F]{6}$/.test(String(peng.warna_dasar || '')) ? peng.warna_dasar : '#3d2e22';
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(peng.warna_aksen || '')) ? peng.warna_aksen : '#2f9e58';
  const st = root.style;
  const isDarkColor = (hex) => luminance_(hex) < 0.42;

  const tint = peng.tema_tint || 'pastel';
  root.dataset.tint = tint;
  let pastelHex = '#ead9c7';
  let primaryHex = base;

  if (isDark) {
    // Pastikan warna teks utama (--primary) cukup terang di atas kartu mode gelap
    const baseLum = luminance_(base);
    primaryHex = baseLum < 0.12 ? mixHex_(base, '#ffffff', 0.62)
      : baseLum < 0.25 ? mixHex_(base, '#ffffff', 0.48)
      : base;
    st.setProperty('--primary', primaryHex);
    st.setProperty('--primary-mid', mixHex_(primaryHex, '#ffffff', 0.22));
    st.setProperty('--on-primary', isDarkColor(primaryHex) ? '#ffffff' : '#14110f');
    st.setProperty('--outer-bg', '#0d0b09');
    if (tint === 'netral') {
      pastelHex = '#1f1a16';
      st.setProperty('--primary-soft', '#26201a');
    } else if (tint === 'pekat') {
      pastelHex = mixHex_(base, '#000000', 0.22);
      st.setProperty('--primary-soft', mixHex_(base, '#14110f', 0.72));
    } else {
      pastelHex = mixHex_(base, '#1a1511', 0.62);
      st.setProperty('--primary-soft', mixHex_(base, '#14110f', 0.78));
    }
  } else {
    primaryHex = base;
    st.setProperty('--primary', primaryHex);
    st.setProperty('--primary-mid', isDarkColor(base) ? mixHex_(base, '#ffffff', 0.30) : mixHex_(base, '#000000', 0.22));
    st.setProperty('--on-primary', isDarkColor(primaryHex) ? '#ffffff' : '#1a1a1a');
    if (tint === 'netral') {
      pastelHex = '#ffffff';
      st.setProperty('--primary-soft', '#f5f4f2');
      st.setProperty('--outer-bg', '#f7f6f4');
    } else if (tint === 'pekat') {
      pastelHex = base;
      st.setProperty('--primary-soft', mixHex_(base, '#ffffff', 0.90));
      st.setProperty('--outer-bg', mixHex_(base, '#ffffff', 0.94));
    } else {
      pastelHex = mixHex_(base, '#ffffff', 0.80);
      st.setProperty('--primary-soft', mixHex_(base, '#ffffff', 0.92));
      st.setProperty('--outer-bg', mixHex_(base, '#ffffff', 0.93));
    }
  }

  const onPastel = isDarkColor(pastelHex) ? '#ffffff' : '#1a1a1a';
  const onPastelMuted = isDarkColor(pastelHex) ? 'rgba(255,255,255,0.78)' : mixHex_(primaryHex, '#6b5e54', 0.35);
  st.setProperty('--pastel', pastelHex);
  st.setProperty('--topbar-text', onPastel);
  st.setProperty('--topbar-muted', onPastelMuted);
  st.setProperty('--on-pastel', onPastel);

  st.setProperty('--accent', accent);
  st.setProperty('--on-accent', isDarkColor(accent) ? '#ffffff' : '#14110f');
  if (peng.font && APP_CONFIG.FONT_MAP[peng.font]) {
    st.setProperty('--app-font', APP_CONFIG.FONT_MAP[peng.font]);
  }
  const tcMeta = document.querySelector('meta[name="theme-color"]');
  if (tcMeta) tcMeta.setAttribute('content', isDark ? '#14110f' : base);
  const badge = document.getElementById('semester-badge');
  if (badge) badge.textContent = peng.semester_aktif || state.semester;
}

/** Hitung timeline slot jam pelajaran & istirahat untuk hari tertentu */
export function buildDayTimeline(hari, pengaturan = state.pengaturan, kegiatan = []) {
  let ov = {};
  try { ov = JSON.parse(pengaturan.override_hari || '{}'); } catch {}
  const dayOv = ov[hari] || {};
  if (dayOv.aktif === false) return [];

  const durasiJam = Number(dayOv.durasi_jam || pengaturan.durasi_jam || 40);
  const jumlahJam = Number(dayOv.jumlah_jam || pengaturan.jumlah_jam || 8);
  const jamMulaiStr = normalizeTime(dayOv.jam_mulai || pengaturan.jam_mulai, '07:00');
  let istirahatList = [];
  try { istirahatList = JSON.parse(pengaturan.istirahat || '[]'); } catch {}

  const toMin = (hhmm) => {
    const [h, m] = String(hhmm || '07:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const fmt = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  const kgtDay = kegiatan.filter((k) => {
    const hs = String(k.hari || '').split(',').map((s) => s.trim());
    return (hs.includes(hari) || hs.includes('Semua')) && String(k.tampil_di_grid) !== 'false';
  });

  const timeline = [];
  let cursor = toMin(jamMulaiStr);

  for (let j = 1; j <= jumlahJam; j++) {
    // Sisipan/blokir sebelum jam ke-j
    kgtDay.filter((k) => k.waktu_mode === 'before_jam' && Number(k.jam_ke) === j).forEach((k) => {
      const dur = Number(k.durasi_menit || 15);
      timeline.push({ type: k.jenis === 'blokir' ? 'blokir' : 'kustom', label: k.nama, warna: k.warna, mulai: fmt(cursor), selesai: fmt(cursor + dur), jam_ke: j, catatan: k.catatan });
      cursor += dur;
    });

    const start = cursor;
    const end = cursor + durasiJam;
    cursor = end;

    // Cek kegiatan mode range yang overlap jam ini
    const blokRange = kgtDay.find((k) => k.jenis === 'blokir' && k.waktu_mode === 'range' && k.waktu_mulai && k.waktu_selesai && toMin(k.waktu_mulai) < end && toMin(k.waktu_selesai) > start);
    if (blokRange) {
      timeline.push({ type: 'blokir', label: blokRange.nama, warna: blokRange.warna, jam_ke: j, mulai: fmt(start), selesai: fmt(end), catatan: blokRange.catatan });
    } else {
      timeline.push({ type: 'pelajaran', jam_ke: j, mulai: fmt(start), selesai: fmt(end) });
    }

    // Istirahat setelah jam ke-j
    istirahatList.filter((i) => Number(i.setelah_jam) === j).forEach((i) => {
      const dur = Number(i.durasi || 15);
      timeline.push({ type: 'istirahat', label: i.nama || 'Istirahat', mulai: fmt(cursor), selesai: fmt(cursor + dur) });
      cursor += dur;
    });

    // Sisipan setelah jam ke-j
    kgtDay.filter((k) => k.waktu_mode === 'after_jam' && Number(k.jam_ke) === j).forEach((k) => {
      const dur = Number(k.durasi_menit || 15);
      timeline.push({ type: k.jenis === 'blokir' ? 'blokir' : 'kustom', label: k.nama, warna: k.warna, mulai: fmt(cursor), selesai: fmt(cursor + dur), jam_ke: j, catatan: k.catatan });
      cursor += dur;
    });
  }
  return timeline;
}

// ==================== ROTARY DIAL PIN ====================
let pinBuf = '';
const MAX_PIN = 6;
const MIN_PIN = 4;
const SLOTS = [
  { d: '1', angle: -5 }, { d: '2', angle: -34 }, { d: '3', angle: -63 },
  { d: '4', angle: -92 }, { d: '5', angle: -121 }, { d: '6', angle: -150 },
  { d: '7', angle: -179 }, { d: '8', angle: -208 }, { d: '9', angle: -237 },
  { d: '0', angle: -266 },
];
const norm = (x) => ((x % 360) + 360) % 360;

function updateDots() {
  document.querySelectorAll('#pin-dots .pin-dot').forEach((d, i) => d.classList.toggle('filled', i < pinBuf.length));
  const btn = document.getElementById('login-btn');
  if (btn) btn.disabled = pinBuf.length < MIN_PIN;
}

function checkPin() {
  const targetPin = String(state.pengaturan.pin_login || localStorage.getItem('cerminajar_pin') || '1234');
  if (pinBuf === targetPin) {
    state.unlocked = true;
    sessionStorage.setItem('cerminajar_unlocked', '1');
    pinBuf = '';
    updateDots();
    document.getElementById('login-view').hidden = true;
    document.getElementById('app-shell').hidden = false;
    loadRoute(window.location.hash.replace('#', '') || 'dashboard');
    toast('Selamat datang di CerminAjar', 'ok');
  } else {
    const dots = document.getElementById('pin-dots');
    dots.classList.remove('shake');
    void dots.offsetWidth;
    dots.classList.add('shake');
    const err = document.getElementById('login-error');
    err.textContent = 'PIN salah. (Default awal: 1234)';
    err.hidden = false;
    pinBuf = '';
    updateDots();
  }
}

function initRotaryDial() {
  const svg = document.getElementById('rotary-svg');
  const wheel = document.getElementById('rotary-wheel');
  const NS = 'http://www.w3.org/2000/svg';
  const LEVER = 46;
  let drag = null;

  const angleOf = (ev) => {
    const r = svg.getBoundingClientRect();
    return (Math.atan2(((ev.clientY - r.top) / r.height) * 300 - 150, ((ev.clientX - r.left) / r.width) * 300 - 150) * 180) / Math.PI;
  };
  const rotateTo = (deg, animMs = 320) => {
    wheel.style.transition = animMs ? `transform ${animMs}ms cubic-bezier(0.22,1,0.36,1)` : 'none';
    wheel.style.transform = `rotate(${deg}deg)`;
  };
  const pushDigit = (d) => {
    if (pinBuf.length >= MAX_PIN) return;
    pinBuf += d;
    document.getElementById('login-error').hidden = true;
    updateDots();
    const targetPin = String(state.pengaturan.pin_login || localStorage.getItem('cerminajar_pin') || '1234');
    if (pinBuf.length === targetPin.length) setTimeout(checkPin, 120);
  };

  SLOTS.forEach(({ d, angle }) => {
    const rad = (angle * Math.PI) / 180;
    const x = 150 + 92 * Math.cos(rad);
    const y = 150 + 92 * Math.sin(rad);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'dial-hole');
    g.setAttribute('data-digit', d);
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); c.setAttribute('r', '20');
    c.setAttribute('class', 'dial-hole-circle');
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', x.toFixed(1)); t.setAttribute('y', y.toFixed(1));
    t.setAttribute('class', 'dial-hole-text');
    t.textContent = d;
    g.append(c, t);
    g.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      svg.setPointerCapture(ev.pointerId);
      drag = { d, start: angleOf(ev), cur: 0, max: norm(LEVER - angle) };
      g.classList.add('is-active');
    });
    wheel.appendChild(g);
  });

  svg.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    let delta = norm(angleOf(ev) - drag.start);
    if (delta > 315) delta = 0;
    drag.cur = Math.min(delta, drag.max);
    rotateTo(drag.cur, 0);
  });
  const endDrag = () => {
    if (!drag) return;
    const { d, cur, max } = drag;
    drag = null;
    wheel.querySelectorAll('.is-active').forEach((el) => el.classList.remove('is-active'));
    if (cur >= max * 0.55) { rotateTo(0, 320); pushDigit(d); }
    else if (cur < 6) { rotateTo(max, 220); setTimeout(() => { rotateTo(0, 260); pushDigit(d); }, 190); }
    else rotateTo(0, 280);
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  document.getElementById('btn-pin-backspace').onclick = () => { pinBuf = pinBuf.slice(0, -1); updateDots(); };
  document.getElementById('login-btn').onclick = checkPin;

  const keyQueue = [];
  let keyAnimating = false;

  const playNextKeySpin = () => {
    if (keyAnimating || !keyQueue.length) return;
    if (document.getElementById('login-view').hidden || pinBuf.length >= MAX_PIN) {
      keyQueue.length = 0;
      return;
    }
    const digit = keyQueue.shift();
    const slot = SLOTS.find((s) => s.d === digit);
    if (!slot) { playNextKeySpin(); return; }

    keyAnimating = true;
    const max = norm(LEVER - slot.angle);
    const hole = wheel.querySelector(`.dial-hole[data-digit="${digit}"]`);
    const goMs = Math.min(260, Math.max(120, Math.round(max * 0.85)));
    const backMs = Math.min(240, Math.max(110, Math.round(max * 0.72)));

    if (hole) hole.classList.add('is-active');
    rotateTo(max, goMs);

    setTimeout(() => {
      pushDigit(digit);
      rotateTo(0, backMs);
      setTimeout(() => {
        if (hole) hole.classList.remove('is-active');
        keyAnimating = false;
        playNextKeySpin();
      }, backMs + 25);
    }, goMs + 50);
  };

  window.addEventListener('keydown', (ev) => {
    if (document.getElementById('login-view').hidden || !document.getElementById('splash-view').classList.contains('is-hidden')) return;
    if (/^[0-9]$/.test(ev.key)) {
      if (pinBuf.length + keyQueue.length >= MAX_PIN) return;
      keyQueue.push(ev.key);
      playNextKeySpin();
    } else if (ev.key === 'Backspace') {
      if (keyQueue.length) keyQueue.pop();
      else { pinBuf = pinBuf.slice(0, -1); updateDots(); }
    } else if (ev.key === 'Enter' && pinBuf.length >= MIN_PIN) {
      keyQueue.length = 0;
      checkPin();
    }
  });
}

// ==================== ROUTER ====================
export async function loadRoute(routeName) {
  const valid = TITLES[routeName] ? routeName : 'dashboard';
  state.route = valid;
  if (window.location.hash !== `#${valid}`) window.location.hash = `#${valid}`;
  document.getElementById('page-title').textContent = TITLES[valid];
  document.querySelectorAll('[data-route]').forEach((el) => el.classList.toggle('active', el.dataset.route === valid));

  const container = document.getElementById('page-container');
  container.innerHTML = `<div class="card"><div class="skeleton" style="width:45%"></div><div class="skeleton" style="width:90%"></div><div class="skeleton" style="width:70%"></div></div>`;

  try {
    const mod = await import(`./pages/${valid}.js?v=20270102c`);
    await mod.render(container, {
      state, api, config: APP_CONFIG, esc, todayStr, toast,
      confirmDialog, openDialog, closeDialog, openPhotoLightbox, getKelasOptions, getMapelOptions, getSemesterOptions, getJenjang, getSemesterJenis, navigate: loadRoute,
      applyVisualTheme, buildDayTimeline, loadLocalPengaturan, saveLocalPengaturan, isPengaturanDirty, normalizeTime,
    });
  } catch (err) {
    container.innerHTML = `<div class="card"><h3>Gagal memuat halaman</h3><p class="form-error">${esc(err.message)}</p></div>`;
  }
}

function toggleDarkMode() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('cerminajar_dark', next);
  ['btn-theme-toggle', 'btn-sb-theme'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = next === 'dark' ? '☀️' : '🌙';
  });
  applyVisualTheme();
}

function lockScreen() {
  state.unlocked = false;
  sessionStorage.removeItem('cerminajar_unlocked');
  pinBuf = '';
  updateDots();
  document.getElementById('app-shell').hidden = true;
  document.getElementById('login-view').hidden = false;
}

async function syncPengaturanFromServer({ force = false } = {}) {
  try {
    const remote = await api.getPengaturan();
    if (remote && typeof remote === 'object') {
      if (!force && isPengaturanDirty()) {
        applyVisualTheme();
      } else {
        const merged = { ...state.pengaturan };
        Object.entries(remote).forEach(([k, v]) => {
          if (v !== undefined && v !== null) merged[k] = k === 'jam_mulai' ? normalizeTime(v, '07:00') : String(v);
        });
        state.pengaturan = saveLocalPengaturan(merged, { dirty: false });
        if (state.pengaturan.semester_aktif) state.semester = state.pengaturan.semester_aktif;
        applyVisualTheme();
      }
    }
  } catch {
    // Tetap berjalan dengan pengaturan lokal jika API belum terhubung
  }
}

async function boot() {
  const savedDark = localStorage.getItem('cerminajar_dark') || 'light';
  document.documentElement.setAttribute('data-theme', savedDark);
  ['btn-theme-toggle', 'btn-sb-theme'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) { el.textContent = savedDark === 'dark' ? '☀️' : '🌙'; el.onclick = toggleDarkMode; }
  });
  ['btn-lock', 'btn-sb-lock'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.onclick = lockScreen;
  });
  ['btn-refresh', 'btn-sb-refresh'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.onclick = async () => {
        api.clearCache();
        await syncPengaturanFromServer({ force: true });
        await loadRoute(state.route);
        toast('Data & pengaturan disegarkan dari Google Sheets');
      };
    }
  });
  document.getElementById('form-dialog-close').onclick = closeDialog;
  document.querySelectorAll('[data-route]').forEach((el) => {
    el.onclick = () => loadRoute(el.dataset.route);
  });
  window.addEventListener('hashchange', () => {
    if (!state.unlocked) return;
    const h = window.location.hash.replace('#', '');
    if (h && h !== state.route) loadRoute(h);
  });

  initRotaryDial();
  applyVisualTheme();

  // Muat pengaturan dari server di latar belakang (jangan timpa perubahan lokal yang belum tersinkron)
  await syncPengaturanFromServer({ force: false });

  setTimeout(() => {
    document.getElementById('splash-view').classList.add('is-hidden');
    if (state.unlocked) {
      document.getElementById('login-view').hidden = true;
      document.getElementById('app-shell').hidden = false;
      loadRoute(window.location.hash.replace('#', '') || 'dashboard');
    } else {
      document.getElementById('app-shell').hidden = true;
      document.getElementById('login-view').hidden = false;
    }
  }, 1350);
}

boot();
