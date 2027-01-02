import { downloadCsvBlob } from '../api.js';

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function parseAbsen(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function norm(v) {
  return String(v || '').trim().toLowerCase();
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toIso(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export async function render(container, ctx) {
  const { api, state, esc, toast, openDialog, closeDialog, getKelasOptions, getMapelOptions } = ctx;

  let activeTab = 'ringkasan'; // 'ringkasan' | 'kehadiran'
  const f = { kelas: '', mapel: '', from: '', to: '' };
  const absState = {
    kelas: '',
    bulan: `${new Date().getFullYear()}-${pad2(new Date().getMonth() + 1)}`, // 'YYYY-MM' | 'all' | 'range'
    from: '',
    to: '',
    filter: 'all', // 'all' | 'absent' | 'alpha'
    q: '',
    showCodes: true,
    viewMode: window.innerWidth < 640 ? 'cards' : 'table',
  };

  let cacheJurnal = null;
  let cacheJadwal = null;
  let cacheSiswa = null;

  async function ensureAbsenData(force = false) {
    if (!force && cacheJurnal && cacheJadwal && cacheSiswa) return;
    const [jurnal, jadwal, siswa] = await Promise.all([
      api.listJurnal({ semester: state.semester }).catch(() => []),
      api.listJadwal().catch(() => []),
      api.listSiswa({}).catch(() => []),
    ]);
    cacheJurnal = Array.isArray(jurnal) ? jurnal : [];
    cacheJadwal = Array.isArray(jadwal) ? jadwal : [];
    cacheSiswa = Array.isArray(siswa) ? siswa : [];

    if (!absState.kelas) {
      const jadwalClasses = Array.from(new Set(cacheJadwal.map((j) => String(j.kelas || '').trim()).filter(Boolean)));
      const allClasses = getKelasOptions();
      absState.kelas = jadwalClasses[0] || allClasses[0] || '';
    }
  }

  let useKopPrint = (() => {
    try {
      const v = localStorage.getItem('ca_print_use_kop');
      return v === null ? true : v === 'true';
    } catch { return true; }
  })();
  const setUseKopPrint = (val) => {
    useKopPrint = Boolean(val);
    try { localStorage.setItem('ca_print_use_kop', String(useKopPrint)); } catch {}
  };

  function buildPrintHeaderHtml(docTitle, docSub = '') {
    const p = state.pengaturan || {};
    const school = String(p.nama_sekolah || '').trim() || 'UPT SMP NEGERI';
    const fsB12 = Math.max(8, Math.min(24, Number(p.kop_fs_b12) || 13));
    const fsSek = Math.max(10, Math.min(32, Number(p.kop_fs_sekolah) || 17));
    const fsAlm = Math.max(6, Math.min(16, Number(p.kop_fs_alamat) || 9));
    const fsNss = Math.max(6, Math.min(18, Number(p.kop_fs_nss) || 10));
    const lgSz = Math.max(40, Math.min(100, Number(p.kop_logo_size) || 64));
    const lgAl = ['flex-start', 'center', 'flex-end'].includes(p.kop_logo_align) ? p.kop_logo_align : 'center';
    const lgPad = Math.max(0, Math.min(36, Number(p.kop_logo_pad) || 0));
    const slotSt = `width:${lgSz}px;height:${lgSz}px`;
    const imgSt = `max-width:${lgSz}px;max-height:${lgSz}px`;
    const hasAnyLogo = Boolean(p.kop_logo || p.kop_logo_kanan);
    const line5 = [p.kop_nss ? `NSS : ${p.kop_nss}` : '', p.kop_npsn ? `NPSN : ${p.kop_npsn}` : ''].filter(Boolean).join('        ');
    return `
      <div class="ca-print-only ${useKopPrint ? 'is-on' : ''}">
        <div class="kop-inner" style="align-items:${lgAl};padding-inline:${lgPad}px">
          ${p.kop_logo ? `<div class="kop-logo-slot" style="${slotSt}"><img src="${esc(p.kop_logo)}" style="${imgSt}" alt="Logo kiri" /></div>` : (hasAnyLogo ? `<div class="kop-logo-slot" style="${slotSt}"></div>` : '')}
          <div class="kop-text">
            ${p.kop_baris1 ? `<div class="kop-l1" style="font-size:${fsB12}pt">${esc(p.kop_baris1)}</div>` : ''}
            ${p.kop_baris2 ? `<div class="kop-l2" style="font-size:${fsB12}pt">${esc(p.kop_baris2)}</div>` : ''}
            <div class="kop-l3" style="font-size:${fsSek}pt">${esc(school)}</div>
            ${(p.kop_alamat || p.kop_kontak) ? `<div class="kop-l4" style="font-size:${fsAlm}pt">${esc(p.kop_alamat || '')}${p.kop_kontak ? `<br/>${esc(p.kop_kontak)}` : ''}</div>` : ''}
            ${line5 ? `<div class="kop-l5" style="font-size:${fsNss}pt">${esc(line5)}</div>` : ''}
          </div>
          ${p.kop_logo_kanan ? `<div class="kop-logo-slot" style="${slotSt}"><img src="${esc(p.kop_logo_kanan)}" style="${imgSt}" alt="Logo kanan" /></div>` : (hasAnyLogo ? `<div class="kop-logo-slot" style="${slotSt}"></div>` : '')}
        </div>
        <div style="text-align:center;margin-top:8px">
          <div style="font-size:1.05rem;font-weight:900;text-transform:uppercase">${esc(docTitle)}</div>
          ${docSub ? `<div style="font-size:0.78rem;color:#333">${esc(docSub)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function buildPrintSignHtml() {
    const p = state.pengaturan || {};
    const kota = String(p.kota_sekolah || '').trim() || 'Gresik';
    const tgl = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    return `
      <div class="ca-print-only is-on" style="margin-top:18px">
        <div class="jp-psign">
          <div class="jp-psign-box">
            <div>Mengetahui,<br/>Kepala Sekolah</div>
            <div class="jp-psign-space"></div>
            <div class="jp-psign-name">${esc(p.nama_kepsek || '') || '________________________'}</div>
            <div class="jp-psign-nip">NIP. ${esc(p.nip_kepsek || '') || '_____________________'}</div>
          </div>
          <div class="jp-psign-box">
            <div>${esc(kota)}, ${esc(tgl)}<br/>Guru Mata Pelajaran</div>
            <div class="jp-psign-space"></div>
            <div class="jp-psign-name">${esc(p.nama_guru || '') || 'Guru Mata Pelajaran'}</div>
            <div class="jp-psign-nip">NIP. ${esc(p.nip_guru || '') || '_____________________'}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTabsHeader(extraHtml = '') {
    return `
      <div class="rk-tab-row no-print">
        <div class="chip-row" style="margin-bottom:0">
          <button type="button" class="chip ${activeTab === 'ringkasan' ? 'active' : ''}" data-rktab="ringkasan">Ringkasan &amp; TP</button>
          <button type="button" class="chip ${activeTab === 'kehadiran' ? 'active' : ''}" data-rktab="kehadiran">Kehadiran Siswa</button>
        </div>
        ${extraHtml}
      </div>
    `;
  }

  function bindTabs() {
    container.querySelectorAll('[data-rktab]').forEach((btn) => {
      btn.onclick = () => {
        const next = btn.dataset.rktab;
        if (next === activeTab) return;
        if (next === 'kehadiran' && f.kelas) absState.kelas = f.kelas;
        activeTab = next;
        draw();
      };
    });
  }

  async function drawRingkasan() {
    const [jurnal, tpRes, progKM] = await Promise.all([
      api.listJurnal({ semester: state.semester, ...f }).catch(() => []),
      api.progressTP({ semester: state.semester, kelas: f.kelas, mapel: f.mapel }).catch(() => ({ total: 0, ya: 0, sebagian: 0, belum: 0, persen_tercapai: 0, detail: [] })),
      api.progressKelasMapel({ semester: state.semester, kelas: f.kelas, mapel: f.mapel }).catch(() => []),
    ]);

    const perMapel = {};
    const perWeek = {};
    jurnal.forEach((j) => {
      perMapel[j.mapel] = (perMapel[j.mapel] || 0) + 1;
      const d = new Date(String(j.tanggal || '') + 'T00:00:00');
      if (!Number.isNaN(d.getTime())) {
        const wk = `M${Math.ceil(d.getDate() / 7)}`;
        perWeek[wk] = (perWeek[wk] || 0) + 1;
      }
    });

    container.innerHTML = `
      ${buildPrintHeaderHtml('Rekap Jurnal & Capaian TP', `Semester ${state.semester}${f.kelas ? ' • Kelas ' + f.kelas : ''}${f.mapel ? ' • ' + f.mapel : ''}`)}
      ${renderTabsHeader()}
      <div class="card no-print">
        <div class="card-header">
          <h3>Filter Rekap &amp; Ekspor</h3>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center">
            <label class="rk-toggle-lbl"><input type="checkbox" id="rk-chk-kop" ${useKopPrint ? 'checked' : ''} /> Kop Surat</label>
            <button type="button" class="btn btn-sm btn-secondary" id="exp-jurnal">Export CSV Jurnal (;)</button>
            <button type="button" class="btn btn-sm btn-secondary" id="exp-tp">Export CSV TP (;)</button>
            <button type="button" class="btn btn-sm btn-accent" id="exp-pdf">Cetak PDF</button>
          </div>
        </div>
        <div class="grid-2">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.4rem">
            <select id="rk-kelas" style="margin-bottom:0"><option value="">Semua Kelas</option>${getKelasOptions().map((k) => `<option ${f.kelas === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
            <select id="rk-mapel" style="margin-bottom:0"><option value="">Semua Mapel</option>${getMapelOptions().map((m) => `<option ${f.mapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.4rem">
            <input type="date" id="rk-from" value="${esc(f.from)}" style="margin-bottom:0" />
            <input type="date" id="rk-to" value="${esc(f.to)}" style="margin-bottom:0" />
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val">${jurnal.length}</div><div class="kpi-lbl">Total Jurnal</div></div>
        <div class="kpi"><div class="kpi-val">${tpRes.persen_tercapai}%</div><div class="kpi-lbl">TP Tercapai (Ya)</div></div>
        <div class="kpi"><div class="kpi-val">${tpRes.ya}</div><div class="kpi-lbl">TP Ya</div></div>
        <div class="kpi"><div class="kpi-val">${tpRes.belum_dijurnal || 0}</div><div class="kpi-lbl">Belum Dijurnal</div></div>
      </div>

      <div class="grid-2">
        <div class="card"><h3>Jurnal per Minggu</h3><canvas id="chart-week" height="170"></canvas></div>
        <div class="card"><h3>Distribusi Mapel</h3><canvas id="chart-mapel" height="170"></canvas></div>
      </div>

      <div class="card">
        <h3>Progress per Kelas &amp; Mapel</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kelas</th><th>Mapel</th><th>Selesai</th><th>Belum</th><th>%</th></tr></thead>
            <tbody>${progKM.map((g) => `<tr><td>${esc(g.kelas)}</td><td>${esc(g.mapel)}</td><td>${g.selesai}/${g.total}</td><td>${g.belum}</td><td><strong>${g.persen}%</strong></td></tr>`).join('') || '<tr><td colspan="5">Belum ada data rencana.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
      ${buildPrintSignHtml()}
    `;

    bindTabs();
    const rkKop = container.querySelector('#rk-chk-kop');
    if (rkKop) rkKop.onchange = (e) => { setUseKopPrint(e.target.checked); container.querySelector('.ca-print-only')?.classList.toggle('is-on', useKopPrint); };
    container.querySelector('#rk-kelas').onchange = (e) => { f.kelas = e.target.value; draw(); };
    container.querySelector('#rk-mapel').onchange = (e) => { f.mapel = e.target.value; draw(); };
    container.querySelector('#rk-from').onchange = (e) => { f.from = e.target.value; draw(); };
    container.querySelector('#rk-to').onchange = (e) => { f.to = e.target.value; draw(); };
    container.querySelector('#exp-jurnal').onclick = async () => {
      try {
        const res = await api.exportCSV({ type: 'jurnal', semester: state.semester, ...f });
        downloadCsvBlob(res.filename, res.csvText);
        toast('CSV Jurnal diunduh (;)', 'ok');
      } catch (err) { toast('Gagal ekspor CSV: ' + err.message, 'err'); }
    };
    container.querySelector('#exp-tp').onclick = async () => {
      try {
        const res = await api.exportCSV({ type: 'rekap_tp', semester: state.semester, kelas: f.kelas, mapel: f.mapel });
        downloadCsvBlob(res.filename, res.csvText);
        toast('CSV Rekap TP diunduh (;)', 'ok');
      } catch (err) { toast('Gagal ekspor CSV TP: ' + err.message, 'err'); }
    };
    container.querySelector('#exp-pdf').onclick = () => window.print();

    if (window.Chart) {
      const sortedWeeks = Object.keys(perWeek).sort();
      new window.Chart(container.querySelector('#chart-week'), {
        type: 'bar',
        data: { labels: sortedWeeks, datasets: [{ label: 'Jurnal', data: sortedWeeks.map((k) => perWeek[k]), backgroundColor: state.pengaturan.warna_dasar || '#3d2e22' }] },
        options: { responsive: true, plugins: { legend: { display: false } } },
      });
      new window.Chart(container.querySelector('#chart-mapel'), {
        type: 'doughnut',
        data: { labels: Object.keys(perMapel), datasets: [{ data: Object.values(perMapel), backgroundColor: ['#3d2e22', '#2f9e58', '#d9822b', '#2b6cb0', '#c0392b', '#6b46c1'] }] },
        options: { responsive: true },
      });
    }
  }

  function getScheduleDaysForKelas(kelas) {
    const target = norm(kelas);
    const daySet = new Set();
    cacheJadwal.forEach((j) => {
      if (norm(j.kelas) !== target) return;
      const idx = DAY_NAMES.findIndex((dn) => norm(dn) === norm(j.hari));
      if (idx >= 0) daySet.add(idx);
    });
    return Array.from(daySet).sort((a, b) => a - b);
  }

  function getMonthChoices(jurnalForKelas) {
    const set = new Set();
    const now = new Date();
    set.add(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}`);
    jurnalForKelas.forEach((j) => {
      const ym = String(j.tanggal || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort();
  }

  function formatMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
  }

  function formatShortDate(iso) {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    if (!y || !m || !d) return iso || '';
    return `${d} ${MONTH_NAMES[m - 1].slice(0, 3)} ${y}`;
  }

  function getWeekRange() {
    const now = new Date();
    const diffToMon = (now.getDay() + 6) % 7;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
    const sat = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 5);
    return { from: toIso(mon), to: toIso(sat) };
  }

  function getMonthRange() {
    const now = new Date();
    return {
      from: toIso(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: toIso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
    };
  }

  function getPeriodLabel() {
    if (absState.bulan === 'all') return `Semester ${state.semester}`;
    if (absState.bulan === 'range') {
      const a = absState.from || absState.to;
      const b = absState.to || absState.from;
      if (!a) return 'Rentang Tanggal';
      return a === b ? formatShortDate(a) : `${formatShortDate(a)} – ${formatShortDate(b)}`;
    }
    return formatMonthLabel(absState.bulan);
  }

  function buildTimelineData() {
    const kelas = absState.kelas;
    const targetKelas = norm(kelas);
    const scheduleDays = getScheduleDaysForKelas(kelas);

    const students = cacheSiswa
      .filter((s) => norm(s.Kelas || s.kelas) === targetKelas)
      .map((s) => ({
        nis: String(s.NIS || s.nis || '').trim(),
        nama: String(s.Nama || s.nama || '').trim(),
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama));

    const jurnalKelas = cacheJurnal.filter((j) => norm(j.kelas) === targetKelas);
    const monthChoices = getMonthChoices(jurnalKelas);
    if (absState.bulan !== 'all' && absState.bulan !== 'range' && !monthChoices.includes(absState.bulan)) {
      absState.bulan = monthChoices[monthChoices.length - 1] || 'all';
    }

    // Index jurnal per tanggal
    const jurnalByDate = {};
    jurnalKelas.forEach((j) => {
      const tgl = String(j.tanggal || '').slice(0, 10);
      if (!tgl) return;
      if (!jurnalByDate[tgl]) jurnalByDate[tgl] = [];
      jurnalByDate[tgl].push(j);
    });

    // Generate tanggal sesuai jadwal + tanggal jurnal tambahan (pengganti)
    const dateMap = new Map();
    const addDateObj = (iso, fromSchedule) => {
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const dow = dt.getDay();
      const entries = jurnalByDate[iso] || [];
      dateMap.set(iso, {
        iso,
        dayShort: DAY_SHORT[dow],
        dayFull: DAY_NAMES[dow],
        dateLabel: `${pad2(d)}/${pad2(m)}`,
        fullLabel: `${DAY_NAMES[dow]}, ${d} ${MONTH_NAMES[m - 1]} ${y}`,
        entries,
        filled: entries.length > 0,
        isExtra: !fromSchedule && entries.length > 0,
      });
    };

    if (absState.bulan === 'range') {
      let fromIso = absState.from || absState.to;
      let toIsoStr = absState.to || absState.from;
      if (fromIso && toIsoStr && fromIso > toIsoStr) {
        [fromIso, toIsoStr] = [toIsoStr, fromIso];
      }
      if (fromIso && toIsoStr) {
        const [fy, fm, fd] = fromIso.split('-').map(Number);
        const [ty, tm, td] = toIsoStr.split('-').map(Number);
        const cur = new Date(fy, fm - 1, fd);
        const end = new Date(ty, tm - 1, td);
        let guard = 0;
        while (cur <= end && guard < 366) {
          const iso = toIso(cur);
          if (scheduleDays.includes(cur.getDay())) {
            addDateObj(iso, true);
          }
          cur.setDate(cur.getDate() + 1);
          guard++;
        }
        Object.keys(jurnalByDate).forEach((iso) => {
          if (iso < fromIso || iso > toIsoStr) return;
          if (!dateMap.has(iso)) addDateObj(iso, false);
        });
      }
    } else {
      const monthsToGen = absState.bulan === 'all' ? monthChoices : [absState.bulan];
      monthsToGen.forEach((ym) => {
        const [y, m] = ym.split('-').map(Number);
        const lastDay = new Date(y, m, 0).getDate();
        for (let day = 1; day <= lastDay; day++) {
          const dt = new Date(y, m - 1, day);
          const iso = toIso(dt);
          if (scheduleDays.includes(dt.getDay())) {
            addDateObj(iso, true);
          }
        }
      });

      // Sisipkan jurnal kelas ini pada bulan terpilih yang di luar jadwal rutin
      Object.keys(jurnalByDate).forEach((iso) => {
        const ym = iso.slice(0, 7);
        if (absState.bulan !== 'all' && ym !== absState.bulan) return;
        if (!dateMap.has(iso)) addDateObj(iso, false);
      });
    }

    const dates = Array.from(dateMap.values()).sort((a, b) => a.iso.localeCompare(b.iso));
    const filledDates = dates.filter((d) => d.filled);

    // Hitung status per siswa per tanggal
    const rows = students.map((stu, idx) => {
      let h = 0, s = 0, i = 0, a = 0;
      const cells = dates.map((dt) => {
        if (!dt.filled) return { dt, rec: null };
        const entry = dt.entries[0];
        const absList = parseAbsen(entry.daftar_absen);
        const found = absList.find((x) => {
          if (stu.nis && x.nis && String(x.nis) === stu.nis) return true;
          return norm(x.nama) && norm(x.nama) === norm(stu.nama);
        });
        const rec = found && ['S', 'I', 'A'].includes(found.status)
          ? { st: found.status, ket: found.ket || '', entry }
          : { st: 'H', ket: '', entry };

        if (rec.st === 'H') h++;
        else if (rec.st === 'S') s++;
        else if (rec.st === 'I') i++;
        else if (rec.st === 'A') a++;
        return { dt, rec };
      });
      const total = h + s + i + a;
      const pct = total ? Math.round((h / total) * 100) : 100;
      return { idx, stu, h, s, i, a, total, pct, cells, hasAbsent: (s + i + a) > 0, hasAlpha: a > 0 };
    });

    const q = norm(absState.q);
    const filteredRows = rows.filter((r) => {
      if (q && !norm(r.stu.nama).includes(q) && !norm(r.stu.nis).includes(q)) return false;
      if (absState.filter === 'absent' && !r.hasAbsent) return false;
      if (absState.filter === 'alpha' && !r.hasAlpha) return false;
      return true;
    });

    const totalH = rows.reduce((acc, r) => acc + r.h, 0);
    const totalS = rows.reduce((acc, r) => acc + r.s, 0);
    const totalI = rows.reduce((acc, r) => acc + r.i, 0);
    const totalA = rows.reduce((acc, r) => acc + r.a, 0);
    const totalAll = totalH + totalS + totalI + totalA;
    const avgPct = totalAll ? ((totalH / totalAll) * 100).toFixed(1) : '100.0';
    const stuAbsentCount = rows.filter((r) => r.hasAbsent).length;

    return { kelas, scheduleDays, monthChoices, students, dates, filledDates, rows, filteredRows, totalS, totalI, totalA, avgPct, stuAbsentCount };
  }

  function openDotEditor(data, stu, dt, rec) {
    const entry = rec.entry;
    let pickedSt = rec.st;
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="rk-dlg-meta">
        <div style="font-weight:800">${esc(dt.fullLabel)}${dt.isExtra ? ' • Di luar jadwal rutin' : ''}</div>
        <div class="muted" style="margin-top:2px">${esc(entry.materi || 'Tanpa judul materi')}</div>
      </div>
      <div style="font-size:0.72rem;font-weight:800;color:var(--muted);text-transform:uppercase">Status Kehadiran</div>
      <div class="rk-dlg-grid" id="rk-st-grp">
        <button type="button" class="rk-st-btn ${pickedSt === 'H' ? 'active' : ''}" data-st="H">H<small>Hadir</small></button>
        <button type="button" class="rk-st-btn ${pickedSt === 'S' ? 'active' : ''}" data-st="S">S<small>Sakit</small></button>
        <button type="button" class="rk-st-btn ${pickedSt === 'I' ? 'active' : ''}" data-st="I">I<small>Izin</small></button>
        <button type="button" class="rk-st-btn ${pickedSt === 'A' ? 'active' : ''}" data-st="A">A<small>Alpha</small></button>
      </div>
      <label for="rk-dlg-ket">Catatan (opsional)</label>
      <input type="text" id="rk-dlg-ket" value="${esc(rec.ket || '')}" placeholder="Mis. surat dokter, izin lomba" />
      <div style="display:flex;justify-content:flex-end;gap:0.45rem;margin-top:0.4rem">
        <button type="button" class="btn btn-sm btn-secondary" id="rk-dlg-cancel">Batal</button>
        <button type="button" class="btn btn-sm btn-primary" id="rk-dlg-save">Simpan</button>
      </div>
    `;

    wrap.querySelectorAll('#rk-st-grp .rk-st-btn').forEach((b) => {
      b.onclick = () => {
        pickedSt = b.dataset.st;
        wrap.querySelectorAll('#rk-st-grp .rk-st-btn').forEach((x) => x.classList.toggle('active', x.dataset.st === pickedSt));
      };
    });
    wrap.querySelector('#rk-dlg-cancel').onclick = () => closeDialog();
    wrap.querySelector('#rk-dlg-save').onclick = async () => {
      const saveBtn = wrap.querySelector('#rk-dlg-save');
      saveBtn.disabled = true;
      saveBtn.textContent = 'Menyimpan...';
      try {
        const ket = wrap.querySelector('#rk-dlg-ket').value.trim();
        const prevList = parseAbsen(entry.daftar_absen).filter((x) => {
          if (stu.nis && x.nis && String(x.nis) === stu.nis) return false;
          return norm(x.nama) !== norm(stu.nama);
        });
        if (pickedSt !== 'H') {
          prevList.push({ nis: stu.nis, nama: stu.nama, status: pickedSt, ket });
        }
        const sCount = prevList.filter((x) => x.status === 'S').length;
        const iCount = prevList.filter((x) => x.status === 'I').length;
        const aCount = prevList.filter((x) => x.status === 'A').length;
        const totalSiswa = Math.max(data.students.length, sCount + iCount + aCount);
        const hCount = Math.max(0, totalSiswa - sCount - iCount - aCount);

        const payload = {
          ...entry,
          hadir: hCount,
          sakit: sCount,
          izin: iCount,
          alpha: aCount,
          daftar_absen: JSON.stringify(prevList),
        };
        await api.saveJurnal(payload);

        // Update local cache directly (instant UX)
        const targetIdx = cacheJurnal.findIndex((x) => x.id === entry.id);
        if (targetIdx >= 0) cacheJurnal[targetIdx] = { ...cacheJurnal[targetIdx], ...payload };

        closeDialog();
        toast(`Status ${stu.nama} diperbarui`, 'ok');
        drawKehadiran();
      } catch (err) {
        saveBtn.disabled = false;
        saveBtn.textContent = 'Simpan';
        toast('Gagal menyimpan: ' + err.message, 'err');
      }
    };

    openDialog(stu.nama, wrap);
  }

  async function drawKehadiran() {
    await ensureAbsenData();
    const classOptions = Array.from(new Set([...cacheJadwal.map((j) => String(j.kelas || '').trim()).filter(Boolean), ...getKelasOptions()]));
    if (!absState.kelas && classOptions.length) absState.kelas = classOptions[0];

    const data = buildTimelineData();
    const schedLabel = data.scheduleDays.length
      ? `Jadwal ${data.kelas}: ${data.scheduleDays.map((i) => DAY_NAMES[i]).join(' & ')}`
      : `Belum ada jadwal ${data.kelas}`;

    const legendHtml = `
      <div class="rk-legend">
        <span class="rk-legend-item"><span class="rk-dot hadir"></span> Hadir</span>
        <span class="rk-legend-item"><span class="rk-dot absen"></span> S/I/A</span>
        <span class="rk-legend-item"><span class="rk-dot pending"></span> Belum diisi</span>
      </div>
    `;

    let bodyHtml = '';
    if (!data.students.length) {
      bodyHtml = `<div class="empty-state">Belum ada data siswa untuk kelas <strong>${esc(data.kelas)}</strong>. Impor di menu <strong>Pengaturan → Data Siswa</strong>.</div>`;
    } else if (!data.filteredRows.length) {
      bodyHtml = `<div class="empty-state">Tidak ada siswa yang sesuai filter.</div>`;
    } else if (absState.viewMode === 'table') {
      bodyHtml = `
        <div class="rk-matrix-wrap">
          <table class="rk-table">
            <thead>
              <tr>
                <th class="rk-sticky">Nama Siswa</th>
                ${data.dates.map((dt) => `
                  <th class="${dt.filled ? '' : 'rk-th-off'}" title="${esc(dt.fullLabel)}${dt.isExtra ? ' (Tambahan)' : ''}">
                    <div class="rk-th-day">${dt.dayShort}${dt.isExtra ? '*' : ''}</div>
                    <div class="rk-th-date">${dt.dateLabel}</div>
                  </th>
                `).join('')}
                <th class="rk-sum rk-sum-first">H</th>
                <th class="rk-sum">S</th>
                <th class="rk-sum">I</th>
                <th class="rk-sum">A</th>
                <th class="rk-sum">%</th>
              </tr>
            </thead>
            <tbody>
              ${data.filteredRows.map((r) => {
                const pctCls = r.pct >= 90 ? 'rk-pct-good' : (r.pct >= 75 ? 'rk-pct-warn' : 'rk-pct-bad');
                return `
                  <tr>
                    <td class="rk-sticky">
                      <div class="rk-stu-cell">
                        <span class="rk-stu-num">${r.idx + 1}</span>
                        <span class="rk-stu-name" title="${esc(r.stu.nama)}">${esc(r.stu.nama)}</span>
                        ${r.hasAlpha ? `<span class="rk-stu-flag">${r.a}A</span>` : ''}
                      </div>
                    </td>
                    ${r.cells.map(({ dt, rec }) => {
                      if (!rec) return `<td><span class="rk-dot-btn" style="cursor:default" title="${esc(dt.fullLabel)} — Belum diisi"><span class="rk-dot pending"></span></span></td>`;
                      const isH = rec.st === 'H';
                      const lbl = isH ? 'Hadir' : (rec.st === 'S' ? 'Sakit' : rec.st === 'I' ? 'Izin' : 'Alpha');
                      return `<td><button type="button" class="rk-dot-btn" data-stu="${r.idx}" data-iso="${dt.iso}" title="${esc(dt.fullLabel)} — ${lbl}${rec.ket ? ' • ' + esc(rec.ket) : ''}"><span class="rk-dot ${isH ? 'hadir' : 'absen'}${!isH && absState.showCodes ? ' show-code' : ''}">${!isH && absState.showCodes ? rec.st : ''}</span></button></td>`;
                    }).join('')}
                    <td class="rk-sum rk-sum-first">${r.h}</td>
                    <td class="rk-sum">${r.s || '·'}</td>
                    <td class="rk-sum">${r.i || '·'}</td>
                    <td class="rk-sum" style="${r.a ? 'color:var(--danger)' : ''}">${r.a || '·'}</td>
                    <td class="rk-sum ${pctCls}">${r.pct}%</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="rk-cards">
          ${data.filteredRows.map((r) => {
            const pctCls = r.pct >= 90 ? 'rk-pct-good' : (r.pct >= 75 ? 'rk-pct-warn' : 'rk-pct-bad');
            return `
              <div class="rk-card-item">
                <div style="min-width:170px">
                  <div style="font-weight:700;font-size:0.86rem">${r.idx + 1}. ${esc(r.stu.nama)}</div>
                  <div class="rk-mini-stats">
                    <span style="color:#227842">H ${r.h}</span>
                    <span>S ${r.s}</span>
                    <span>I ${r.i}</span>
                    <span style="color:${r.a ? 'var(--danger)' : 'var(--muted)'}">A ${r.a}</span>
                    <span class="${pctCls}">${r.pct}%</span>
                  </div>
                </div>
                <div class="rk-card-dots">
                  ${r.cells.map(({ dt, rec }) => {
                    if (!rec) return `<span class="rk-dot-btn" style="cursor:default" title="${esc(dt.fullLabel)} — Belum diisi"><span class="rk-dot pending"></span></span>`;
                    const isH = rec.st === 'H';
                    const lbl = isH ? 'Hadir' : (rec.st === 'S' ? 'Sakit' : rec.st === 'I' ? 'Izin' : 'Alpha');
                    return `<button type="button" class="rk-dot-btn" data-stu="${r.idx}" data-iso="${dt.iso}" title="${esc(dt.fullLabel)} — ${lbl}${rec.ket ? ' • ' + esc(rec.ket) : ''}"><span class="rk-dot ${isH ? 'hadir' : 'absen'}${!isH && absState.showCodes ? ' show-code' : ''}">${!isH && absState.showCodes ? rec.st : ''}</span></button>`;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    container.innerHTML = `
      ${buildPrintHeaderHtml(`Rekap Kehadiran Siswa — Kelas ${data.kelas}`, `${getPeriodLabel()} • ${schedLabel}`)}
      ${renderTabsHeader(`<span class="rk-sched-pill">📅 ${esc(schedLabel)}</span>`)}

      <div class="card no-print">
        <div class="rk-filters">
          <div>
            <label for="abs-kelas">Kelas</label>
            <select id="abs-kelas">${classOptions.map((k) => `<option ${absState.kelas === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
          </div>
          <div>
            <label for="abs-bulan">Periode</label>
            <select id="abs-bulan">
              ${data.monthChoices.map((ym) => `<option value="${ym}" ${absState.bulan === ym ? 'selected' : ''}>${formatMonthLabel(ym)}</option>`).join('')}
              <option value="range" ${absState.bulan === 'range' ? 'selected' : ''}>Rentang Tanggal</option>
              <option value="all" ${absState.bulan === 'all' ? 'selected' : ''}>Semua Semester</option>
            </select>
          </div>
          <div>
            <label for="abs-q">Cari Siswa</label>
            <input type="search" id="abs-q" value="${esc(absState.q)}" placeholder="Nama / NIS..." />
          </div>
          <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center">
            <label class="rk-toggle-lbl"><input type="checkbox" id="abs-chk-kop" ${useKopPrint ? 'checked' : ''} /> Kop Surat</label>
            <button type="button" class="btn btn-sm btn-secondary" id="abs-exp-csv">CSV (;)</button>
            <button type="button" class="btn btn-sm btn-accent" id="abs-exp-pdf">Cetak PDF</button>
          </div>
        </div>
        ${absState.bulan === 'range' ? `
        <div class="rk-range-bar" style="display:flex;gap:0.6rem;flex-wrap:wrap;align-items:flex-end;margin-top:0.55rem;padding-top:0.55rem;border-top:1px dashed var(--border)">
          <div style="min-width:140px;flex:0 1 165px">
            <label for="abs-from">Dari</label>
            <input type="date" id="abs-from" value="${esc(absState.from)}" style="margin-bottom:0" />
          </div>
          <div style="min-width:140px;flex:0 1 165px">
            <label for="abs-to">Sampai</label>
            <input type="date" id="abs-to" value="${esc(absState.to)}" style="margin-bottom:0" />
          </div>
          <div class="chip-row" style="margin-bottom:0.15rem">
            <button type="button" class="chip" id="abs-preset-week">Minggu Ini</button>
            <button type="button" class="chip" id="abs-preset-month">Bulan Ini</button>
          </div>
        </div>` : ''}
        <div class="rk-pill-bar">
          <div class="chip-row" style="margin-bottom:0">
            <button type="button" class="chip ${absState.filter === 'all' ? 'active' : ''}" data-absf="all">Semua</button>
            <button type="button" class="chip ${absState.filter === 'absent' ? 'active' : ''}" data-absf="absent">Ada S/I/A</button>
            <button type="button" class="chip ${absState.filter === 'alpha' ? 'active' : ''}" data-absf="alpha">Ada Alpha</button>
          </div>
          <div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap">
            <label class="rk-toggle-lbl"><input type="checkbox" id="abs-codes" ${absState.showCodes ? 'checked' : ''} /> Huruf S/I/A</label>
            <div class="chip-row" style="margin-bottom:0">
              <button type="button" class="chip ${absState.viewMode === 'table' ? 'active' : ''}" data-absvm="table">Tabel</button>
              <button type="button" class="chip ${absState.viewMode === 'cards' ? 'active' : ''}" data-absvm="cards">Ringkas</button>
            </div>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-val">${data.avgPct}%</div><div class="kpi-lbl">Rata-rata Hadir</div></div>
        <div class="kpi"><div class="kpi-val">${data.filledDates.length} / ${data.dates.length}</div><div class="kpi-lbl">Pertemuan</div></div>
        <div class="kpi"><div class="kpi-val">${data.stuAbsentCount}</div><div class="kpi-lbl">Siswa Pernah Absen</div></div>
        <div class="kpi"><div class="kpi-val">${data.totalS} / ${data.totalI} / ${data.totalA}</div><div class="kpi-lbl">Total S / I / A</div></div>
      </div>

      <div class="card">
        <div class="card-header" style="margin-bottom:0.65rem">
          <h3>Rekap Kehadiran — ${esc(data.kelas)}</h3>
          ${legendHtml}
        </div>
        ${bodyHtml}
      </div>
      ${buildPrintSignHtml()}
    `;

    bindTabs();
    const absKop = container.querySelector('#abs-chk-kop');
    if (absKop) absKop.onchange = (e) => { setUseKopPrint(e.target.checked); container.querySelector('.ca-print-only')?.classList.toggle('is-on', useKopPrint); };
    const absPdf = container.querySelector('#abs-exp-pdf');
    if (absPdf) absPdf.onclick = () => window.print();
    container.querySelector('#abs-kelas').onchange = (e) => { absState.kelas = e.target.value; drawKehadiran(); };
    container.querySelector('#abs-bulan').onchange = (e) => {
      absState.bulan = e.target.value;
      if (absState.bulan === 'range' && (!absState.from || !absState.to)) {
        const wk = getWeekRange();
        absState.from = wk.from;
        absState.to = wk.to;
      }
      drawKehadiran();
    };
    const absFromEl = container.querySelector('#abs-from');
    const absToEl = container.querySelector('#abs-to');
    if (absFromEl) absFromEl.onchange = (e) => { absState.from = e.target.value; drawKehadiran(); };
    if (absToEl) absToEl.onchange = (e) => { absState.to = e.target.value; drawKehadiran(); };
    const absWeekBtn = container.querySelector('#abs-preset-week');
    if (absWeekBtn) absWeekBtn.onclick = () => { const r = getWeekRange(); absState.from = r.from; absState.to = r.to; drawKehadiran(); };
    const absMonthBtn = container.querySelector('#abs-preset-month');
    if (absMonthBtn) absMonthBtn.onclick = () => { const r = getMonthRange(); absState.from = r.from; absState.to = r.to; drawKehadiran(); };
    container.querySelector('#abs-q').oninput = (e) => {
      absState.q = e.target.value;
      const pos = e.target.selectionStart;
      drawKehadiran().then(() => {
        const el = container.querySelector('#abs-q');
        if (el) { el.focus(); el.setSelectionRange(pos, pos); }
      });
    };
    container.querySelector('#abs-codes').onchange = (e) => { absState.showCodes = e.target.checked; drawKehadiran(); };
    container.querySelectorAll('[data-absf]').forEach((b) => {
      b.onclick = () => { absState.filter = b.dataset.absf; drawKehadiran(); };
    });
    container.querySelectorAll('[data-absvm]').forEach((b) => {
      b.onclick = () => { absState.viewMode = b.dataset.absvm; drawKehadiran(); };
    });
    container.querySelectorAll('.rk-dot-btn[data-iso]').forEach((b) => {
      b.onclick = () => {
        const row = data.rows.find((r) => r.idx === Number(b.dataset.stu));
        const cell = row && row.cells.find((c) => c.dt.iso === b.dataset.iso);
        if (row && cell && cell.rec) openDotEditor(data, row.stu, cell.dt, cell.rec);
      };
    });
    container.querySelector('#abs-exp-csv').onclick = () => {
      const header = ['No', 'NIS', 'Nama Siswa', ...data.dates.map((d) => `${d.dayShort} ${d.dateLabel}`), 'H', 'S', 'I', 'A', 'Persentase'];
      const lines = [header.join(';')];
      data.filteredRows.forEach((r) => {
        const vals = r.cells.map(({ rec }) => (rec ? rec.st : ''));
        lines.push([r.idx + 1, `"${r.stu.nis}"`, `"${r.stu.nama}"`, ...vals, r.h, r.s, r.i, r.a, `${r.pct}%`].join(';'));
      });
      const csvTag = absState.bulan === 'range' ? `${absState.from || 'awal'}_sd_${absState.to || 'akhir'}` : absState.bulan;
      downloadCsvBlob(`rekap-kehadiran-${data.kelas}-${csvTag}.csv`, lines.join('\r\n'));
      toast(`CSV Kehadiran ${data.kelas} diunduh (;)`, 'ok');
    };
  }

  async function draw() {
    if (activeTab === 'kehadiran') return drawKehadiran();
    return drawRingkasan();
  }

  await draw();
}
