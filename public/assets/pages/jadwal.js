export async function render(container, ctx) {
  const { api, state, config, esc, todayStr, toast, openDialog, closeDialog, confirmDialog, getKelasOptions, getMapelOptions, navigate } = ctx;
  const DAY_SHORT = { Senin: 'Sen', Selasa: 'Sel', Rabu: 'Rab', Kamis: 'Kam', Jumat: 'Jum', Sabtu: 'Sab' };
  const LIGHT_PAL = [
    { bg: '#e8f3ec', bd: '#9fd0b2', fg: '#1e5c35' },
    { bg: '#e8eff9', bd: '#9dbbe6', fg: '#1f4478' },
    { bg: '#fdf1e3', bd: '#eac08d', fg: '#7c4810' },
    { bg: '#f4eafa', bd: '#cfaee4', fg: '#532a6e' },
    { bg: '#fbece9', bd: '#ebb0a6', fg: '#85291c' },
    { bg: '#e6f4f4', bd: '#99cfcf', fg: '#165252' },
  ];
  const DARK_PAL = [
    { bg: '#1e3528', bd: '#3d7a56', fg: '#9ce6b8' },
    { bg: '#1c2b40', bd: '#3d6399', fg: '#a9ccf7' },
    { bg: '#3b2c1a', bd: '#8a6234', fg: '#f7d09c' },
    { bg: '#2f213b', bd: '#724e91', fg: '#dec0f7' },
    { bg: '#3d221f', bd: '#944a40', fg: '#f7b2a8' },
    { bg: '#1a3333', bd: '#3e7d7d', fg: '#9ee6e6' },
  ];

  let [jadwal, kegiatan] = await Promise.all([
    api.listJadwal().catch(() => []),
    api.listKegiatanKustom().catch(() => []),
  ]);
  kegiatan = Array.isArray(kegiatan) ? kegiatan : [];
  let blockDur = 2;
  let activeMapel = state.pengaturan?.mapel_default || getMapelOptions()[0] || 'Matematika';
  if (!getMapelOptions().includes(activeMapel)) activeMapel = getMapelOptions()[0] || 'Matematika';
  let selectedChip = null;
  let dragPayload = null;
  let busy = false;

  const parseJsonSafe = (raw, fallback) => {
    try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
  };
  const toMin = (hhmm) => {
    const [h, m] = String(hhmm || '07:00').split(':').map(Number);
    return (isNaN(h) ? 7 : h) * 60 + (isNaN(m) ? 0 : m);
  };
  const fmtMin = (total) => {
    const h = Math.floor(total / 60) % 24;
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  function getJamCfg() {
    const p = state.pengaturan || {};
    const ov = parseJsonSafe(p.override_hari, {});
    const brkReg = parseJsonSafe(p.istirahat, [
      { setelah_jam: 3, durasi: 15, nama: 'Istirahat 1' },
      { setelah_jam: 6, durasi: 30, nama: 'Ishoma' },
    ]);
    const jumOv = ov.Jumat || {};
    const jumActive = jumOv.aktif !== false;
    const brkJum = Array.isArray(jumOv.istirahat) ? jumOv.istirahat : [{ setelah_jam: 2, durasi: 15, nama: 'Istirahat Jumat' }];
    const regOv = ov.Reguler || {};
    const regSlots = Array.isArray(regOv.slots) ? regOv.slots.filter((s) => s && s.start && s.end) : [];
    const regMode = regSlots.length > 0 ? 'manual' : 'auto';
    const jfSlots = Array.isArray(jumOv.slots) ? jumOv.slots.filter((s) => s && s.start && s.end) : [];
    const jfMode = jfSlots.length > 0 ? 'manual' : 'auto';
    return {
      jpLabel: String(p.jp_label || 'JP').trim() || 'JP',
      jpStart: Number(p.jp_start) === 0 ? 0 : 1,
      regMode,
      regSlots,
      mulai: String(p.jam_mulai || '07:00').slice(0, 5),
      durasi: Math.max(20, Number(p.durasi_jam) || 40),
      jumlah: regMode === 'manual' ? Math.max(1, regSlots.filter((s) => s.type === 'jp').length) : Math.max(4, Math.min(12, Number(p.jumlah_jam) || 8)),
      istirahat: Array.isArray(brkReg) ? brkReg : [],
      jumatOn: jumActive && Boolean(jfSlots.length || jumOv.durasi_jam || jumOv.jumlah_jam || jumOv.jam_mulai || Array.isArray(jumOv.istirahat)),
      jfMode,
      jfSlots,
      jfMulai: String(jumOv.jam_mulai || p.jam_mulai || '07:00').slice(0, 5),
      jfDurasi: Math.max(20, Number(jumOv.durasi_jam) || 35),
      jfJumlah: Math.max(1, Math.min(10, Number(jumOv.jumlah_jam) || 6)),
      jfIstirahat: brkJum,
      sabtuOn: ov.Sabtu ? ov.Sabtu.aktif !== false : false,
      rawOverride: ov,
    };
  }

  function jpName(jpIndex, cfg) {
    return `${cfg.jpLabel} ${jpIndex - 1 + cfg.jpStart}`;
  }
  function durUnit(n, cfg) {
    return `${n} ${cfg.jpLabel}`;
  }
  function getDayMaxJp(hari, cfg) {
    if (hari === 'Sabtu' && !cfg.sabtuOn) return 0;
    if (hari === 'Jumat' && cfg.jumatOn) {
      if (cfg.jfMode === 'manual') return Math.max(1, cfg.jfSlots.filter((s) => s.type === 'jp').length);
      return cfg.jfJumlah;
    }
    return cfg.jumlah;
  }

  function computeRegTimeline(cfg) {
    if (cfg.regMode === 'manual' && cfg.regSlots.length) {
      const rows = [];
      let jpIdx = 0;
      cfg.regSlots.forEach((s) => {
        const start = String(s.start || '07:00').slice(0, 5);
        const end = String(s.end || '07:40').slice(0, 5);
        const dur = Math.max(0, toMin(end) - toMin(start));
        const label = String(s.label || '').trim();
        if (s.type === 'jp') {
          jpIdx += 1;
          rows.push({ kind: 'jp', jp: jpIdx, start, end, label });
        } else if (jpIdx === 0) {
          rows.push({ kind: 'pre', start, end, durasi: dur, label: label || 'Pra-JP' });
        } else {
          rows.push({ kind: 'brk', label: label || (s.type === 'brk' ? 'Istirahat' : 'Kegiatan'), durasi: dur, start, end });
        }
      });
      return rows;
    }
    const rows = [];
    let t = toMin(cfg.mulai);
    for (let jp = 1; jp <= cfg.jumlah; jp++) {
      rows.push({ kind: 'jp', jp, start: fmtMin(t), end: fmtMin(t + cfg.durasi) });
      t += cfg.durasi;
      const brk = cfg.istirahat.find((b) => Number(b.setelah_jam) === jp);
      if (brk && jp < cfg.jumlah) {
        rows.push({ kind: 'brk', label: brk.nama || 'Istirahat', durasi: Number(brk.durasi) || 15, start: fmtMin(t), end: fmtMin(t + (Number(brk.durasi) || 15)) });
        t += Number(brk.durasi) || 15;
      }
    }
    return rows;
  }

  function kegiatanForPraJp(hari, firstJpStart) {
    const hNorm = String(hari || '').trim().toLowerCase();
    const limitMin = toMin(firstJpStart || '07:00');
    return kegiatan.filter((k) => {
      if (String(k.tampil_di_grid) === 'false' || k.tampil_di_grid === false) return false;
      const days = String(k.hari || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (!days.includes(hNorm)) return false;
      if (k.waktu_mode === 'range') {
        return Boolean(k.waktu_mulai) && toMin(k.waktu_mulai) < limitMin;
      }
      if (k.waktu_mode === 'before_jam') {
        return (Number(k.jam_ke) || 1) === 1;
      }
      return false;
    });
  }

  function getPraJpMeta(regTl, jumInfo, activeDays) {
    const preRows = regTl.filter((r) => r.kind === 'pre');
    const firstJp = regTl.find((r) => r.kind === 'jp');
    const firstJpStart = firstJp?.start || '07:00';
    let hasKgtPre = false;
    activeDays.forEach((d) => {
      if (d !== 'Jumat' && kegiatanForPraJp(d, firstJpStart).length) hasKgtPre = true;
    });
    const hasJumPre = Boolean(jumInfo?.preItems?.length);
    const show = preRows.length > 0 || hasKgtPre || hasJumPre;
    const preStart = preRows[0]?.start || jumInfo?.preItems?.[0]?.start || '06:50';
    const preEnd = preRows[preRows.length - 1]?.end || firstJpStart;
    return { show, firstJpStart, preStart, preEnd, preRows };
  }

  function computeJumSlots(cfg) {
    const map = new Map();
    const breaksAfter = new Map();
    const preItems = [];
    if (cfg.jumatOn && cfg.jfMode === 'manual' && cfg.jfSlots.length) {
      let jpIdx = 0;
      cfg.jfSlots.forEach((s) => {
        const start = String(s.start || '07:00').slice(0, 5);
        const end = String(s.end || '07:40').slice(0, 5);
        const dur = Math.max(0, toMin(end) - toMin(start));
        const label = String(s.label || '').trim();
        if (s.type === 'jp') {
          jpIdx += 1;
          map.set(jpIdx, { start, end, label });
        } else if (jpIdx === 0) {
          preItems.push({ nama: label || (s.type === 'brk' ? 'Istirahat' : 'Kegiatan'), durasi: dur, start, end });
        } else {
          breaksAfter.set(jpIdx, { nama: label || (s.type === 'brk' ? 'Istirahat' : 'Kegiatan'), durasi: dur, start, end });
        }
      });
      return { map, breaksAfter, preItems };
    }
    const start = cfg.jumatOn ? cfg.jfMulai : cfg.mulai;
    const dur = cfg.jumatOn ? cfg.jfDurasi : cfg.durasi;
    const count = cfg.jumatOn ? cfg.jfJumlah : cfg.jumlah;
    const brks = cfg.jumatOn ? cfg.jfIstirahat : cfg.istirahat;

    let t = toMin(start);
    for (let jp = 1; jp <= count; jp++) {
      map.set(jp, { start: fmtMin(t), end: fmtMin(t + dur), label: '' });
      t += dur;
      const brk = brks.find((b) => Number(b.setelah_jam) === jp);
      if (brk && jp < count) {
        breaksAfter.set(jp, { nama: brk.nama || 'Istirahat', durasi: Number(brk.durasi) || 15, start: fmtMin(t), end: fmtMin(t + (Number(brk.durasi) || 15)) });
        t += Number(brk.durasi) || 15;
      }
    }
    return { map, breaksAfter, preItems };
  }

  function classStyle(kelas) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const opts = getKelasOptions();
    const idx = Math.max(0, opts.indexOf(kelas));
    const c = (isDark ? DARK_PAL : LIGHT_PAL)[idx % LIGHT_PAL.length];
    return `--c-bg:${c.bg};--c-bd:${c.bd};--c-fg:${c.fg}`;
  }

  function kegiatanForSlot(hari, jp, slotStart, slotEnd) {
    const hNorm = String(hari || '').trim().toLowerCase();
    return kegiatan.filter((k) => {
      if (String(k.tampil_di_grid) === 'false' || k.tampil_di_grid === false) return false;
      const days = String(k.hari || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (!days.includes(hNorm)) return false;
      if (k.waktu_mode === 'range') {
        if (!slotStart || !slotEnd || !k.waktu_mulai || !k.waktu_selesai) return false;
        // Skip activities that belong exclusively to Pra-JP row (start < JP1 && end <= JP1)
        if (jp === 1 && toMin(k.waktu_selesai) <= toMin(slotStart)) return false;
        if (jp === 1 && toMin(k.waktu_mulai) < toMin(slotStart)) return false;
        return toMin(k.waktu_mulai) < toMin(slotEnd) && toMin(k.waktu_selesai) > toMin(slotStart);
      }
      if (k.waktu_mode === 'before_jam' && Number(k.jam_ke) === 1 && jp === 1) return false;
      return Number(k.jam_ke) === Number(jp);
    });
  }

  function kegiatanTimeLabel(k, cfg) {
    if (k.waktu_mode === 'range') return `${String(k.waktu_mulai || '').slice(0, 5)}–${String(k.waktu_selesai || '').slice(0, 5)}`;
    const pre = k.waktu_mode === 'before_jam' ? 'Sblm' : 'Ssdh';
    return `${pre} ${jpName(Number(k.jam_ke) || 1, cfg)} · ${Number(k.durasi_menit) || 0}m`;
  }

  function renderKgtHtml(list, cfg) {
    return list.map((k) => {
      const sis = k.jenis === 'sisipan';
      const meta = kegiatanTimeLabel(k, cfg);
      return `<div class="jd-kgt-block ${sis ? 'is-sisipan' : ''}" style="--kgt-c:${esc(k.warna || '#d9822b')}" data-kgt-id="${esc(k.id)}" title="${esc(k.nama)} (${esc(meta)})">
        <span class="jd-kgt-name">${esc(k.nama)}</span>
        <span class="jd-kgt-meta">${esc(meta)}</span>
      </div>`;
    }).join('');
  }

  function openKegiatanDetail(k, cfg) {
    const div = document.createElement('div');
    div.innerHTML = `
      <p style="font-size:0.86rem;margin-bottom:0.85rem">
        <strong style="border-left:4px solid ${esc(k.warna || '#d9822b')};padding-left:0.5rem">${esc(k.nama)}</strong><br/>
        <span class="muted">${esc(k.hari)} • ${esc(k.jenis === 'blokir' ? 'Blokir jam' : 'Sisipan')} • ${esc(kegiatanTimeLabel(k, cfg))}</span>
        ${k.catatan ? `<br/><span style="font-size:0.8rem">${esc(k.catatan)}</span>` : ''}
      </p>
      <div class="dialog-actions" style="flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-secondary" id="jd-kgt-edit">Edit</button>
        <button type="button" class="btn btn-sm btn-danger" id="jd-kgt-del">Hapus</button>
      </div>
    `;
    div.querySelector('#jd-kgt-edit').onclick = () => {
      closeDialog();
      openKegiatanDialog(k);
    };
    div.querySelector('#jd-kgt-del').onclick = async () => {
      if (!await confirmDialog('Hapus Kegiatan?', `${k.nama} akan dihapus dari jadwal.`)) return;
      try {
        await api.deleteKegiatanKustom(k.id);
        kegiatan = await api.listKegiatanKustom().catch(() => []);
        closeDialog();
        toast('Kegiatan dihapus', 'ok');
        draw();
      } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
    };
    openDialog('Detail Kegiatan', div);
  }

  function openKegiatanDialog(editItem = null) {
    const cfg = getJamCfg();
    const selDays = editItem
      ? String(editItem.hari || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
      : ['senin'];
    const isRangeInit = editItem?.waktu_mode === 'range';
    const hariList = config.HARI_LIST || ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

    const div = document.createElement('div');
    div.innerHTML = `
      <div style="margin-bottom:0.65rem">
        <div style="font-size:0.7rem;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:0.35rem">Preset Cepat</div>
        <div class="chip-row" style="margin-bottom:0">
          <button type="button" class="chip" data-preset="upacara">+ Upacara</button>
          <button type="button" class="chip" data-preset="literasi">+ Literasi</button>
          <button type="button" class="chip" data-preset="jumat_pagi">+ Jumat Pagi</button>
          <button type="button" class="chip" data-preset="mbg">+ MBG</button>
          <button type="button" class="chip" data-preset="ishoma">+ Ishoma</button>
        </div>
      </div>

      <form id="jd-kgt-form" style="border-top:1px solid var(--border);padding-top:0.65rem">
        <div class="grid-2">
          <div><label>Nama</label><input name="nama" required value="${esc(editItem?.nama || '')}" placeholder="Mis. Senam Pagi / P5" /></div>
          <div><label>Jenis</label><select name="jenis"><option value="blokir" ${editItem?.jenis !== 'sisipan' ? 'selected' : ''}>Blokir (ganti jam)</option><option value="sisipan" ${editItem?.jenis === 'sisipan' ? 'selected' : ''}>Sisipan</option></select></div>
        </div>
        <label>Hari</label>
        <div class="kgt-hari-grid">
          ${hariList.map((h) => `
            <label class="kgt-hari-pill">
              <input type="checkbox" name="hari_cb" value="${esc(h)}" ${selDays.includes(h.toLowerCase()) ? 'checked' : ''} />
              <span>${esc(h.slice(0, 3))}</span>
            </label>
          `).join('')}
        </div>
        <label>Mode Waktu</label>
        <select name="waktu_mode" id="jd-kgt-mode">
          <option value="before_jam" ${!editItem || editItem.waktu_mode === 'before_jam' ? 'selected' : ''}>Sebelum jam ke-</option>
          <option value="after_jam" ${editItem?.waktu_mode === 'after_jam' ? 'selected' : ''}>Setelah jam ke-</option>
          <option value="range" ${isRangeInit ? 'selected' : ''}>Rentang waktu</option>
        </select>
        <div id="jd-kgt-jam-wrap" class="grid-2" ${isRangeInit ? 'hidden' : ''}>
          <div><label>Jam ke-</label><input type="number" name="jam_ke" value="${esc(editItem?.jam_ke || 1)}" min="1" /></div>
          <div><label>Durasi (menit)</label><input type="number" name="durasi_menit" value="${esc(editItem?.durasi_menit || 20)}" min="5" /></div>
        </div>
        <div id="jd-kgt-range-wrap" class="grid-2" ${isRangeInit ? '' : 'hidden'}>
          <div><label>Jam Mulai</label><input type="time" name="waktu_mulai" value="${esc(editItem?.waktu_mulai || '07:00')}" /></div>
          <div><label>Jam Selesai</label><input type="time" name="waktu_selesai" value="${esc(editItem?.waktu_selesai || '07:45')}" /></div>
        </div>
        <div class="grid-2">
          <div><label>Warna</label><input type="color" name="warna" value="${esc(editItem?.warna || '#e5a93c')}" /></div>
          <div><label>Catatan</label><input name="catatan" value="${esc(editItem?.catatan || '')}" placeholder="Opsional" /></div>
        </div>
        <div style="display:flex;gap:0.4rem;flex-wrap:wrap">
          <button type="submit" class="btn btn-primary btn-sm">${editItem ? 'Perbarui Kegiatan' : 'Simpan Kegiatan'}</button>
          ${editItem ? `<button type="button" class="btn btn-secondary btn-sm" id="jd-kgt-reset">Batal Edit</button>` : ''}
        </div>
      </form>

      <div style="border-top:1px solid var(--border);margin-top:0.85rem;padding-top:0.65rem">
        <div style="font-size:0.7rem;font-weight:800;color:var(--muted);text-transform:uppercase;margin-bottom:0.4rem">Daftar Kegiatan (${kegiatan.length})</div>
        ${kegiatan.map((k) => `
          <div class="list-item" style="padding:0.45rem 0">
            <div style="border-left:4px solid ${esc(k.warna || '#d9822b')};padding-left:0.5rem;min-width:0">
              <strong style="font-size:0.82rem">${esc(k.nama)}</strong>
              <div class="muted" style="font-size:0.72rem">${esc(k.hari)} • ${esc(k.jenis)} • ${esc(kegiatanTimeLabel(k, cfg))}</div>
            </div>
            <div style="display:flex;gap:0.3rem;flex:none">
              <button type="button" class="btn btn-sm btn-secondary" data-edit-kgt="${esc(k.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-danger" data-del-kgt="${esc(k.id)}">Hapus</button>
            </div>
          </div>
        `).join('') || '<p class="muted" style="font-size:0.8rem">Belum ada kegiatan kustom.</p>'}
      </div>
    `;

    const modeSel = div.querySelector('#jd-kgt-mode');
    modeSel.onchange = () => {
      const isRange = modeSel.value === 'range';
      div.querySelector('#jd-kgt-jam-wrap').hidden = isRange;
      div.querySelector('#jd-kgt-range-wrap').hidden = !isRange;
    };
    const resetBtn = div.querySelector('#jd-kgt-reset');
    if (resetBtn) resetBtn.onclick = () => { closeDialog(); openKegiatanDialog(null); };

    div.querySelectorAll('[data-preset]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api.applyPresetKegiatan(b.dataset.preset);
          kegiatan = await api.listKegiatanKustom().catch(() => []);
          toast('Preset ditambahkan', 'ok');
          closeDialog();
          draw();
          openKegiatanDialog(null);
        } catch (err) { toast('Gagal menambah preset: ' + err.message, 'err'); }
      };
    });
    div.querySelector('#jd-kgt-form').onsubmit = async (e) => {
      e.preventDefault();
      const hariDipilih = Array.from(e.target.querySelectorAll('input[name="hari_cb"]:checked')).map((el) => el.value);
      if (!hariDipilih.length) { toast('Pilih minimal 1 hari', 'err'); return; }
      const payload = Object.fromEntries(new FormData(e.target));
      delete payload.hari_cb;
      payload.hari = hariDipilih.join(',');
      if (editItem?.id) payload.id = editItem.id;
      try {
        await api.saveKegiatanKustom(payload);
        kegiatan = await api.listKegiatanKustom().catch(() => []);
        toast(editItem ? 'Kegiatan diperbarui' : 'Kegiatan disimpan', 'ok');
        closeDialog();
        draw();
        openKegiatanDialog(null);
      } catch (err) { toast('Gagal menyimpan: ' + err.message, 'err'); }
    };
    div.querySelectorAll('[data-edit-kgt]').forEach((b) => {
      b.onclick = () => {
        const item = kegiatan.find((x) => String(x.id) === b.dataset.editKgt);
        if (item) { closeDialog(); openKegiatanDialog(item); }
      };
    });
    div.querySelectorAll('[data-del-kgt]').forEach((b) => {
      b.onclick = async () => {
        if (!await confirmDialog('Hapus Kegiatan?', 'Hapus kegiatan kustom ini dari jadwal?')) return;
        try {
          await api.deleteKegiatanKustom(b.dataset.delKgt);
          kegiatan = await api.listKegiatanKustom().catch(() => []);
          toast('Kegiatan dihapus', 'ok');
          closeDialog();
          draw();
          openKegiatanDialog(null);
        } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
      };
    });

    openDialog(editItem ? 'Edit Kegiatan Kustom' : 'Kegiatan Kustom', div);
  }

  // Kelompokkan slot berurutan dengan kelas+mapel yang sama menjadi 1 balok multi-JP
  function buildBlocks(activeDays, cfg) {
    const blocks = [];
    activeDays.forEach((hari) => {
      const slots = jadwal
        .filter((j) => j.hari === hari)
        .sort((a, b) => Number(a.jam_ke) - Number(b.jam_ke));
      const maxJp = getDayMaxJp(hari, cfg);
      let i = 0;
      while (i < slots.length) {
        const cur = slots[i];
        const startJp = Number(cur.jam_ke);
        let dur = 1;
        while (
          i + dur < slots.length &&
          Number(slots[i + dur].jam_ke) === startJp + dur &&
          slots[i + dur].kelas === cur.kelas &&
          slots[i + dur].mapel === cur.mapel &&
          startJp + dur <= maxJp
        ) {
          dur++;
        }
        blocks.push({ hari, startJp, dur, kelas: cur.kelas, mapel: cur.mapel, ruang: cur.ruang || '' });
        i += dur;
      }
    });
    return blocks;
  }

  function canPlace(hari, startJp, dur, cfg, ignoreBlock = null) {
    const maxJp = getDayMaxJp(hari, cfg);
    if (maxJp === 0 || startJp < 1 || startJp + dur - 1 > maxJp) return false;
    const endJp = startJp + dur - 1;
    for (let jp = startJp; jp <= endJp; jp++) {
      if (ignoreBlock && ignoreBlock.hari === hari && jp >= ignoreBlock.startJp && jp < ignoreBlock.startJp + ignoreBlock.dur) continue;
      if (jadwal.some((j) => j.hari === hari && Number(j.jam_ke) === jp)) return false;
    }
    return true;
  }

  async function saveItemsBatch(items) {
    try {
      const res = await api.saveJadwalBatch(items);
      const savedList = Array.isArray(res?.items) ? res.items : items;
      savedList.forEach((s) => {
        jadwal = jadwal.filter((x) => !(x.hari === s.hari && Number(x.jam_ke) === Number(s.jam_ke)));
        jadwal.push(s);
      });
    } catch {
      for (const it of items) {
        const saved = await api.saveJadwal(it);
        jadwal = jadwal.filter((x) => !(x.hari === saved.hari && Number(x.jam_ke) === Number(saved.jam_ke)));
        jadwal.push(saved);
      }
    }
  }

  async function deleteBlockSlots(block) {
    for (let k = 0; k < block.dur; k++) {
      const jp = block.startJp + k;
      await api.deleteJadwal(block.hari, jp);
      jadwal = jadwal.filter((x) => !(x.hari === block.hari && Number(x.jam_ke) === jp));
    }
  }

  async function placeBlock(hari, startJp, payload, cfg) {
    if (busy) return;
    const ignore = payload.type === 'move' ? payload.block : null;
    if (!canPlace(hari, startJp, payload.dur, cfg, ignore)) {
      toast('Slot tidak cukup / bentrok', 'err');
      return;
    }
    busy = true;
    try {
      if (payload.type === 'move' && payload.block) {
        await deleteBlockSlots(payload.block);
      }
      const items = [];
      for (let k = 0; k < payload.dur; k++) {
        items.push({ hari, jam_ke: startJp + k, kelas: payload.kelas, mapel: payload.mapel, ruang: payload.ruang || '' });
      }
      await saveItemsBatch(items);
      toast(`${payload.kelas} → ${DAY_SHORT[hari]} ${jpName(startJp, cfg)}`, 'ok');
    } catch (err) {
      toast('Gagal menyimpan: ' + err.message, 'err');
    } finally {
      busy = false;
      draw();
    }
  }

  function openJamDialog() {
    const cfg = getJamCfg();
    let draftReg = cfg.istirahat.map((x) => ({ setelah_jam: Number(x.setelah_jam) || 3, durasi: Number(x.durasi) || 15, nama: x.nama || 'Istirahat' }));
    let draftJum = cfg.jfIstirahat.map((x) => ({ setelah_jam: Number(x.setelah_jam) || 2, durasi: Number(x.durasi) || 15, nama: x.nama || 'Istirahat Jumat' }));
    let regModeDraft = cfg.regMode;
    let draftRegSlots = cfg.regSlots.length
      ? cfg.regSlots.map((s) => ({ start: String(s.start).slice(0, 5), end: String(s.end).slice(0, 5), type: s.type || 'jp', label: s.label || '' }))
      : [
          { start: '06:50', end: '07:25', type: 'kgt', label: 'Doa & MBG' },
          { start: '07:25', end: '08:05', type: 'jp', label: '' },
          { start: '08:05', end: '08:45', type: 'jp', label: '' },
          { start: '08:45', end: '09:25', type: 'jp', label: '' },
          { start: '09:25', end: '10:05', type: 'jp', label: '' },
          { start: '10:05', end: '10:30', type: 'brk', label: 'Istirahat' },
          { start: '10:30', end: '11:10', type: 'jp', label: '' },
          { start: '11:10', end: '11:45', type: 'jp', label: '' },
          { start: '11:45', end: '12:45', type: 'brk', label: 'Ishoma' },
          { start: '12:45', end: '13:25', type: 'jp', label: '' },
          { start: '13:25', end: '14:05', type: 'jp', label: '' },
        ];
    let jfModeDraft = cfg.jfMode;
    let draftJumSlots = cfg.jfSlots.length
      ? cfg.jfSlots.map((s) => ({ start: String(s.start).slice(0, 5), end: String(s.end).slice(0, 5), type: s.type || 'jp', label: s.label || '' }))
      : [
          { start: '06:50', end: '07:50', type: 'kgt', label: 'Jumat Pagi' },
          { start: '07:50', end: '08:35', type: 'jp', label: 'Pembinaan Wali' },
          { start: '08:35', end: '09:10', type: 'brk', label: 'Istirahat' },
          { start: '09:10', end: '09:50', type: 'jp', label: 'Pelajaran' },
          { start: '09:50', end: '10:30', type: 'jp', label: 'Pelajaran' },
        ];

    const div = document.createElement('div');
    div.innerHTML = `
      <div class="tp-row-flex tp-between" style="margin-bottom:0.65rem">
        <div class="tp-seg" id="jd-tab-seg">
          <button type="button" class="active" data-jtab="reg">Sen–Kam</button>
          <button type="button" data-jtab="jum">Jumat</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:0.45rem;margin-bottom:0.65rem">
        <div><label>Label JP</label><input type="text" id="jd-jp-label" value="${esc(cfg.jpLabel)}" placeholder="JP / Jam / Ke-" style="margin-bottom:0" /></div>
        <div><label>Mulai Nomor</label><select id="jd-jp-start" style="margin-bottom:0"><option value="1" ${cfg.jpStart === 1 ? 'selected' : ''}>1, 2, 3…</option><option value="0" ${cfg.jpStart === 0 ? 'selected' : ''}>0, 1, 2…</option></select></div>
      </div>

      <div id="jd-panel-reg" style="border-top:1px solid var(--border);padding-top:0.65rem">
        <div class="tp-row-flex tp-between" style="margin-bottom:0.55rem;flex-wrap:wrap;gap:0.35rem">
          <div class="tp-seg" id="jd-reg-mode-seg">
            <button type="button" class="${regModeDraft === 'auto' ? 'active' : ''}" data-regm="auto">Otomatis</button>
            <button type="button" class="${regModeDraft === 'manual' ? 'active' : ''}" data-regm="manual">Per Baris (Manual)</button>
          </div>
        </div>
        <div id="jd-reg-auto" ${regModeDraft === 'manual' ? 'hidden' : ''}>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45rem;margin-bottom:0.65rem">
            <div><label>Mulai</label><input type="time" id="jd-mulai" value="${esc(cfg.mulai)}" style="margin-bottom:0" /></div>
            <div><label>Durasi (m)</label><input type="number" id="jd-durasi" min="20" max="60" value="${cfg.durasi}" style="margin-bottom:0" /></div>
            <div><label>Jumlah</label><input type="number" id="jd-jumlah" min="4" max="12" value="${cfg.jumlah}" style="margin-bottom:0" /></div>
          </div>
          <div class="tp-row-flex tp-between" style="margin-bottom:0.35rem">
            <strong style="font-size:0.76rem">Istirahat (Sen–Kam)</strong>
            <button type="button" class="btn btn-sm btn-secondary" id="jd-add-brk-reg">+ Tambah</button>
          </div>
          <div class="jd-brk-hd"><span>Setelah</span><span>Menit</span><span>Nama</span><span></span></div>
          <div id="jd-brk-reg"></div>
        </div>
        <div id="jd-reg-manual" ${regModeDraft === 'manual' ? '' : 'hidden'}>
          <div class="tp-row-flex tp-between" style="margin-bottom:0.35rem;flex-wrap:wrap;gap:0.3rem">
            <strong style="font-size:0.75rem">Baris Waktu Sen–Kam</strong>
            <div style="display:flex;gap:0.3rem">
              <button type="button" class="btn btn-sm btn-secondary" id="jd-preset-reg">Preset 06.50–14.05</button>
              <button type="button" class="btn btn-sm btn-secondary" id="jd-add-rrow">+ Baris</button>
            </div>
          </div>
          <div class="jd-jrow-hd"><span>Mulai</span><span>Selesai</span><span>Jenis</span><span>Label</span><span></span></div>
          <div id="jd-rrows-box"></div>
        </div>
      </div>

      <div id="jd-panel-jum" style="border-top:1px solid var(--border);padding-top:0.65rem" hidden>
        <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;font-size:0.78rem;margin-bottom:0.55rem">
          <input type="checkbox" id="jd-jum-on" ${cfg.jumatOn ? 'checked' : ''} style="margin:0" />
          Aktifkan jam khusus Jumat
        </label>
        <div id="jd-jum-wrap" style="opacity:${cfg.jumatOn ? '1' : '0.45'}">
          <div class="tp-row-flex tp-between" style="margin-bottom:0.55rem;flex-wrap:wrap;gap:0.35rem">
            <div class="tp-seg" id="jd-jf-mode-seg">
              <button type="button" class="${jfModeDraft === 'auto' ? 'active' : ''}" data-jfm="auto">Otomatis</button>
              <button type="button" class="${jfModeDraft === 'manual' ? 'active' : ''}" data-jfm="manual">Per Baris (Manual)</button>
            </div>
          </div>
          <div id="jd-jf-auto" ${jfModeDraft === 'manual' ? 'hidden' : ''}>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45rem;margin-bottom:0.65rem">
              <div><label>Mulai</label><input type="time" id="jd-jf-mulai" value="${esc(cfg.jfMulai)}" style="margin-bottom:0" /></div>
              <div><label>Durasi (m)</label><input type="number" id="jd-jf-durasi" min="20" max="60" value="${cfg.jfDurasi}" style="margin-bottom:0" /></div>
              <div><label>Jumlah</label><input type="number" id="jd-jf-jumlah" min="1" max="10" value="${cfg.jfJumlah}" style="margin-bottom:0" /></div>
            </div>
            <div class="tp-row-flex tp-between" style="margin-bottom:0.35rem">
              <strong style="font-size:0.76rem">Istirahat Jumat</strong>
              <button type="button" class="btn btn-sm btn-secondary" id="jd-add-brk-jum">+ Tambah</button>
            </div>
            <div class="jd-brk-hd"><span>Setelah</span><span>Menit</span><span>Nama</span><span></span></div>
            <div id="jd-brk-jum"></div>
          </div>
          <div id="jd-jf-manual" ${jfModeDraft === 'manual' ? '' : 'hidden'}>
            <div class="tp-row-flex tp-between" style="margin-bottom:0.35rem;flex-wrap:wrap;gap:0.3rem">
              <strong style="font-size:0.75rem">Baris Waktu Jumat</strong>
              <div style="display:flex;gap:0.3rem">
                <button type="button" class="btn btn-sm btn-secondary" id="jd-preset-jum">Preset 06.50–10.30</button>
                <button type="button" class="btn btn-sm btn-secondary" id="jd-add-jrow">+ Baris</button>
              </div>
            </div>
            <div class="jd-jrow-hd"><span>Mulai</span><span>Selesai</span><span>Jenis</span><span>Label</span><span></span></div>
            <div id="jd-jrows-box"></div>
          </div>
        </div>
      </div>

      <div style="border-top:1px solid var(--border);margin-top:0.65rem;padding-top:0.55rem">
        <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;font-size:0.78rem;margin:0">
          <input type="checkbox" id="jd-sab-on" ${cfg.sabtuOn ? 'checked' : ''} style="margin:0" />
          Aktifkan hari Sabtu
        </label>
      </div>

      <div class="dialog-actions">
        <button type="button" class="btn btn-sm btn-secondary" id="jd-cancel-jam">Batal</button>
        <button type="button" class="btn btn-sm btn-primary" id="jd-save-jam">Terapkan</button>
      </div>
    `;

    function drawBrks(targetSel, arr) {
      const box = div.querySelector(targetSel);
      box.innerHTML = arr.map((b, i) => `
        <div class="jd-brk-edit">
          <input type="number" min="1" max="11" value="${b.setelah_jam}" data-bi="${i}" data-bf="setelah_jam" />
          <input type="number" min="5" max="90" value="${b.durasi}" data-bi="${i}" data-bf="durasi" />
          <input type="text" value="${esc(b.nama || '')}" placeholder="Istirahat" data-bi="${i}" data-bf="nama" />
          <button type="button" class="tp-icon-btn del" data-bdel="${i}">✕</button>
        </div>
      `).join('');
      box.querySelectorAll('[data-bi]').forEach((inp) => {
        inp.onchange = () => {
          const idx = Number(inp.dataset.bi);
          const f = inp.dataset.bf;
          arr[idx][f] = f === 'nama' ? inp.value : (Number(inp.value) || 0);
        };
      });
      box.querySelectorAll('[data-bdel]').forEach((btn) => {
        btn.onclick = () => { arr.splice(Number(btn.dataset.bdel), 1); drawBrks(targetSel, arr); };
      });
    }

    function drawJumRows() {
      const box = div.querySelector('#jd-jrows-box');
      if (!box) return;
      box.innerHTML = draftJumSlots.map((s, i) => `
        <div class="jd-jrow-edit">
          <input type="time" value="${esc(s.start)}" data-ji="${i}" data-jf="start" />
          <input type="time" value="${esc(s.end)}" data-ji="${i}" data-jf="end" />
          <select data-ji="${i}" data-jf="type">
            <option value="jp" ${s.type === 'jp' ? 'selected' : ''}>JP</option>
            <option value="brk" ${s.type === 'brk' ? 'selected' : ''}>Istirahat</option>
            <option value="kgt" ${s.type === 'kgt' ? 'selected' : ''}>Kegiatan</option>
          </select>
          <input type="text" value="${esc(s.label || '')}" placeholder="Keterangan" data-ji="${i}" data-jf="label" />
          <button type="button" class="tp-icon-btn del" data-jdel="${i}">✕</button>
        </div>
      `).join('');
      box.querySelectorAll('[data-ji]').forEach((inp) => {
        inp.onchange = () => { draftJumSlots[Number(inp.dataset.ji)][inp.dataset.jf] = inp.value; };
      });
      box.querySelectorAll('[data-jdel]').forEach((btn) => {
        btn.onclick = () => { draftJumSlots.splice(Number(btn.dataset.jdel), 1); drawJumRows(); };
      });
    }

    function drawRegRows() {
      const box = div.querySelector('#jd-rrows-box');
      if (!box) return;
      box.innerHTML = draftRegSlots.map((s, i) => `
        <div class="jd-jrow-edit">
          <input type="time" value="${esc(s.start)}" data-ri="${i}" data-rf="start" />
          <input type="time" value="${esc(s.end)}" data-ri="${i}" data-rf="end" />
          <select data-ri="${i}" data-rf="type">
            <option value="jp" ${s.type === 'jp' ? 'selected' : ''}>JP</option>
            <option value="brk" ${s.type === 'brk' ? 'selected' : ''}>Istirahat</option>
            <option value="kgt" ${s.type === 'kgt' ? 'selected' : ''}>Kegiatan</option>
          </select>
          <input type="text" value="${esc(s.label || '')}" placeholder="Keterangan" data-ri="${i}" data-rf="label" />
          <button type="button" class="tp-icon-btn del" data-rdel="${i}">✕</button>
        </div>
      `).join('');
      box.querySelectorAll('[data-ri]').forEach((inp) => {
        inp.onchange = () => { draftRegSlots[Number(inp.dataset.ri)][inp.dataset.rf] = inp.value; };
      });
      box.querySelectorAll('[data-rdel]').forEach((btn) => {
        btn.onclick = () => { draftRegSlots.splice(Number(btn.dataset.rdel), 1); drawRegRows(); };
      });
    }

    drawBrks('#jd-brk-reg', draftReg);
    drawBrks('#jd-brk-jum', draftJum);
    drawRegRows();
    drawJumRows();

    div.querySelectorAll('#jd-reg-mode-seg [data-regm]').forEach((b) => {
      b.onclick = () => {
        regModeDraft = b.dataset.regm;
        div.querySelectorAll('#jd-reg-mode-seg [data-regm]').forEach((x) => x.classList.toggle('active', x === b));
        div.querySelector('#jd-reg-auto').hidden = regModeDraft === 'manual';
        div.querySelector('#jd-reg-manual').hidden = regModeDraft !== 'manual';
      };
    });
    div.querySelector('#jd-add-rrow').onclick = () => {
      const last = draftRegSlots[draftRegSlots.length - 1];
      const nextStart = last?.end || '07:00';
      draftRegSlots.push({ start: nextStart, end: fmtMin(toMin(nextStart) + 40), type: 'jp', label: '' });
      drawRegRows();
    };
    div.querySelector('#jd-preset-reg').onclick = () => {
      draftRegSlots = [
        { start: '06:50', end: '07:25', type: 'kgt', label: 'Doa & MBG' },
        { start: '07:25', end: '08:05', type: 'jp', label: '' },
        { start: '08:05', end: '08:45', type: 'jp', label: '' },
        { start: '08:45', end: '09:25', type: 'jp', label: '' },
        { start: '09:25', end: '10:05', type: 'jp', label: '' },
        { start: '10:05', end: '10:30', type: 'brk', label: 'Istirahat' },
        { start: '10:30', end: '11:10', type: 'jp', label: '' },
        { start: '11:10', end: '11:45', type: 'jp', label: '' },
        { start: '11:45', end: '12:45', type: 'brk', label: 'Ishoma' },
        { start: '12:45', end: '13:25', type: 'jp', label: '' },
        { start: '13:25', end: '14:05', type: 'jp', label: '' },
      ];
      drawRegRows();
    };

    div.querySelectorAll('#jd-jf-mode-seg [data-jfm]').forEach((b) => {
      b.onclick = () => {
        jfModeDraft = b.dataset.jfm;
        div.querySelectorAll('#jd-jf-mode-seg [data-jfm]').forEach((x) => x.classList.toggle('active', x === b));
        div.querySelector('#jd-jf-auto').hidden = jfModeDraft === 'manual';
        div.querySelector('#jd-jf-manual').hidden = jfModeDraft !== 'manual';
      };
    });
    div.querySelector('#jd-add-jrow').onclick = () => {
      const last = draftJumSlots[draftJumSlots.length - 1];
      const nextStart = last?.end || '07:00';
      draftJumSlots.push({ start: nextStart, end: fmtMin(toMin(nextStart) + 40), type: 'jp', label: 'Pelajaran' });
      drawJumRows();
    };
    div.querySelector('#jd-preset-jum').onclick = () => {
      draftJumSlots = [
        { start: '06:50', end: '07:50', type: 'kgt', label: 'Jumat Pagi' },
        { start: '07:50', end: '08:35', type: 'jp', label: 'Pembinaan Wali' },
        { start: '08:35', end: '09:10', type: 'brk', label: 'Istirahat' },
        { start: '09:10', end: '09:50', type: 'jp', label: 'Pelajaran' },
        { start: '09:50', end: '10:30', type: 'jp', label: 'Pelajaran' },
      ];
      drawJumRows();
    };

    div.querySelectorAll('[data-jtab]').forEach((b) => {
      b.onclick = () => {
        const tab = b.dataset.jtab;
        div.querySelectorAll('[data-jtab]').forEach((x) => x.classList.toggle('active', x === b));
        div.querySelector('#jd-panel-reg').hidden = tab !== 'reg';
        div.querySelector('#jd-panel-jum').hidden = tab !== 'jum';
      };
    });
    div.querySelector('#jd-add-brk-reg').onclick = () => { draftReg.push({ setelah_jam: 4, durasi: 15, nama: 'Istirahat' }); drawBrks('#jd-brk-reg', draftReg); };
    div.querySelector('#jd-add-brk-jum').onclick = () => { draftJum.push({ setelah_jam: 2, durasi: 15, nama: 'Istirahat Jumat' }); drawBrks('#jd-brk-jum', draftJum); };
    div.querySelector('#jd-jum-on').onchange = (e) => { div.querySelector('#jd-jum-wrap').style.opacity = e.target.checked ? '1' : '0.45'; };
    div.querySelector('#jd-cancel-jam').onclick = closeDialog;

    div.querySelector('#jd-save-jam').onclick = async () => {
      const btn = div.querySelector('#jd-save-jam');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      const nextOv = { ...(cfg.rawOverride || {}) };
      const sabOn = div.querySelector('#jd-sab-on').checked;
      nextOv.Sabtu = sabOn ? { aktif: true } : { aktif: false };
      if (regModeDraft === 'manual') {
        nextOv.Reguler = { slots: draftRegSlots.filter((s) => s.start && s.end) };
      } else {
        delete nextOv.Reguler;
      }
      const jumOn = div.querySelector('#jd-jum-on').checked;
      nextOv.Jumat = jumOn ? (
        jfModeDraft === 'manual'
          ? {
              aktif: true,
              slots: draftJumSlots.filter((s) => s.start && s.end),
            }
          : {
              aktif: true,
              jam_mulai: div.querySelector('#jd-jf-mulai').value || '07:00',
              durasi_jam: Math.max(20, Number(div.querySelector('#jd-jf-durasi').value) || 35),
              jumlah_jam: Math.max(1, Math.min(10, Number(div.querySelector('#jd-jf-jumlah').value) || 6)),
              istirahat: draftJum.filter((b) => b.setelah_jam > 0 && b.durasi > 0).sort((a, b) => a.setelah_jam - b.setelah_jam),
            }
      ) : { aktif: true };

      const payload = {
        jp_label: div.querySelector('#jd-jp-label').value.trim() || 'JP',
        jp_start: String(Number(div.querySelector('#jd-jp-start').value) === 0 ? 0 : 1),
        jam_mulai: div.querySelector('#jd-mulai').value || '07:00',
        durasi_jam: String(Math.max(20, Number(div.querySelector('#jd-durasi').value) || 40)),
        jumlah_jam: String(Math.max(4, Math.min(12, Number(div.querySelector('#jd-jumlah').value) || 8))),
        istirahat: JSON.stringify(draftReg.filter((b) => b.setelah_jam > 0 && b.durasi > 0).sort((a, b) => a.setelah_jam - b.setelah_jam)),
        override_hari: JSON.stringify(nextOv),
      };

      try {
        const saved = await api.savePengaturan(payload);
        state.pengaturan = { ...state.pengaturan, ...saved };
        try { localStorage.setItem('cerminajar_pengaturan_v1', JSON.stringify(state.pengaturan)); } catch {}
        closeDialog();
        toast('Pengaturan jam diperbarui', 'ok');
        draw();
      } catch (err) {
        toast('Gagal menyimpan: ' + err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Terapkan';
      }
    };

    openDialog('Atur Jam', div);
  }

  function openBlockDetail(block, cfg) {
    const div = document.createElement('div');
    div.innerHTML = `
      <p style="font-size:0.86rem;margin-bottom:0.85rem"><strong>${esc(block.kelas)}</strong> • ${esc(block.mapel)}<br/><span class="muted">${esc(block.hari)}, ${esc(jpName(block.startJp, cfg))} (${durUnit(block.dur, cfg)})</span></p>
      <div class="dialog-actions" style="flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-accent" id="jd-to-jurnal">Buat Jurnal</button>
        <button type="button" class="btn btn-sm btn-danger" id="jd-del-block">Hapus</button>
      </div>
    `;
    div.querySelector('#jd-to-jurnal').onclick = () => {
      closeDialog();
      state.prefillJurnal = { openForm: true, tanggal: todayStr(), kelas: block.kelas, mapel: block.mapel };
      navigate('jurnal');
    };
    div.querySelector('#jd-del-block').onclick = async () => {
      if (!await confirmDialog('Hapus Balok Jadwal?', `${block.kelas} (${block.hari}, ${durUnit(block.dur, cfg)}) akan dihapus.`)) return;
      try {
        await deleteBlockSlots(block);
        closeDialog();
        toast('Slot dihapus', 'ok');
        draw();
      } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
    };
    openDialog('Detail Jadwal', div);
  }

  function openCopyDayDialog() {
    const div = document.createElement('div');
    div.innerHTML = `
      <form id="jd-copy-form">
        <div class="grid-2">
          <div><label>Dari</label><select name="from">${config.HARI_LIST.map((h) => `<option>${h}</option>`).join('')}</select></div>
          <div><label>Ke</label><select name="to">${config.HARI_LIST.map((h, i) => `<option ${i === 1 ? 'selected' : ''}>${h}</option>`).join('')}</select></div>
        </div>
        <div class="dialog-actions"><button type="submit" class="btn btn-sm btn-primary" id="jd-do-copy">Salin</button></div>
      </form>
    `;
    div.querySelector('#jd-copy-form').onsubmit = async (e) => {
      e.preventDefault();
      const { from, to } = Object.fromEntries(new FormData(e.target));
      if (from === to) { toast('Pilih hari berbeda', 'err'); return; }
      const src = jadwal.filter((j) => j.hari === from);
      if (!src.length) { toast(`Tidak ada jadwal di ${from}`, 'err'); return; }
      const btn = div.querySelector('#jd-do-copy');
      btn.disabled = true;
      try {
        await saveItemsBatch(src.map((s) => ({ hari: to, jam_ke: Number(s.jam_ke), kelas: s.kelas, mapel: s.mapel, ruang: s.ruang || '' })));
        closeDialog();
        toast(`${src.length} slot disalin`, 'ok');
        draw();
      } catch (err) {
        toast('Gagal menyalin: ' + err.message, 'err');
        btn.disabled = false;
      }
    };
    openDialog('Salin Hari', div);
  }

  function exportICS() {
    if (!jadwal.length) { toast('Belum ada jadwal', 'err'); return; }
    const cfg = getJamCfg();
    const regTl = computeRegTimeline(cfg);
    const jumInfo = computeJumSlots(cfg);
    const dayToIdx = { Minggu: 0, Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
    const dayToCode = { Minggu: 'SU', Senin: 'MO', Selasa: 'TU', Rabu: 'WE', Kamis: 'TH', Jumat: 'FR', Sabtu: 'SA' };
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const fmtDate = (d, hhmm) => {
      const [hh, mm] = String(hhmm || '07:00').split(':').map(Number);
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh || 0)}${pad(mm || 0)}00`;
    };
    const nextDate = (targetIdx) => {
      const d = new Date(now);
      d.setDate(d.getDate() + ((targetIdx - d.getDay() + 7) % 7));
      return d;
    };
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CerminAjar//Jadwal//ID', 'CALSCALE:GREGORIAN'];
    jadwal.forEach((j, idx) => {
      const slot = j.hari === 'Jumat' && cfg.jumatOn
        ? jumInfo.map.get(Number(j.jam_ke))
        : regTl.find((t) => t.kind === 'jp' && t.jp === Number(j.jam_ke));
      const d = nextDate(dayToIdx[j.hari] ?? 1);
      lines.push(
        'BEGIN:VEVENT',
        `UID:cerminajar-${j.hari}-${j.jam_ke}-${idx}@local`,
        `DTSTART:${fmtDate(d, slot?.start || '07:00')}`,
        `DTEND:${fmtDate(d, slot?.end || '07:40')}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${dayToCode[j.hari] || 'MO'}`,
        `SUMMARY:${j.kelas} - ${j.mapel}`,
        `DESCRIPTION:${j.hari} ${jpName(Number(j.jam_ke), cfg)}${j.ruang ? ' (' + j.ruang + ')' : ''}`,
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
    toast('File .ICS diunduh', 'ok');
  }

  function openPrintDialog() {
    const cfg = getJamCfg();
    const activeDays = config.HARI_LIST.filter((d) => d !== 'Sabtu' || cfg.sabtuOn);
    const regTl = computeRegTimeline(cfg);
    const jumInfo = computeJumSlots(cfg);
    const blocks = buildBlocks(activeDays, cfg);
    const kelasOpts = Array.from(new Set([...blocks.map((b) => b.kelas), ...getKelasOptions()])).filter(Boolean);
    const PAT_LABELS = ['Diagonal /', 'Diagonal \\', 'Horizontal ─', 'Titik •', 'Vertikal │', 'Silang ┼'];

    let savedMeta = {};
    try { savedMeta = JSON.parse(localStorage.getItem('ca_print_jadwal_meta') || '{}'); } catch {}
    const p = state.pengaturan || {};
    const kota = String(p.kota_sekolah || '').trim() || 'Gresik';
    const todayId = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const meta = {
      orient: savedMeta.orient === 'portrait' ? 'portrait' : 'landscape',
      colorMode: savedMeta.colorMode === 'grayscale' ? 'grayscale' : 'color',
      school: String(p.nama_sekolah || '').trim() || savedMeta.school || 'Sekolah',
      teacher: String(p.nama_guru || '').trim() || savedMeta.teacher || 'Guru Mata Pelajaran',
      teacherNip: String(p.nip_guru || '').trim() || savedMeta.teacherNip || '',
      principal: String(p.nama_kepsek || '').trim() || savedMeta.principal || '',
      principalNip: String(p.nip_kepsek || '').trim() || savedMeta.principalNip || '',
      cityDate: `${kota}, ${todayId}`,
      showKgt: savedMeta.showKgt !== false,
      showLegend: savedMeta.showLegend !== false,
      showSign: savedMeta.showSign !== false,
      useKop: savedMeta.useKop !== false && Boolean(p.kop_baris1 || p.kop_baris2 || p.kop_logo || p.kop_logo_kanan || p.kop_alamat || p.kop_nss || p.kop_npsn),
    };
    const persistMeta = () => {
      try { localStorage.setItem('ca_print_jadwal_meta', JSON.stringify(meta)); } catch {}
    };

    const colorForKelas = (kelas) => {
      const idx = Math.max(0, kelasOpts.indexOf(kelas));
      const c = LIGHT_PAL[idx % LIGHT_PAL.length];
      return { ...c, pat: idx % 6, patLabel: PAT_LABELS[idx % 6] };
    };

    const buildPaperHtml = () => {
      const totalJp = jadwal.length;
      const startMap = new Map();
      const covered = new Set();
      blocks.forEach((b) => {
        startMap.set(`${b.hari}:${b.startJp}`, b);
        for (let k = 1; k < b.dur; k++) covered.add(`${b.hari}:${b.startJp + k}`);
      });

      const praMeta = getPraJpMeta(regTl, jumInfo, activeDays);
      const praPaperRow = praMeta.show ? `<tr class="jp-ppre"><td class="jp-ptime"><div style="font-weight:900;font-size:0.62rem">Pra-JP</div><div style="font-size:0.52rem;color:#444">${esc(praMeta.preStart)}–${esc(praMeta.preEnd)}</div></td>${activeDays.map((d) => {
        if (d === 'Jumat' && cfg.jumatOn) {
          const jPre = jumInfo.preItems?.length
            ? jumInfo.preItems.map((pi) => `<div class="jp-jum-pre-p">${esc(pi.nama)} · ${esc(pi.start)}–${esc(pi.end)}</div>`).join('')
            : '';
          return `<td>${jPre}</td>`;
        }
        const kPre = meta.showKgt ? kegiatanForPraJp(d, praMeta.firstJpStart).map((k) => {
          const tm = kegiatanTimeLabel(k, cfg);
          return `<div class="jp-pkgt" style="--k-c:${meta.colorMode === 'grayscale' ? '#111' : esc(k.warna || '#d9822b')}"><div class="jp-pkgt-nm">${esc(k.nama)}</div>${tm ? `<div class="jp-pkgt-tm">${esc(tm)}</div>` : ''}</div>`;
        }).join('') : '';
        return `<td>${kPre}</td>`;
      }).join('')}</tr>` : '';
      const thead = `<thead><tr><th style="width:68px">${esc(cfg.jpLabel)}</th>${activeDays.map((d) => `<th>${esc(d)}</th>`).join('')}</tr></thead>`;
      const tbody = praPaperRow + regTl.map((row) => {
        if (row.kind === 'pre') return '';
        if (row.kind === 'brk') {
          return `<tr class="jp-pbrk"><td colspan="${activeDays.length + 1}">☕ ${esc(row.label)} • ${row.start}–${row.end} (${row.durasi} mnt)</td></tr>`;
        }
        const cells = activeDays.map((d) => {
          const isJum = d === 'Jumat' && cfg.jumatOn;
          const maxJp = getDayMaxJp(d, cfg);
          if (row.jp > maxJp) return `<td class="jp-poff"></td>`;
          const key = `${d}:${row.jp}`;
          if (covered.has(key)) return '';
          const jumSlot = isJum ? jumInfo.map.get(row.jp) : null;
          const jumBrk = isJum ? jumInfo.breaksAfter.get(row.jp) : null;
          const jumPreHtml = '';
          const renderPKgt = (list) => list.map((k) => {
            const tm = kegiatanTimeLabel(k, cfg);
            return `<div class="jp-pkgt" style="--k-c:${meta.colorMode === 'grayscale' ? '#111' : esc(k.warna || '#d9822b')}"><div class="jp-pkgt-nm">${esc(k.nama)}</div>${tm ? `<div class="jp-pkgt-tm">${esc(tm)}</div>` : ''}</div>`;
          }).join('');
          const slotStart = jumSlot ? jumSlot.start : row.start;
          const slotEnd = jumSlot ? jumSlot.end : row.end;
          const b = startMap.get(key);
          if (b) {
            const span = Math.min(b.dur, maxJp - b.startJp + 1);
            const seenK = new Set();
            const kgtList = [];
            if (meta.showKgt) {
              for (let off = 0; off < span; off++) {
                const subJp = row.jp + off;
                const subSlot = isJum ? jumInfo.map.get(subJp) : regTl.find((t) => t.kind === 'jp' && t.jp === subJp);
                kegiatanForSlot(d, subJp, subSlot?.start || slotStart, subSlot?.end || slotEnd).forEach((k) => {
                  if (!seenK.has(k.id)) { seenK.add(k.id); kgtList.push(k); }
                });
              }
            }
            const kHtml = renderPKgt(kgtList);
            const jumEnd = isJum ? jumInfo.map.get(row.jp + span - 1) : null;
            const endBrk = isJum ? jumInfo.breaksAfter.get(row.jp + span - 1) : null;
            const brkHtml = endBrk ? `<div class="jp-jum-brk-p">☕ ${esc(endBrk.nama)} ${esc(endBrk.start)}–${esc(endBrk.end)}</div>` : '';
            const c = colorForKelas(b.kelas);
            const patCls = meta.colorMode === 'grayscale' ? `jp-pat-${c.pat}` : '';
            const dTxt = isJum && jumSlot ? `${jumSlot.start}–${(jumEnd || jumSlot).end}` : durUnit(b.dur, cfg);
            return `<td rowspan="${span}">${jumPreHtml}${kHtml}<div class="jp-pblk ${patCls}" style="--c-bg:${c.bg};--c-bd:${c.bd};--c-fg:${c.fg}"><div class="jp-plbl"><span class="jp-pklas">${esc(b.kelas)}</span><span class="jp-pmapel">${esc(b.mapel)}</span><span style="font-size:0.52rem;opacity:0.78">${esc(dTxt)}</span></div></div>${brkHtml}</td>`;
          }
          const kHtml = meta.showKgt ? renderPKgt(kegiatanForSlot(d, row.jp, slotStart, slotEnd)) : '';
          const jTimeHtml = jumSlot ? `<div class="jp-jum-time-p">${esc(jumSlot.start)}–${esc(jumSlot.end)}</div>` : '';
          const jLblHtml = jumSlot?.label ? `<div class="jp-jum-lbl-p">${esc(jumSlot.label)}</div>` : '';
          const jBrkHtml = jumBrk ? `<div class="jp-jum-brk-p">☕ ${esc(jumBrk.nama)} ${esc(jumBrk.start)}–${esc(jumBrk.end)}</div>` : '';
          return `<td>${jumPreHtml}${jTimeHtml}${jLblHtml}${kHtml}${jBrkHtml}</td>`;
        }).join('');
        return `<tr><td class="jp-ptime"><div style="font-weight:900;font-size:0.66rem">${esc(jpName(row.jp, cfg))}</div><div style="font-size:0.56rem;color:#444">${row.start}–${row.end}</div></td>${cells}</tr>`;
      }).join('');

      const usedKelas = Array.from(new Set(blocks.map((b) => b.kelas)));
      const legHtml = meta.showLegend && usedKelas.length
        ? `<div class="jp-pleg"><span>Legenda:</span>${usedKelas.map((k) => {
            const c = colorForKelas(k);
            return `<span><span class="jp-psw ${meta.colorMode === 'grayscale' ? `jp-pat-${c.pat}` : ''}" style="--c-bg:${c.bg};--c-bd:${c.bd}"></span>${esc(k)}${meta.colorMode === 'grayscale' ? ` (${c.patLabel})` : ''}</span>`;
          }).join('')}</div>`
        : '';

      const signHtml = meta.showSign
        ? `<div class="jp-psign">
            <div class="jp-psign-box">
              <div>Mengetahui,<br/>Kepala Sekolah</div>
              <div class="jp-psign-space"></div>
              <div class="jp-psign-name">${esc(meta.principal) || '________________________'}</div>
              <div class="jp-psign-nip">NIP. ${esc(meta.principalNip) || '_____________________'}</div>
            </div>
            <div class="jp-psign-box">
              <div>${esc(meta.cityDate)}<br/>Guru Mata Pelajaran</div>
              <div class="jp-psign-space"></div>
              <div class="jp-psign-name">${esc(meta.teacher)}</div>
              <div class="jp-psign-nip">NIP. ${esc(meta.teacherNip) || '_____________________'}</div>
            </div>
          </div>`
        : '';

      const oScale = meta.orient === 'portrait' ? 0.85 : 1;
      const fsB12 = +(Math.max(8, Math.min(24, Number(p.kop_fs_b12) || 13)) * oScale).toFixed(1);
      const fsSek = +(Math.max(10, Math.min(32, Number(p.kop_fs_sekolah) || 17)) * oScale).toFixed(1);
      const fsAlm = +(Math.max(6, Math.min(16, Number(p.kop_fs_alamat) || 9)) * oScale).toFixed(1);
      const fsNss = +(Math.max(6, Math.min(18, Number(p.kop_fs_nss) || 10)) * oScale).toFixed(1);
      const lgSz = Math.round(Math.max(40, Math.min(100, Number(p.kop_logo_size) || 64)) * oScale);
      const lgAl = ['flex-start', 'center', 'flex-end'].includes(p.kop_logo_align) ? p.kop_logo_align : 'center';
      const lgPad = Math.round(Math.max(0, Math.min(36, Number(p.kop_logo_pad) || 0)) * oScale);
      const slotSt = `width:${lgSz}px;height:${lgSz}px`;
      const imgSt = `max-width:${lgSz}px;max-height:${lgSz}px`;
      const hasAnyLogo = Boolean(p.kop_logo || p.kop_logo_kanan);
      const line5 = [p.kop_nss ? `NSS : ${p.kop_nss}` : '', p.kop_npsn ? `NPSN : ${p.kop_npsn}` : ''].filter(Boolean).join('        ');
      const kopHtml = meta.useKop
        ? `<div class="kop-inner" style="font-family:'Times New Roman',Times,Georgia,serif;margin-bottom:4px;align-items:${lgAl};padding-inline:${lgPad}px">
            ${p.kop_logo ? `<div class="kop-logo-slot" style="${slotSt}"><img src="${esc(p.kop_logo)}" style="${imgSt}" alt="Logo kiri" /></div>` : (hasAnyLogo ? `<div class="kop-logo-slot" style="${slotSt}"></div>` : '')}
            <div class="kop-text">
              ${p.kop_baris1 ? `<div class="kop-l1" style="font-size:${fsB12}pt">${esc(p.kop_baris1)}</div>` : ''}
              ${p.kop_baris2 ? `<div class="kop-l2" style="font-size:${fsB12}pt">${esc(p.kop_baris2)}</div>` : ''}
              <div class="kop-l3" style="font-size:${fsSek}pt">${esc(meta.school)}</div>
              ${(p.kop_alamat || p.kop_kontak) ? `<div class="kop-l4" style="font-size:${fsAlm}pt">${esc(p.kop_alamat || '')}${p.kop_kontak ? `<br/>${esc(p.kop_kontak)}` : ''}</div>` : ''}
              ${line5 ? `<div class="kop-l5" style="font-size:${fsNss}pt">${esc(line5)}</div>` : ''}
            </div>
            ${p.kop_logo_kanan ? `<div class="kop-logo-slot" style="${slotSt}"><img src="${esc(p.kop_logo_kanan)}" style="${imgSt}" alt="Logo kanan" /></div>` : (hasAnyLogo ? `<div class="kop-logo-slot" style="${slotSt}"></div>` : '')}
          </div>
          <div style="text-align:center;margin:2px 0 4px">
            <div class="jp-ptitle" style="font-size:0.92rem">JADWAL MENGAJAR</div>
            <div style="font-size:0.62rem;color:#333">Semester: <strong>${esc(state.semester)}</strong> • ${esc(meta.teacher)} • <strong>${esc(durUnit(totalJp, cfg))}/minggu</strong></div>
          </div>`
        : `<div class="jp-phead">
            <div><div class="jp-pschool">${esc(meta.school)}</div><div class="jp-ptitle">JADWAL MENGAJAR</div></div>
            <div class="jp-pmeta"><div>Semester: <strong>${esc(state.semester)}</strong></div><div>${esc(meta.teacher)} • <strong>${esc(durUnit(totalJp, cfg))}/minggu</strong></div></div>
          </div>`;

      return `<div class="jp-paper ${meta.orient} ${meta.colorMode}">
        ${kopHtml}
        <table class="jp-ptbl">${thead}<tbody>${tbody}</tbody></table>
        ${legHtml}${signHtml}
      </div>`;
    };

    const makeCanvasPattern = (c2d, patIdx) => {
      const pc = document.createElement('canvas');
      pc.width = 16; pc.height = 16;
      const p = pc.getContext('2d');
      p.fillStyle = '#fff'; p.fillRect(0, 0, 16, 16);
      p.strokeStyle = '#b0b0b0'; p.fillStyle = '#888'; p.lineWidth = 2;
      if (patIdx === 0) { p.beginPath(); p.moveTo(-4, 16); p.lineTo(16, -4); p.moveTo(4, 24); p.lineTo(24, 4); p.stroke(); }
      else if (patIdx === 1) { p.beginPath(); p.moveTo(-4, 0); p.lineTo(16, 20); p.moveTo(4, -8); p.lineTo(24, 12); p.stroke(); }
      else if (patIdx === 2) { p.beginPath(); p.moveTo(0, 4); p.lineTo(16, 4); p.moveTo(0, 12); p.lineTo(16, 12); p.stroke(); }
      else if (patIdx === 3) { p.beginPath(); p.arc(4, 4, 2, 0, Math.PI * 2); p.arc(12, 12, 2, 0, Math.PI * 2); p.fill(); }
      else if (patIdx === 4) { p.beginPath(); p.moveTo(4, 0); p.lineTo(4, 16); p.moveTo(12, 0); p.lineTo(12, 16); p.stroke(); }
      else { p.lineWidth = 1.5; p.beginPath(); p.moveTo(0, 16); p.lineTo(16, 0); p.moveTo(0, 0); p.lineTo(16, 16); p.stroke(); }
      return c2d.createPattern(pc, 'repeat');
    };

    const loadImgSafe = (src) => new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });

    const downloadJpg = async () => {
      const isLand = meta.orient === 'landscape';
      const W = isLand ? 1754 : 1240;
      const H = isLand ? 1240 : 1754;
      const pad = 64;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const c2d = cv.getContext('2d');
      c2d.fillStyle = '#fff'; c2d.fillRect(0, 0, W, H);

      let topY = pad + 100;
      if (meta.useKop) {
        const wScale = W / 1754; // 1.0 di Landscape, ~0.71 di Portrait
        const [imgL, imgR] = await Promise.all([loadImgSafe(p.kop_logo), loadImgSafe(p.kop_logo_kanan)]);
        const logoBox = Math.round(Math.max(40, Math.min(100, Number(p.kop_logo_size) || 64)) * 1.75 * wScale);
        const logoPad = Math.round(Math.max(0, Math.min(36, Number(p.kop_logo_pad) || 0)) * 1.75 * wScale);
        const lgAl = ['flex-start', 'center', 'flex-end'].includes(p.kop_logo_align) ? p.kop_logo_align : 'center';
        const headerEstH = Math.max(logoBox + 12, Math.round(132 * wScale));
        const logoY = lgAl === 'flex-start' ? pad + 2 : (lgAl === 'flex-end' ? pad + headerEstH - logoBox : pad + Math.round((headerEstH - logoBox) / 2));
        const drawLogo = (im, x, y) => {
          if (!im) return;
          const sc = Math.min(logoBox / im.width, logoBox / im.height);
          const dw = im.width * sc, dh = im.height * sc;
          c2d.save();
          if (meta.colorMode === 'grayscale') c2d.filter = 'grayscale(100%) contrast(1.1)';
          c2d.drawImage(im, x + (logoBox - dw) / 2, y + (logoBox - dh) / 2, dw, dh);
          c2d.restore();
        };
        drawLogo(imgL, pad + logoPad, logoY);
        drawLogo(imgR, W - pad - logoBox - logoPad, logoY);

        c2d.textAlign = 'center';
        c2d.fillStyle = '#111';
        const pt2px = 1.95 * wScale;
        const pxB12 = Math.round((Math.max(8, Math.min(24, Number(p.kop_fs_b12) || 13))) * pt2px);
        const pxSek = Math.round((Math.max(10, Math.min(32, Number(p.kop_fs_sekolah) || 17))) * pt2px);
        const pxAlm = Math.round((Math.max(6, Math.min(16, Number(p.kop_fs_alamat) || 9))) * pt2px);
        const pxNss = Math.round((Math.max(6, Math.min(18, Number(p.kop_fs_nss) || 10))) * pt2px);
        let ky = pad + Math.max(24, pxB12);
        if (p.kop_baris1) { c2d.font = `bold ${pxB12}px Georgia, serif`; c2d.fillText(String(p.kop_baris1).toUpperCase(), W / 2, ky); ky += Math.round(pxB12 * 1.18); }
        if (p.kop_baris2) { c2d.font = `bold ${pxB12}px Georgia, serif`; c2d.fillText(String(p.kop_baris2).toUpperCase(), W / 2, ky); ky += Math.round(pxSek * 1.12); }
        c2d.font = `bold ${pxSek}px Georgia, serif`;
        c2d.fillText(meta.school.toUpperCase(), W / 2, ky); ky += Math.round(pxAlm * 1.45);
        if (p.kop_alamat) { c2d.font = `${pxAlm}px Georgia, serif`; c2d.fillStyle = '#222'; c2d.fillText(p.kop_alamat, W / 2, ky); ky += Math.round(pxAlm * 1.25); }
        if (p.kop_kontak) { c2d.font = `${pxAlm}px Georgia, serif`; c2d.fillStyle = '#222'; c2d.fillText(p.kop_kontak, W / 2, ky); ky += Math.round(pxNss * 1.25); }
        const l5 = [p.kop_nss ? `NSS : ${p.kop_nss}` : '', p.kop_npsn ? `NPSN : ${p.kop_npsn}` : ''].filter(Boolean).join('        ');
        if (l5) { c2d.font = `bold ${pxNss}px Georgia, serif`; c2d.fillStyle = '#111'; c2d.fillText(l5, W / 2, ky); ky += 12; }

        const lineY = Math.max(pad + logoBox + 14, ky + 6);
        c2d.strokeStyle = '#111'; c2d.lineWidth = 4;
        c2d.beginPath(); c2d.moveTo(pad, lineY); c2d.lineTo(W - pad, lineY); c2d.stroke();
        c2d.lineWidth = 1.5;
        c2d.beginPath(); c2d.moveTo(pad, lineY + 6); c2d.lineTo(W - pad, lineY + 6); c2d.stroke();

        c2d.fillStyle = '#111'; c2d.font = '900 28px sans-serif';
        c2d.fillText('JADWAL MENGAJAR', W / 2, lineY + 38);
        c2d.font = '17px sans-serif'; c2d.fillStyle = '#333';
        c2d.fillText(`Semester: ${state.semester}  •  ${meta.teacher}  •  Total: ${durUnit(jadwal.length, cfg)}/minggu`, W / 2, lineY + 62);
        c2d.textAlign = 'left';
        topY = lineY + 82;
      } else {
        c2d.fillStyle = '#444'; c2d.font = 'bold 20px sans-serif';
        c2d.fillText(meta.school.toUpperCase(), pad, pad + 18);
        c2d.fillStyle = '#111'; c2d.font = '900 38px sans-serif';
        c2d.fillText('JADWAL MENGAJAR', pad, pad + 60);
        c2d.textAlign = 'right'; c2d.font = 'bold 20px sans-serif';
        c2d.fillText(`Semester: ${state.semester}`, W - pad, pad + 26);
        c2d.font = '19px sans-serif';
        c2d.fillText(`${meta.teacher} • Total: ${durUnit(jadwal.length, cfg)}/minggu`, W - pad, pad + 56);
        c2d.textAlign = 'left';
        const lineY = pad + 78;
        c2d.strokeStyle = '#111'; c2d.lineWidth = 4;
        c2d.beginPath(); c2d.moveTo(pad, lineY); c2d.lineTo(W - pad, lineY); c2d.stroke();
        topY = lineY + 22;
      }
      const footReserve = (meta.showLegend ? 66 : 0) + (meta.showSign ? 162 : 0) + 20;
      const tableH = H - topY - pad - footReserve;
      const jpW = isLand ? 165 : 135;
      const dayW = (W - pad * 2 - jpW) / Math.max(1, activeDays.length);
      const headH = 50;
      const brkCount = regTl.filter((r) => r.kind === 'brk').length;
      const jpCount = regTl.filter((r) => r.kind === 'jp').length;
      const brkH = 36;
      const rowH = (tableH - headH - brkCount * brkH) / Math.max(1, jpCount);

      c2d.fillStyle = meta.colorMode === 'grayscale' ? '#222' : '#2f2319';
      c2d.fillRect(pad, topY, W - pad * 2, headH);
      c2d.fillStyle = '#fff'; c2d.font = 'bold 19px sans-serif';
      c2d.textAlign = 'center'; c2d.textBaseline = 'middle';
      c2d.fillText(cfg.jpLabel.toUpperCase(), pad + jpW / 2, topY + headH / 2);
      activeDays.forEach((d, idx) => c2d.fillText(d.toUpperCase(), pad + jpW + idx * dayW + dayW / 2, topY + headH / 2));

      const jpTop = {};
      let cy = topY + headH;
      regTl.forEach((row) => {
        const h = row.kind === 'brk' ? brkH : rowH;
        if (row.kind === 'brk') {
          c2d.fillStyle = meta.colorMode === 'grayscale' ? '#eaeaea' : '#f4ebe0';
          c2d.fillRect(pad, cy, W - pad * 2, h);
          c2d.strokeStyle = '#333'; c2d.lineWidth = 1.5; c2d.strokeRect(pad, cy, W - pad * 2, h);
          c2d.fillStyle = '#222'; c2d.font = 'bold 16px sans-serif';
          c2d.fillText(`${row.label}  •  ${row.start}–${row.end} (${row.durasi} mnt)`, W / 2, cy + h / 2);
        } else {
          jpTop[row.jp] = cy;
          c2d.fillStyle = meta.colorMode === 'grayscale' ? '#f2f2f2' : '#f5f0ea';
          c2d.fillRect(pad, cy, jpW, h);
          c2d.strokeStyle = '#333'; c2d.lineWidth = 1.5; c2d.strokeRect(pad, cy, jpW, h);
          c2d.fillStyle = '#111'; c2d.font = 'bold 19px sans-serif';
          c2d.fillText(jpName(row.jp, cfg), pad + jpW / 2, cy + h / 2 - 11);
          c2d.fillStyle = '#444'; c2d.font = '15px sans-serif';
          c2d.fillText(`${row.start}–${row.end}`, pad + jpW / 2, cy + h / 2 + 12);
          activeDays.forEach((d, dIdx) => {
            const x = pad + jpW + dIdx * dayW;
            if (row.jp > getDayMaxJp(d, cfg)) { c2d.fillStyle = '#ececec'; c2d.fillRect(x, cy, dayW, h); }
            c2d.strokeStyle = '#333'; c2d.lineWidth = 1.5; c2d.strokeRect(x, cy, dayW, h);
          });
        }
        cy += h;
      });

      blocks.forEach((b) => {
        const dIdx = activeDays.indexOf(b.hari);
        if (dIdx < 0 || !jpTop[b.startJp]) return;
        const c = colorForKelas(b.kelas);
        const span = Math.min(b.dur, getDayMaxJp(b.hari, cfg) - b.startJp + 1);
        const x = pad + jpW + dIdx * dayW + 5;
        const y = jpTop[b.startJp] + 5;
        const w = dayW - 10;
        const h = (jpTop[b.startJp + span - 1] + rowH - 5) - y;
        c2d.fillStyle = meta.colorMode === 'grayscale' ? makeCanvasPattern(c2d, c.pat) : c.bg;
        c2d.fillRect(x, y, w, h);
        c2d.strokeStyle = meta.colorMode === 'grayscale' ? '#111' : c.bd;
        c2d.lineWidth = 2.4; c2d.strokeRect(x, y, w, h);
        if (meta.colorMode === 'grayscale') {
          c2d.fillStyle = 'rgba(255,255,255,0.92)';
          c2d.fillRect(x + 8, y + h / 2 - 34, Math.min(w - 16, 148), 68);
        }
        const isJum = b.hari === 'Jumat' && cfg.jumatOn;
        const dTxt = isJum
          ? `${jumInfo.map.get(b.startJp)?.start || ''}–${jumInfo.map.get(b.startJp + span - 1)?.end || ''}`
          : durUnit(b.dur, cfg);
        c2d.textAlign = 'left'; c2d.fillStyle = meta.colorMode === 'grayscale' ? '#111' : c.fg;
        c2d.font = '900 26px sans-serif'; c2d.fillText(b.kelas, x + 14, y + h / 2 - 14);
        c2d.font = 'bold 16px sans-serif'; c2d.fillText(b.mapel, x + 14, y + h / 2 + 10);
        c2d.font = '14px sans-serif'; c2d.fillText(dTxt, x + 14, y + h / 2 + 29);
      });

      if (meta.showKgt) {
        activeDays.forEach((d, dIdx) => {
          regTl.filter((r) => r.kind === 'jp' && r.jp <= getDayMaxJp(d, cfg)).forEach((r) => {
            const isJum = d === 'Jumat' && cfg.jumatOn;
            const slot = isJum ? jumInfo.map.get(r.jp) : r;
            const kList = kegiatanForSlot(d, r.jp, slot?.start, slot?.end);
            kList.forEach((k, kIdx) => {
              const x = pad + jpW + dIdx * dayW + 5;
              const y = jpTop[r.jp] + 5 + kIdx * 28;
              c2d.fillStyle = meta.colorMode === 'grayscale' ? '#e8e8e8' : '#f5efe6';
              c2d.fillRect(x, y, dayW - 10, 26);
              c2d.fillStyle = meta.colorMode === 'grayscale' ? '#111' : (k.warna || '#d9822b');
              c2d.fillRect(x, y, 5, 26);
              c2d.textAlign = 'left'; c2d.fillStyle = '#111'; c2d.font = 'bold 13px sans-serif';
              c2d.fillText(String(k.nama || '').slice(0, 22), x + 10, y + 14);
            });
          });
        });
      }

      let footY = cy + 34;
      const usedKelas = Array.from(new Set(blocks.map((b) => b.kelas)));
      if (meta.showLegend && usedKelas.length) {
        c2d.textAlign = 'left'; c2d.font = 'bold 15px sans-serif';
        let lx = pad;
        usedKelas.forEach((k) => {
          const c = colorForKelas(k);
          c2d.fillStyle = meta.colorMode === 'grayscale' ? makeCanvasPattern(c2d, c.pat) : c.bg;
          c2d.fillRect(lx, footY - 11, 28, 20);
          c2d.strokeStyle = meta.colorMode === 'grayscale' ? '#111' : c.bd;
          c2d.lineWidth = 2; c2d.strokeRect(lx, footY - 11, 28, 20);
          c2d.fillStyle = '#111';
          c2d.fillText(meta.colorMode === 'grayscale' ? `${k} (${c.patLabel})` : k, lx + 35, footY);
          lx += meta.colorMode === 'grayscale' ? 195 : 100;
        });
        footY += 54;
      }

      if (meta.showSign) {
        c2d.textAlign = 'left'; c2d.fillStyle = '#111';
        const lx = pad + (isLand ? 40 : 20);
        const rx = W - pad - (isLand ? 320 : 280);
        c2d.font = '18px sans-serif';
        c2d.fillText('Mengetahui,', lx, footY);
        c2d.fillText('Kepala Sekolah', lx, footY + 24);
        c2d.font = 'bold 18px sans-serif';
        c2d.fillText(meta.principal || '______________________', lx, footY + 94);
        c2d.font = '16px sans-serif';
        c2d.fillText(`NIP. ${meta.principalNip || '_____________________'}`, lx, footY + 118);

        c2d.font = '18px sans-serif';
        c2d.fillText(meta.cityDate, rx, footY);
        c2d.fillText('Guru Mata Pelajaran', rx, footY + 24);
        c2d.font = 'bold 18px sans-serif';
        c2d.fillText(meta.teacher, rx, footY + 94);
        c2d.font = '16px sans-serif';
        c2d.fillText(`NIP. ${meta.teacherNip || '_____________________'}`, rx, footY + 118);
      }

      cv.toBlob((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `jadwal-${meta.orient}-${meta.colorMode}.jpg`;
        a.click();
        URL.revokeObjectURL(a.href);
        toast(`JPG (${meta.orient}, ${meta.colorMode}) diunduh`, 'ok');
      }, 'image/jpeg', 0.94);
    };

    const printPdf = () => {
      let sheet = document.getElementById('ca-print-sheet');
      if (!sheet) { sheet = document.createElement('div'); sheet.id = 'ca-print-sheet'; document.body.appendChild(sheet); }
      let pageSt = document.getElementById('ca-print-page-style');
      if (!pageSt) { pageSt = document.createElement('style'); pageSt.id = 'ca-print-page-style'; document.head.appendChild(pageSt); }
      const isLand = meta.orient === 'landscape';
      const marginMm = isLand ? 7 : 9;
      pageSt.textContent = `@page { size: A4 ${meta.orient}; margin: ${marginMm}mm; }`;
      sheet.innerHTML = buildPaperHtml();
      document.body.classList.add('ca-printing-jadwal');
      const paper = sheet.querySelector('.jp-paper');
      const fitOnePage = () => {
        if (!paper) return;
        paper.style.zoom = '';
        // Temporarily measure sheet offscreen at physical print width
        const prevDisp = sheet.style.display;
        const prevVis = sheet.style.visibility;
        const prevPos = sheet.style.position;
        sheet.style.display = 'block';
        sheet.style.visibility = 'hidden';
        sheet.style.position = 'fixed';
        const pxPerMm = 96 / 25.4;
        const maxH = (isLand ? 210 - marginMm * 2 : 297 - marginMm * 2) * pxPerMm - 6;
        const targetW = (isLand ? 297 - marginMm * 2 : 210 - marginMm * 2) * pxPerMm;
        paper.style.width = `${targetW}px`;
        const h = paper.getBoundingClientRect().height;
        if (h > maxH && maxH > 0) {
          paper.style.zoom = String(Math.max(0.62, +(maxH / h).toFixed(3)));
        }
        paper.style.width = '';
        sheet.style.display = prevDisp;
        sheet.style.visibility = prevVis;
        sheet.style.position = prevPos;
      };
      const cleanup = () => {
        document.body.classList.remove('ca-printing-jadwal');
        if (paper) paper.style.zoom = '';
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      closeDialog();
      const imgs = Array.from(sheet.querySelectorAll('img'));
      Promise.all(imgs.map((im) => im.complete ? null : new Promise((r) => { im.onload = r; im.onerror = r; }))).then(() => {
        fitOnePage();
        requestAnimationFrame(() => setTimeout(() => window.print(), 120));
      });
    };

    const div = document.createElement('div');
    div.innerHTML = `
      <div class="tp-row-flex tp-between" style="margin-bottom:0.55rem;gap:0.4rem;flex-wrap:wrap">
        <div class="tp-seg" id="jp-orient-seg">
          <button type="button" class="${meta.orient === 'landscape' ? 'active' : ''}" data-v="landscape">Landscape</button>
          <button type="button" class="${meta.orient === 'portrait' ? 'active' : ''}" data-v="portrait">Portrait</button>
        </div>
        <div class="tp-seg" id="jp-color-seg">
          <button type="button" class="${meta.colorMode === 'color' ? 'active' : ''}" data-v="color">Warna</button>
          <button type="button" class="${meta.colorMode === 'grayscale' ? 'active' : ''}" data-v="grayscale">Grayscale</button>
        </div>
      </div>
      <div class="jp-print-grid">
        <div><label>Sekolah</label><input type="text" id="jp-school" value="${esc(meta.school)}" /></div>
        <div><label>Kota, Tanggal</label><input type="text" id="jp-date" value="${esc(meta.cityDate)}" /></div>
        <div><label>Nama Guru</label><input type="text" id="jp-teacher" value="${esc(meta.teacher)}" /></div>
        <div><label>NIP Guru</label><input type="text" id="jp-tnip" value="${esc(meta.teacherNip)}" placeholder="Opsional" /></div>
        <div><label>Nama Kepsek</label><input type="text" id="jp-princ" value="${esc(meta.principal)}" placeholder="Opsional" /></div>
        <div><label>NIP Kepsek</label><input type="text" id="jp-pnip" value="${esc(meta.principalNip)}" placeholder="Opsional" /></div>
      </div>
      <div class="jp-print-chks">
        <label><input type="checkbox" id="jp-chk-kop" ${meta.useKop ? 'checked' : ''} /> Header / Kop Surat</label>
        <label><input type="checkbox" id="jp-chk-kgt" ${meta.showKgt ? 'checked' : ''} /> Kegiatan Kustom</label>
        <label><input type="checkbox" id="jp-chk-leg" ${meta.showLegend ? 'checked' : ''} /> Legenda</label>
        <label><input type="checkbox" id="jp-chk-sign" ${meta.showSign ? 'checked' : ''} /> Tanda Tangan</label>
      </div>
      <div class="jp-preview-wrap" id="jp-prev"></div>
      <div class="dialog-actions" style="flex-wrap:wrap">
        <button type="button" class="btn btn-sm btn-accent" id="jp-dl-jpg">Unduh JPG</button>
        <button type="button" class="btn btn-sm btn-primary" id="jp-do-pdf">Cetak PDF</button>
      </div>
    `;

    const refreshPrev = () => {
      persistMeta();
      const wrap = div.querySelector('#jp-prev');
      if (!wrap) return;
      wrap.innerHTML = `<div class="jp-scale-frame">${buildPaperHtml()}</div>`;
      const frame = wrap.querySelector('.jp-scale-frame');
      const paper = frame?.querySelector('.jp-paper');
      if (!frame || !paper) return;
      const applyScale = () => {
        const realW = meta.orient === 'portrait' ? 718 : 1047;
        const availW = Math.max(240, wrap.clientWidth - 20);
        const scale = Math.min(1, availW / realW);
        paper.style.transform = `scale(${scale})`;
        frame.style.width = `${Math.round(realW * scale)}px`;
        frame.style.height = `${Math.round(paper.offsetHeight * scale)}px`;
      };
      requestAnimationFrame(() => {
        applyScale();
        setTimeout(applyScale, 60);
      });
    };
    div.querySelectorAll('#jp-orient-seg button').forEach((b) => {
      b.onclick = () => {
        meta.orient = b.dataset.v;
        div.querySelectorAll('#jp-orient-seg button').forEach((x) => x.classList.toggle('active', x === b));
        refreshPrev();
      };
    });
    div.querySelectorAll('#jp-color-seg button').forEach((b) => {
      b.onclick = () => {
        meta.colorMode = b.dataset.v;
        div.querySelectorAll('#jp-color-seg button').forEach((x) => x.classList.toggle('active', x === b));
        refreshPrev();
      };
    });
    [['#jp-school', 'school'], ['#jp-date', 'cityDate'], ['#jp-teacher', 'teacher'], ['#jp-tnip', 'teacherNip'], ['#jp-princ', 'principal'], ['#jp-pnip', 'principalNip']].forEach(([sel, key]) => {
      div.querySelector(sel).oninput = (e) => { meta[key] = e.target.value; refreshPrev(); };
    });
    [['#jp-chk-kop', 'useKop'], ['#jp-chk-kgt', 'showKgt'], ['#jp-chk-leg', 'showLegend'], ['#jp-chk-sign', 'showSign']].forEach(([sel, key]) => {
      div.querySelector(sel).onchange = (e) => { meta[key] = e.target.checked; refreshPrev(); };
    });
    div.querySelector('#jp-dl-jpg').onclick = downloadJpg;
    div.querySelector('#jp-do-pdf').onclick = printPdf;

    refreshPrev();
    openDialog('Cetak Jadwal (PDF / JPG)', div);
  }

  function draw() {
    const cfg = getJamCfg();
    const activeDays = config.HARI_LIST.filter((d) => d !== 'Sabtu' || cfg.sabtuOn);
    const regTl = computeRegTimeline(cfg);
    const jumInfo = computeJumSlots(cfg);
    const blocks = buildBlocks(activeDays, cfg);
    const totalJp = jadwal.length;
    const kelasOpts = getKelasOptions();
    const mapelOpts = getMapelOptions();

    const startMap = new Map();
    const covered = new Set();
    blocks.forEach((b) => {
      startMap.set(`${b.hari}:${b.startJp}`, b);
      for (let k = 1; k < b.dur; k++) covered.add(`${b.hari}:${b.startJp + k}`);
    });

    const brkRegTxt = cfg.istirahat.length ? cfg.istirahat.map((b) => `${jpName(Number(b.setelah_jam), cfg)} (${b.durasi}m)`).join(', ') : '—';
    const jumPill = cfg.jumatOn
      ? (cfg.jfMode === 'manual'
          ? `<span class="jd-pill jum">Jum: Manual · ${durUnit(getDayMaxJp('Jumat', cfg), cfg)} (${esc(cfg.jfSlots[0]?.start || '')}–${esc(cfg.jfSlots[cfg.jfSlots.length - 1]?.end || '')})</span>`
          : `<span class="jd-pill jum">Jum: ${esc(cfg.jfMulai)} · ${cfg.jfDurasi}m · ${durUnit(cfg.jfJumlah, cfg)}${cfg.jfIstirahat.length ? ` · ☕ ${cfg.jfIstirahat.map((b) => b.setelah_jam).join(',')}` : ''}</span>`)
      : '';

    const praMeta = getPraJpMeta(regTl, jumInfo, activeDays);
    const praGridRow = praMeta.show ? `<tr class="jd-pre-row"><td class="jd-time-cell"><div class="jd-time-jp">Pra-JP</div><div class="jd-time-range">${esc(praMeta.preStart)}–${esc(praMeta.preEnd)}</div></td>${activeDays.map((d) => {
      if (d === 'Jumat' && cfg.jumatOn) {
        const jPre = jumInfo.preItems?.length
          ? jumInfo.preItems.map((pi) => `<span class="jd-jum-pre">${esc(pi.nama)} · ${esc(pi.start)}–${esc(pi.end)}</span>`).join('')
          : '';
        return `<td class="jd-slot is-jum jd-pre-cell">${jPre}</td>`;
      }
      const kPre = renderKgtHtml(kegiatanForPraJp(d, praMeta.firstJpStart), cfg);
      return `<td class="jd-slot jd-pre-cell">${kPre}</td>`;
    }).join('')}</tr>` : '';
    const thead = `<thead><tr><th>${esc(cfg.jpLabel)}</th>${activeDays.map((d) => `<th class="${d === 'Jumat' && cfg.jumatOn ? 'th-jum' : ''}">${DAY_SHORT[d] || d}</th>`).join('')}</tr></thead>`;
    const tbody = praGridRow + regTl.map((row) => {
      if (row.kind === 'pre') return '';
      if (row.kind === 'brk') {
        const hasJum = cfg.jumatOn && activeDays.includes('Jumat');
        return `<tr class="jd-brk-row">
          <td colspan="${hasJum ? activeDays.length : activeDays.length + 1}">☕ ${esc(row.label)} · ${row.start}–${row.end} (${row.durasi}m)</td>
          ${hasJum ? `<td class="jd-jum-off">—</td>` : ''}
        </tr>`;
      }
      const cells = activeDays.map((d) => {
        const isJum = d === 'Jumat' && cfg.jumatOn;
        const maxJp = getDayMaxJp(d, cfg);
        if (row.jp > maxJp) return `<td class="jd-slot is-off"></td>`;
        const key = `${d}:${row.jp}`;
        if (covered.has(key)) return '';

        const jumSlot = isJum ? jumInfo.map.get(row.jp) : null;
        const jumBrk = isJum ? jumInfo.breaksAfter.get(row.jp) : null;
        const slotStart = jumSlot ? jumSlot.start : row.start;
        const slotEnd = jumSlot ? jumSlot.end : row.end;
        const kgtList = kegiatanForSlot(d, row.jp, slotStart, slotEnd);
        const kgtHtml = renderKgtHtml(kgtList, cfg);
        const b = startMap.get(key);
        if (b) {
          const span = Math.min(b.dur, maxJp - b.startJp + 1);
          const hStyle = span > 1 ? `style="height:${span * 54 + (span - 1)}px"` : '';
          const jumEnd = isJum ? jumInfo.map.get(row.jp + span - 1) : null;
          const spanEnd = jumEnd ? jumEnd.end : (regTl.find((t) => t.kind === 'jp' && t.jp === row.jp + span - 1)?.end || slotEnd);
          const seenKgt = new Set();
          const spanKgt = [];
          for (let offset = 0; offset < span; offset++) {
            const subJp = row.jp + offset;
            const subSlot = isJum ? jumInfo.map.get(subJp) : regTl.find((t) => t.kind === 'jp' && t.jp === subJp);
            kegiatanForSlot(d, subJp, subSlot?.start || slotStart, subSlot?.end || spanEnd).forEach((k) => {
              if (!seenKgt.has(k.id)) { seenKgt.add(k.id); spanKgt.push(k); }
            });
          }
          const spanKgtHtml = renderKgtHtml(spanKgt, cfg);
          const metaTxt = isJum && jumSlot ? `${jumSlot.start}–${(jumEnd || jumSlot).end}` : durUnit(b.dur, cfg);
          const bKey = `${b.hari}:${b.startJp}`;
          return `<td class="jd-slot ${isJum ? 'is-jum' : ''}" rowspan="${span}" data-hari="${d}" data-jp="${row.jp}" ${hStyle}>
            ${spanKgtHtml}
            <div class="jd-placed" style="${classStyle(b.kelas)}" draggable="true" data-bkey="${esc(bKey)}">
              <div class="jd-placed-top">
                <span class="jd-placed-kelas">${esc(b.kelas)}</span>
                <button type="button" class="jd-placed-del" data-del-bkey="${esc(bKey)}" title="Hapus">✕</button>
              </div>
              <div class="jd-placed-mapel">${esc(b.mapel)}</div>
              <div class="jd-placed-meta">${esc(metaTxt)}</div>
            </div>
          </td>`;
        }
        const jumPreHtml = '';
        return `<td class="jd-slot ${isJum ? 'is-jum' : ''}" data-hari="${d}" data-jp="${row.jp}">
          ${jumPreHtml}
          ${jumSlot ? `<span class="jd-jum-time">${jumSlot.start}–${jumSlot.end}</span>` : ''}
          ${jumSlot?.label ? `<span class="jd-jum-lbl">${esc(jumSlot.label)}</span>` : ''}
          ${kgtHtml}
          ${jumBrk ? `<span class="jd-jum-brk">☕ ${esc(jumBrk.nama)} ${jumBrk.start}–${jumBrk.end}</span>` : ''}
        </td>`;
      }).join('');
      return `<tr><td class="jd-time-cell"><div class="jd-time-jp">${esc(jpName(row.jp, cfg))}</div><div class="jd-time-range">${row.start}–${row.end}</div></td>${cells}</tr>`;
    }).join('');

    container.innerHTML = `
      <div class="card jd-jam-bar">
        <div class="jd-pills">
          <span class="jd-pill">⏰ ${cfg.regMode === 'manual' ? `Manual · ${durUnit(cfg.jumlah, cfg)} (${esc(cfg.regSlots[0]?.start || '')}–${esc(cfg.regSlots[cfg.regSlots.length - 1]?.end || '')})` : `${esc(cfg.mulai)} · ${cfg.durasi}m · ${durUnit(cfg.jumlah, cfg)}`}</span>
          <span class="jd-pill">☕ ${esc(brkRegTxt)}</span>
          ${jumPill}
        </div>
        <div class="tp-row-flex">
          <span class="jd-pill">${durUnit(totalJp, cfg)}</span>
          <button type="button" class="btn btn-sm btn-secondary" id="jd-open-kgt">📌 Kegiatan</button>
          <button type="button" class="btn btn-sm btn-secondary" id="jd-open-jam">⚙ Atur Jam</button>
        </div>
      </div>

      <div class="card" style="padding:0.7rem 0.8rem">
        <div class="tp-row-flex tp-between">
          <div class="tp-row-flex">
            <div class="tp-seg" id="jd-dur-seg">
              ${[1, 2, 3].map((n) => `<button type="button" class="${blockDur === n ? 'active' : ''}" data-dur="${n}">${durUnit(n, cfg)}</button>`).join('')}
            </div>
            <select id="jd-mapel" style="width:auto;margin:0;padding:0.32rem 0.6rem;font-size:0.78rem">
              ${mapelOpts.map((m) => `<option value="${esc(m)}" ${activeMapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="tp-row-flex">
            <button type="button" class="btn btn-sm btn-secondary" id="jd-copy-day">Salin</button>
            <button type="button" class="btn btn-sm btn-secondary" id="jd-ics">ICS</button>
            <button type="button" class="btn btn-sm btn-accent" id="jd-print-btn">Cetak</button>
          </div>
        </div>
        <div class="jd-palette">
          ${kelasOpts.map((k) => {
            const jpSum = jadwal.filter((j) => j.kelas === k).length;
            const sel = selectedChip && selectedChip.kelas === k ? 'selected' : '';
            return `<div class="jd-chip ${sel}" style="${classStyle(k)}" draggable="true" data-chip-k="${esc(k)}">
              <span>${esc(k)}</span>
              <span class="jd-chip-jp">${durUnit(jpSum, cfg)}</span>
            </div>`;
          }).join('')}
        </div>
      </div>

      <div class="card" style="padding:0.5rem">
        <div class="table-wrap" style="border:1px solid var(--border);border-radius:12px">
          <table class="jd-grid">${thead}<tbody>${tbody}</tbody></table>
        </div>
      </div>
    `;

    // Bind top actions
    container.querySelector('#jd-open-kgt').onclick = () => openKegiatanDialog(null);
    container.querySelector('#jd-open-jam').onclick = openJamDialog;
    container.querySelector('#jd-copy-day').onclick = openCopyDayDialog;
    container.querySelector('#jd-ics').onclick = exportICS;
    container.querySelector('#jd-print-btn').onclick = openPrintDialog;
    container.querySelector('#jd-mapel').onchange = (e) => { activeMapel = e.target.value; };
    container.querySelectorAll('#jd-dur-seg [data-dur]').forEach((b) => {
      b.onclick = () => {
        blockDur = Number(b.dataset.dur);
        if (selectedChip) selectedChip.dur = blockDur;
        draw();
      };
    });

    // Bind palette chips
    container.querySelectorAll('[data-chip-k]').forEach((el) => {
      const k = el.dataset.chipK;
      el.onclick = () => {
        if (selectedChip && selectedChip.kelas === k) selectedChip = null;
        else selectedChip = { kelas: k, mapel: activeMapel, dur: blockDur };
        draw();
      };
      el.addEventListener('dragstart', () => {
        dragPayload = { type: 'new', kelas: k, mapel: activeMapel, dur: blockDur };
        selectedChip = null;
      });
      el.addEventListener('dragend', () => { dragPayload = null; clearHl(); });
    });

    const clearHl = () => container.querySelectorAll('.jd-slot.drop-ok, .jd-slot.drop-bad').forEach((x) => x.classList.remove('drop-ok', 'drop-bad'));
    const hlSpan = (hari, startJp, dur, ok) => {
      clearHl();
      const cls = ok ? 'drop-ok' : 'drop-bad';
      for (let jp = startJp; jp < startJp + dur; jp++) {
        container.querySelector(`.jd-slot[data-hari="${hari}"][data-jp="${jp}"]`)?.classList.add(cls);
      }
    };

    // Bind grid cells
    container.querySelectorAll('.jd-slot:not(.is-off)').forEach((cell) => {
      const hari = cell.dataset.hari;
      const jp = Number(cell.dataset.jp);
      cell.addEventListener('dragover', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        hlSpan(hari, jp, dragPayload.dur, canPlace(hari, jp, dragPayload.dur, cfg, dragPayload.block || null));
      });
      cell.addEventListener('drop', (e) => {
        if (!dragPayload) return;
        e.preventDefault();
        clearHl();
        const pl = dragPayload;
        dragPayload = null;
        placeBlock(hari, jp, pl, cfg);
      });
      cell.addEventListener('click', (e) => {
        if (e.target.closest('.jd-placed') || e.target.closest('.jd-kgt-block') || !selectedChip) return;
        placeBlock(hari, jp, { type: 'new', kelas: selectedChip.kelas, mapel: activeMapel, dur: blockDur }, cfg);
      });
    });

    // Bind kegiatan kustom blocks
    container.querySelectorAll('[data-kgt-id]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = kegiatan.find((x) => String(x.id) === el.dataset.kgtId);
        if (found) openKegiatanDetail(found, cfg);
      });
    });

    // Bind placed blocks
    container.querySelectorAll('.jd-placed').forEach((el) => {
      const b = startMap.get(el.dataset.bkey);
      if (!b) return;
      el.addEventListener('dragstart', (e) => {
        e.stopPropagation();
        dragPayload = { type: 'move', block: b, kelas: b.kelas, mapel: b.mapel, ruang: b.ruang, dur: b.dur };
      });
      el.addEventListener('dragend', () => { dragPayload = null; clearHl(); });
      el.addEventListener('click', (e) => {
        if (e.target.closest('.jd-placed-del')) return;
        openBlockDetail(b, cfg);
      });
    });
    container.querySelectorAll('[data-del-bkey]').forEach((btn) => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const b = startMap.get(btn.dataset.delBkey);
        if (!b) return;
        if (!await confirmDialog('Hapus Balok Jadwal?', `${b.kelas} (${b.hari}, ${durUnit(b.dur, cfg)}) akan dihapus.`)) return;
        try {
          await deleteBlockSlots(b);
          toast('Slot dihapus', 'ok');
          draw();
        } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
      };
    });
  }

  draw();
}
