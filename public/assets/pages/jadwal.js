export async function render(container, ctx) {
  const { api, state, config, esc, todayStr, toast, openDialog, closeDialog, confirmDialog, getKelasOptions, getMapelOptions, navigate } = ctx;
  const hariNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const todayHari = hariNames[new Date().getDay()];
  let selectedDay = config.HARI_LIST.includes(todayHari) ? todayHari : 'Senin';

  let [jadwal, kegiatan] = await Promise.all([
    api.listJadwal().catch(() => []),
    api.listKegiatanKustom().catch(() => []),
  ]);

  function getMaxJamForDay(hari) {
    const tl = ctx.buildDayTimeline(hari, state.pengaturan, kegiatan);
    const maxFromTl = tl.reduce((m, t) => Math.max(m, Number(t.jam_ke || 0)), 0);
    return Math.max(Number(state.pengaturan.jumlah_jam || 8), maxFromTl, 1);
  }

  function openSlotForm(hari, jam_ke, existing) {
    const startJam = Number(jam_ke || 1);
    const maxJam = Math.max(getMaxJamForDay(hari), startJam);
    const kelasOpts = getKelasOptions();
    const div = document.createElement('div');
    div.innerHTML = `
      <form id="slot-form">
        <div class="grid-2">
          <div><label>Hari</label><select name="hari">${config.HARI_LIST.map((h) => `<option ${hari === h ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.4rem">
            <div><label>Jam Mulai</label><input type="number" name="jam_ke" min="1" max="14" value="${startJam}" required /></div>
            <div><label>Sampai Jam</label><input type="number" name="jam_selesai" min="1" max="14" value="${startJam}" ${existing ? 'disabled title="Edit satuan"' : ''} required /></div>
          </div>
        </div>
        ${existing ? '' : '<p class="muted" style="margin:-0.35rem 0 0.65rem;font-size:0.78rem">Tip: Isi <strong>Sampai Jam</strong> untuk langsung menambah 2–3 JP berurutan sekaligus.</p>'}
        <div class="grid-2">
          <div><label>Kelas</label><select name="kelas">${kelasOpts.map((k) => `<option ${existing?.kelas === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
          <div><label>Mapel</label><select name="mapel">${getMapelOptions().map((m) => `<option ${(existing?.mapel || state.pengaturan.mapel_default) === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
        </div>
        <label>Ruang (opsional)</label><input type="text" name="ruang" value="${esc(existing?.ruang || '')}" placeholder="Kosongkan bila tidak perlu" />
        <div class="dialog-actions" style="flex-wrap:wrap">
          ${existing ? `<button type="button" class="btn btn-accent btn-sm" id="btn-to-jurnal">Buat Jurnal dari Slot Ini</button><button type="button" class="btn btn-danger btn-sm" id="btn-del-slot">Hapus</button>` : ''}
          <button type="submit" class="btn btn-primary btn-sm" id="btn-save-slot">Simpan Slot</button>
        </div>
      </form>
    `;

    const jamStartEl = div.querySelector('input[name="jam_ke"]');
    const jamEndEl = div.querySelector('input[name="jam_selesai"]');
    if (!existing && jamStartEl && jamEndEl) {
      jamStartEl.onchange = () => {
        if (Number(jamEndEl.value) < Number(jamStartEl.value)) jamEndEl.value = jamStartEl.value;
        jamEndEl.min = jamStartEl.value;
      };
      if (maxJam >= startJam + 1 && !existing) {
        // biarkan default sama (1 JP), pengguna tinggal ubah bila 2-3 JP
      }
    }

    if (existing) {
      div.querySelector('#btn-to-jurnal').onclick = () => {
        closeDialog();
        state.prefillJurnal = { openForm: true, tanggal: todayStr(), kelas: existing.kelas, mapel: existing.mapel };
        navigate('jurnal');
      };
      div.querySelector('#btn-del-slot').onclick = async () => {
        const ok = await confirmDialog('Hapus Slot Jadwal', `Hapus jadwal ${existing.hari} jam ke-${existing.jam_ke}?`);
        if (!ok) return;
        try {
          await api.deleteJadwal(existing.hari, existing.jam_ke);
          jadwal = jadwal.filter((x) => !(x.hari === existing.hari && Number(x.jam_ke) === Number(existing.jam_ke)));
          closeDialog();
          toast('Slot jadwal dihapus', 'ok');
          draw();
        } catch (err) {
          toast('Gagal menghapus slot: ' + err.message, 'err');
        }
      };
    }

    div.querySelector('#slot-form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = div.querySelector('#btn-save-slot');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const fd = Object.fromEntries(new FormData(e.target));
        const jStart = Math.max(1, Number(fd.jam_ke || 1));
        const jEnd = existing ? jStart : Math.max(jStart, Number(fd.jam_selesai || jStart));
        if (jEnd - jStart > 11) throw new Error('Maksimal 12 jam berurutan dalam satu simpan.');
        const items = [];
        for (let j = jStart; j <= jEnd; j++) {
          items.push({ hari: fd.hari, jam_ke: j, kelas: fd.kelas, mapel: fd.mapel, ruang: fd.ruang || '' });
        }
        if (items.length === 1) {
          const saved = await api.saveJadwal(items[0]);
          jadwal = jadwal.filter((x) => !(x.hari === saved.hari && Number(x.jam_ke) === Number(saved.jam_ke)));
          jadwal.push(saved);
        } else {
          try {
            const res = await api.saveJadwalBatch(items);
            const savedList = Array.isArray(res?.items) ? res.items : items;
            savedList.forEach((s) => {
              jadwal = jadwal.filter((x) => !(x.hari === s.hari && Number(x.jam_ke) === Number(s.jam_ke)));
              jadwal.push(s);
            });
          } catch {
            // Fallback jika gas/Code.gs belum diperbarui ke versi batch
            for (const it of items) {
              const saved = await api.saveJadwal(it);
              jadwal = jadwal.filter((x) => !(x.hari === saved.hari && Number(x.jam_ke) === Number(saved.jam_ke)));
              jadwal.push(saved);
            }
          }
        }
        closeDialog();
        toast(jEnd > jStart ? `Jadwal Jam ${jStart}–${jEnd} disimpan (${jEnd - jStart + 1} JP)` : 'Jadwal disimpan', 'ok');
        draw();
      } catch (err) {
        toast('Gagal menyimpan jadwal: ' + err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Slot';
      }
    };

    openDialog(existing ? `Detail Slot (${hari} Jam ${jam_ke})` : 'Tambah Slot Jadwal', div);
  }

  function openCopyDayDialog() {
    const div = document.createElement('div');
    div.innerHTML = `
      <form id="copy-day-form">
        <div class="grid-2">
          <div><label>Salin Dari Hari</label><select name="from">${config.HARI_LIST.map((h) => `<option ${h === selectedDay ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
          <div><label>Ke Hari</label><select name="to">${config.HARI_LIST.map((h) => `<option ${h !== selectedDay ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
        </div>
        <p class="muted" style="font-size:0.8rem">Seluruh slot dari hari asal akan disalin ke hari tujuan (menimpa jam yang sama).</p>
        <div class="dialog-actions"><button type="submit" class="btn btn-primary btn-sm" id="btn-do-copy-day">Salin Jadwal</button></div>
      </form>
    `;
    div.querySelector('#copy-day-form').onsubmit = async (e) => {
      e.preventDefault();
      const { from, to } = Object.fromEntries(new FormData(e.target));
      if (from === to) { toast('Pilih hari tujuan yang berbeda.', 'err'); return; }
      const srcSlots = jadwal.filter((j) => j.hari === from);
      if (!srcSlots.length) { toast(`Tidak ada jadwal di hari ${from}.`, 'err'); return; }
      const btn = div.querySelector('#btn-do-copy-day');
      btn.disabled = true;
      btn.textContent = 'Menyalin...';
      try {
        const copyItems = srcSlots.map((s) => ({ hari: to, jam_ke: Number(s.jam_ke), kelas: s.kelas, mapel: s.mapel, ruang: s.ruang || '' }));
        try {
          const res = await api.saveJadwalBatch(copyItems);
          const savedList = Array.isArray(res?.items) ? res.items : copyItems;
          savedList.forEach((s) => {
            jadwal = jadwal.filter((x) => !(x.hari === s.hari && Number(x.jam_ke) === Number(s.jam_ke)));
            jadwal.push(s);
          });
        } catch {
          for (const it of copyItems) {
            const saved = await api.saveJadwal(it);
            jadwal = jadwal.filter((x) => !(x.hari === saved.hari && Number(x.jam_ke) === Number(saved.jam_ke)));
            jadwal.push(saved);
          }
        }
        selectedDay = to;
        closeDialog();
        toast(`${srcSlots.length} slot disalin dari ${from} ke ${to}`, 'ok');
        draw();
      } catch (err) {
        toast('Gagal menyalin: ' + err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Salin Jadwal';
      }
    };
    openDialog('Salin Jadwal Antar Hari', div);
  }

  function exportICS() {
    if (!jadwal.length) { toast('Belum ada jadwal untuk diekspor.', 'err'); return; }
    const dayToIdx = { Minggu: 0, Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
    const dayToCode = { Minggu: 'SU', Senin: 'MO', Selasa: 'TU', Rabu: 'WE', Kamis: 'TH', Jumat: 'FR', Sabtu: 'SA' };
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const fmtDate = (d, hhmm) => {
      const [hh, mm] = String(hhmm || '07:00').split(':').map(Number);
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh || 0)}${pad(mm || 0)}00`;
    };
    const nextDateForDay = (targetIdx) => {
      const d = new Date(now);
      const diff = (targetIdx - d.getDay() + 7) % 7;
      d.setDate(d.getDate() + diff);
      return d;
    };

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CerminAjar//Jadwal Mengajar//ID',
      'CALSCALE:GREGORIAN',
    ];
    jadwal.forEach((j, idx) => {
      const tl = ctx.buildDayTimeline(j.hari, state.pengaturan, kegiatan);
      const slot = tl.find((t) => t.type === 'pelajaran' && Number(t.jam_ke) === Number(j.jam_ke));
      const d = nextDateForDay(dayToIdx[j.hari] ?? 1);
      const start = slot?.mulai || '07:00';
      const end = slot?.selesai || '07:40';
      lines.push(
        'BEGIN:VEVENT',
        `UID:cerminajar-${j.hari}-${j.jam_ke}-${idx}@local`,
        `DTSTART:${fmtDate(d, start)}`,
        `DTEND:${fmtDate(d, end)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${dayToCode[j.hari] || 'MO'}`,
        `SUMMARY:${j.kelas} - ${j.mapel}`,
        `DESCRIPTION:${j.hari} jam ke-${j.jam_ke}${j.ruang ? ' (Ruang ' + j.ruang + ')' : ''}`,
        'END:VEVENT'
      );
    });
    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'jadwal_cerminajar.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    toast('File .ICS mingguan diunduh', 'ok');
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
              ${slot ? `<strong>${esc(slot.kelas)}</strong><div>${esc(slot.mapel)}</div><small class="muted">${lesson ? lesson.mulai + '–' + lesson.selesai : ''}${slot.ruang ? ' • ' + esc(slot.ruang) : ''}</small>` : `<span class="muted">${lesson ? lesson.mulai : '—'}</span>`}
            </button>
          </td>`;
        }).join('') + '</tr>';
      }
      container.innerHTML = `
        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:0.5rem">
            <div>
              <h3 style="margin:0">Grid Jadwal Mingguan</h3>
              <p class="muted" style="margin:0.15rem 0 0;font-size:0.78rem">Klik sel mana saja untuk isi/edit slot, atau gunakan <strong>Sampai Jam</strong> untuk blok 2–3 JP sekaligus.</p>
            </div>
            <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-primary" id="btn-add-slot">+ Tambah Slot / Blok JP</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-copy-day">Salin Hari</button>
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
          <div class="card-header" style="flex-wrap:wrap;gap:0.4rem">
            <h3>Jadwal ${esc(selectedDay)}</h3>
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-primary" id="btn-add-slot">+ Slot</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btn-copy-day">Salin</button>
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
    container.querySelector('#btn-copy-day').onclick = openCopyDayDialog;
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
