export async function render(container, ctx) {
  const { api, state, esc, todayStr, navigate } = ctx;
  const today = todayStr();
  const bulan = today.slice(0, 7);
  const hariNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const hariIni = hariNames[new Date().getDay()];

  const [sum, jadwal, kegiatan] = await Promise.all([
    api.dashboardSummary({ semester: state.semester, bulan }).catch(() => ({ total_jurnal_bulan: 0, total_jurnal_semester: 0, per_mapel: {}, per_kelas: {}, tanggal_terjurnal: [], rencana_total: 0, rencana_selesai: 0, rencana_persen: 0 })),
    api.listJadwal().catch(() => []),
    api.listKegiatanKustom().catch(() => []),
  ]);

  const jadwalHariIni = jadwal.filter((j) => j.hari === hariIni);
  const timeline = ctx.buildDayTimeline(hariIni, state.pengaturan, kegiatan);

  // Kalender bulanan
  const [y, m] = bulan.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const firstDay = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Senin=0
  const doneSet = new Set(sum.tanggal_terjurnal || []);
  let calCells = '';
  for (let i = 0; i < firstDay; i++) calCells += '<span></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${bulan}-${String(d).padStart(2, '0')}`;
    calCells += `<button type="button" class="cal-day ${doneSet.has(ds) ? 'done' : ''} ${ds === today ? 'today' : ''}" data-cal-date="${ds}">${d}</button>`;
  }

  container.innerHTML = `
    <div class="chip-row">
      <button type="button" class="chip active" id="q-today">Hari Ini (${esc(today)})</button>
      <button type="button" class="chip" id="q-week">Minggu Ini</button>
      <button type="button" class="chip" id="q-add-jurnal">+ Isi Jurnal</button>
    </div>

    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-val">${sum.total_jurnal_bulan}</div><div class="kpi-lbl">Jurnal Bulan Ini</div></div>
      <div class="kpi"><div class="kpi-val">${sum.total_jurnal_semester}</div><div class="kpi-lbl">Total Semester</div></div>
      <div class="kpi"><div class="kpi-val">${sum.rencana_persen}%</div><div class="kpi-lbl">Progress Rencana</div></div>
      <div class="kpi"><div class="kpi-val">${jadwalHariIni.length}</div><div class="kpi-lbl">Slot ${esc(hariIni)}</div></div>
    </div>

    <div class="grid-2">
      <div>
        <div class="card">
          <div class="card-header">
            <h3>Jadwal Hari Ini (${esc(hariIni)})</h3>
            <button type="button" class="btn btn-sm btn-secondary" id="dash-to-jadwal">Lihat Semua</button>
          </div>
          ${jadwalHariIni.length ? jadwalHariIni.map((j, idx) => {
            const slot = timeline.find((t) => t.type === 'pelajaran' && Number(t.jam_ke) === Number(j.jam_ke));
            const jamTxt = slot ? `${slot.mulai}–${slot.selesai}` : `Jam ${j.jam_ke}`;
            return `<div class="list-item">
              <div><strong>${esc(j.kelas)} • ${esc(j.mapel)}</strong><div class="muted">${esc(jamTxt)}${j.ruang ? ' • ' + esc(j.ruang) : ''}</div></div>
              <button type="button" class="btn btn-sm btn-accent" data-fill-idx="${idx}">Buat Jurnal</button>
            </div>`;
          }).join('') : `<div class="empty-state">Tidak ada jadwal mengajar untuk hari ${esc(hariIni)}.</div>`}
        </div>

        <div class="card">
          <div class="card-header"><h3>Progress Materi (Rencana)</h3></div>
          <p class="muted">${sum.rencana_selesai} dari ${sum.rencana_total} pertemuan selesai (${sum.rencana_persen}%).</p>
          <div class="prog-track"><div class="prog-fill" style="width:${sum.rencana_persen}%"></div></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Kalender ${esc(bulan)}</h3>
          <span class="badge badge-green">Hijau = terjurnal</span>
        </div>
        <div class="cal-grid">
          <div class="cal-hd">Sn</div><div class="cal-hd">Sl</div><div class="cal-hd">Rb</div>
          <div class="cal-hd">Km</div><div class="cal-hd">Jm</div><div class="cal-hd">Sb</div><div class="cal-hd">Mg</div>
          ${calCells}
        </div>
      </div>
    </div>
  `;

  container.querySelector('#q-today').onclick = () => { state.prefillJurnal = { tanggal: today, filterOnly: true }; navigate('jurnal'); };
  container.querySelector('#q-week').onclick = () => navigate('jurnal');
  container.querySelector('#q-add-jurnal').onclick = () => { state.prefillJurnal = { openForm: true, tanggal: today }; navigate('jurnal'); };
  container.querySelector('#dash-to-jadwal').onclick = () => navigate('jadwal');

  container.querySelectorAll('[data-cal-date]').forEach((btn) => {
    btn.onclick = () => {
      state.prefillJurnal = { openForm: true, tanggal: btn.dataset.calDate };
      navigate('jurnal');
    };
  });
  container.querySelectorAll('[data-fill-idx]').forEach((btn) => {
    btn.onclick = () => {
      const slot = jadwalHariIni[Number(btn.dataset.fillIdx)];
      if (!slot) return;
      state.prefillJurnal = { openForm: true, kelas: slot.kelas, mapel: slot.mapel, tanggal: today };
      navigate('jurnal');
    };
  });
}
