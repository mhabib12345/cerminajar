import { downloadCsvBlob } from '../api.js';

export async function render(container, ctx) {
  const { api, state, config, esc, toast, getKelasOptions, getMapelOptions } = ctx;
  const f = { kelas: '', mapel: '', from: '', to: '' };

  async function draw() {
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
      <div class="card no-print">
        <div class="card-header">
          <h3>Filter Rekap &amp; Ekspor</h3>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-secondary" id="exp-jurnal">Export CSV Jurnal (;)</button>
            <button type="button" class="btn btn-sm btn-secondary" id="exp-tp">Export CSV TP (;)</button>
            <button type="button" class="btn btn-sm btn-accent" id="exp-pdf">Cetak PDF</button>
          </div>
        </div>
        <div class="grid-2">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.4rem">
            <select id="rk-kelas" style="margin-bottom:0"><option value="">Semua Kelas</option>${getKelasOptions().map((k) => `<option ${f.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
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
    `;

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
      new window.Chart(container.querySelector('#chart-week'), {
        type: 'bar',
        data: { labels: Object.keys(perWeek).sort(), datasets: [{ label: 'Jurnal', data: Object.keys(perWeek).sort().map((k) => perWeek[k]), backgroundColor: state.pengaturan.warna_dasar || '#1e3a5f' }] },
        options: { responsive: true, plugins: { legend: { display: false } } },
      });
      new window.Chart(container.querySelector('#chart-mapel'), {
        type: 'doughnut',
        data: { labels: Object.keys(perMapel), datasets: [{ data: Object.values(perMapel), backgroundColor: ['#1e3a5f', '#2e7d5b', '#e5a93c', '#5b8fd1', '#c0392b', '#6b46c1'] }] },
        options: { responsive: true },
      });
    }
  }

  await draw();
}
