export async function render(container, ctx) {
  const { api, state, config, esc, todayStr, toast, openDialog, closeDialog, confirmDialog, getKelasOptions, navigate } = ctx;
  const hariNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const todayHari = hariNames[new Date().getDay()];
  let selectedDay = config.HARI_LIST.includes(todayHari) ? todayHari : 'Senin';

  let [jadwal, kegiatan] = await Promise.all([
    api.listJadwal().catch(() => []),
    api.listKegiatanKustom().catch(() => []),
  ]);

  function openSlotForm(hari, jam_ke, existing) {
    const div = document.createElement('div');
    div.innerHTML = `
      <form id="slot-form">
        <div class="grid-2">
          <div><label>Hari</label><select name="hari">${config.HARI_LIST.map((h) => `<option ${hari === h ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
          <div><label>Jam ke-</label><input type="number" name="jam_ke" min="1" value="${jam_ke || 1}" required /></div>
        </div>
        <div class="grid-2">
          <div><label>Kelas</label><select name="kelas">${getKelasOptions().map((k) => `<option ${existing?.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
          <div><label>Mapel</label><select name="mapel">${config.MAPEL_LIST.map((m) => `<option ${(existing?.mapel || state.pengaturan.mapel_default) === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        </div>
        <label>Ruang (opsional)</label><input type="text" name="ruang" value="${esc(existing?.ruang || '')}" placeholder="Kosongkan bila tidak perlu" />
        <div class="dialog-actions" style="flex-wrap:wrap">
          ${existing ? `<button type="button" class="btn btn-accent btn-sm" id="btn-to-jurnal">Buat Jurnal dari Slot Ini</button><button type="button" class="btn btn-danger btn-sm" id="btn-del-slot">Hapus</button>` : ''}
          <button type="submit" class="btn btn-primary btn-sm">Simpan Slot</button>
        </div>
      </form>
    `;
    if (existing) {
      div.querySelector('#btn-to-jurnal').onclick = () => {
        closeDialog();
        state.prefillJurnal = { openForm: true, tanggal: todayStr(), kelas: existing.kelas, mapel: existing.mapel };
        navigate('jurnal');
      };
      div.querySelector('#btn-del-slot').onclick = async () => {
        const ok = await confirmDialog('Hapus Slot Jadwal', `Hapus jadwal ${existing.hari} jam ke-${existing.jam_ke}?`);
        if (!ok) return;
        await api.deleteJadwal(existing.hari, existing.jam_ke);
        jadwal = await api.listJadwal();
        closeDialog();
        toast('Slot jadwal dihapus', 'ok');
        draw();
      };
    }
    div.querySelector('#slot-form').onsubmit = async (e) => {
      e.preventDefault();
      await api.saveJadwal(Object.fromEntries(new FormData(e.target)));
      jadwal = await api.listJadwal();
      closeDialog();
      toast('Jadwal disimpan', 'ok');
      draw();
    };
    openDialog(existing ? `Detail Slot (${hari} Jam ${jam_ke})` : 'Tambah Slot Jadwal', div);
  }

  function exportICS() {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CerminAjar//ID'];
    jadwal.forEach((j, idx) => {
      lines.push('BEGIN:VEVENT', `UID:cerminajar-${idx}@local`, `SUMMARY:${j.kelas} - ${j.mapel}`, `DESCRIPTION:${j.hari} jam ke-${j.jam_ke}${j.ruang ? ' (' + j.ruang + ')' : ''}`, 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'jadwal_cerminajar.ics';
    a.click();
    toast('File .ICS diunduh', 'ok');
  }

  function draw() {
    const timelines = {};
    config.HARI_LIST.forEach((h) => { timelines[h] = ctx.buildDayTimeline(h, state.pengaturan, kegiatan); });
    const maxJam = Math.max(Number(state.pengaturan.jumlah_jam || 8), ...jadwal.map((j) => Number(j.jam_ke || 0)));
    const isDesktop = window.innerWidth >= 820;

    if (isDesktop) {
      let rowsHtml = '';
      for (let jam = 1; jam <= maxJam; jam++) {
        rowsHtml += `<tr><td><strong>Jam ${jam}</strong></td>` + config.HARI_LIST.map((h) => {
          const tl = timelines[h];
          const blok = tl.find((t) => t.type === 'blokir' && Number(t.jam_ke) === jam);
          if (blok) return `<td class="sched-blocked" style="border-left:4px solid ${esc(blok.warna || '#999')}"><strong>${esc(blok.label)}</strong><div class="muted">${esc(blok.mulai)}–${esc(blok.selesai)}</div></td>`;
          const lesson = tl.find((t) => t.type === 'pelajaran' && Number(t.jam_ke) === jam);
          const slot = jadwal.find((j) => j.hari === h && Number(j.jam_ke) === jam);
          return `<td class="${h === todayHari ? 'sched-today-col' : ''}">
            <button type="button" class="sched-cell-btn" data-h="${h}" data-j="${jam}">
              ${slot ? `<strong>${esc(slot.kelas)}</strong><div>${esc(slot.mapel)}</div><small class="muted">${lesson ? lesson.mulai + '–' + lesson.selesai : ''}</small>` : `<span class="muted">${lesson ? lesson.mulai : '—'}</span>`}
            </button>
          </td>`;
        }).join('') + '</tr>';
      }
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3>Grid Jadwal Mingguan</h3>
            <div style="display:flex;gap:0.4rem">
              <button type="button" class="btn btn-sm btn-primary" id="btn-add-slot">+ Tambah Slot</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-ics">Export ICS</button>
            </div>
          </div>
          <div class="table-wrap">
            <table class="sched-table">
              <thead><tr><th>Jam</th>${config.HARI_LIST.map((h) => `<th class="${h === todayHari ? 'sched-today-col' : ''}">${h}${h === todayHari ? ' •' : ''}</th>`).join('')}</tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    } else {
      const tl = timelines[selectedDay] || [];
      container.innerHTML = `
        <div class="chip-row">
          ${config.HARI_LIST.map((h) => `<button type="button" class="chip ${selectedDay === h ? 'active' : ''}" data-day="${h}">${h.slice(0, 3)}${h === todayHari ? '•' : ''}</button>`).join('')}
        </div>
        <div class="card">
          <div class="card-header">
            <h3>Jadwal ${esc(selectedDay)}</h3>
            <div style="display:flex;gap:0.35rem">
              <button type="button" class="btn btn-sm btn-primary" id="btn-add-slot">+ Slot</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-ics">ICS</button>
            </div>
          </div>
          ${tl.length ? tl.map((t) => {
            if (t.type === 'istirahat') return `<div class="list-item" style="background:var(--surface-alt);padding:0.5rem;border-radius:8px;margin-bottom:0.35rem"><strong>${esc(t.label)}</strong><span class="badge">${t.mulai}–${t.selesai}</span></div>`;
            if (t.type === 'blokir' || t.type === 'kustom') return `<div class="list-item" style="border-left:4px solid ${esc(t.warna || '#e5a93c')};padding-left:0.6rem"><div><strong>${esc(t.label)}</strong><div class="muted">${t.mulai}–${t.selesai} • ${t.type}</div></div></div>`;
            const slot = jadwal.find((j) => j.hari === selectedDay && Number(j.jam_ke) === Number(t.jam_ke));
            return `<div class="list-item">
              <div><strong>Jam ${t.jam_ke} (${t.mulai}–${t.selesai})</strong><div class="muted">${slot ? `${esc(slot.kelas)} • ${esc(slot.mapel)}${slot.ruang ? ' • ' + esc(slot.ruang) : ''}` : 'Kosong'}</div></div>
              <button type="button" class="btn btn-sm btn-secondary" data-h="${selectedDay}" data-j="${t.jam_ke}">${slot ? 'Detail' : '+'}</button>
            </div>`;
          }).join('') : `<div class="empty-state">Hari ${esc(selectedDay)} libur / tidak aktif di Pengaturan Jam.</div>`}
        </div>
      `;
      container.querySelectorAll('[data-day]').forEach((b) => { b.onclick = () => { selectedDay = b.dataset.day; draw(); }; });
    }

    container.querySelector('#btn-add-slot').onclick = () => openSlotForm(selectedDay, 1, null);
    container.querySelector('#btn-ics').onclick = exportICS;
    container.querySelectorAll('[data-h]').forEach((b) => {
      b.onclick = () => {
        const h = b.dataset.h, j = Number(b.dataset.j);
        const ex = jadwal.find((x) => x.hari === h && Number(x.jam_ke) === j);
        openSlotForm(h, j, ex);
      };
    });
  }

  draw();
}
