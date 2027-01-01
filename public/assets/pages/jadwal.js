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

  let jadwal = await api.listJadwal().catch(() => []);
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
    return {
      jpLabel: String(p.jp_label || 'JP').trim() || 'JP',
      jpStart: Number(p.jp_start) === 0 ? 0 : 1,
      mulai: String(p.jam_mulai || '07:00').slice(0, 5),
      durasi: Math.max(20, Number(p.durasi_jam) || 40),
      jumlah: Math.max(4, Math.min(12, Number(p.jumlah_jam) || 8)),
      istirahat: Array.isArray(brkReg) ? brkReg : [],
      jumatOn: jumActive && Boolean(jumOv.durasi_jam || jumOv.jumlah_jam || jumOv.jam_mulai || Array.isArray(jumOv.istirahat)),
      jfMulai: String(jumOv.jam_mulai || p.jam_mulai || '07:00').slice(0, 5),
      jfDurasi: Math.max(20, Number(jumOv.durasi_jam) || 35),
      jfJumlah: Math.max(3, Math.min(10, Number(jumOv.jumlah_jam) || 6)),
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
    if (hari === 'Jumat' && cfg.jumatOn) return cfg.jfJumlah;
    return cfg.jumlah;
  }

  function computeRegTimeline(cfg) {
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

  function computeJumSlots(cfg) {
    const map = new Map();
    const breaksAfter = new Map();
    const start = cfg.jumatOn ? cfg.jfMulai : cfg.mulai;
    const dur = cfg.jumatOn ? cfg.jfDurasi : cfg.durasi;
    const count = cfg.jumatOn ? cfg.jfJumlah : cfg.jumlah;
    const brks = cfg.jumatOn ? cfg.jfIstirahat : cfg.istirahat;

    let t = toMin(start);
    for (let jp = 1; jp <= count; jp++) {
      map.set(jp, { start: fmtMin(t), end: fmtMin(t + dur) });
      t += dur;
      const brk = brks.find((b) => Number(b.setelah_jam) === jp);
      if (brk && jp < count) {
        breaksAfter.set(jp, { nama: brk.nama || 'Istirahat', durasi: Number(brk.durasi) || 15, start: fmtMin(t), end: fmtMin(t + (Number(brk.durasi) || 15)) });
        t += Number(brk.durasi) || 15;
      }
    }
    return { map, breaksAfter };
  }

  function classStyle(kelas) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const opts = getKelasOptions();
    const idx = Math.max(0, opts.indexOf(kelas));
    const c = (isDark ? DARK_PAL : LIGHT_PAL)[idx % LIGHT_PAL.length];
    return `--c-bg:${c.bg};--c-bd:${c.bd};--c-fg:${c.fg}`;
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

      <div id="jd-panel-jum" style="border-top:1px solid var(--border);padding-top:0.65rem" hidden>
        <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;font-size:0.78rem;margin-bottom:0.55rem">
          <input type="checkbox" id="jd-jum-on" ${cfg.jumatOn ? 'checked' : ''} style="margin:0" />
          Aktifkan jam khusus Jumat
        </label>
        <div id="jd-jum-wrap" style="opacity:${cfg.jumatOn ? '1' : '0.45'}">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.45rem;margin-bottom:0.65rem">
            <div><label>Mulai</label><input type="time" id="jd-jf-mulai" value="${esc(cfg.jfMulai)}" style="margin-bottom:0" /></div>
            <div><label>Durasi (m)</label><input type="number" id="jd-jf-durasi" min="20" max="60" value="${cfg.jfDurasi}" style="margin-bottom:0" /></div>
            <div><label>Jumlah</label><input type="number" id="jd-jf-jumlah" min="3" max="10" value="${cfg.jfJumlah}" style="margin-bottom:0" /></div>
          </div>
          <div class="tp-row-flex tp-between" style="margin-bottom:0.35rem">
            <strong style="font-size:0.76rem">Istirahat Jumat</strong>
            <button type="button" class="btn btn-sm btn-secondary" id="jd-add-brk-jum">+ Tambah</button>
          </div>
          <div class="jd-brk-hd"><span>Setelah</span><span>Menit</span><span>Nama</span><span></span></div>
          <div id="jd-brk-jum"></div>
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

    drawBrks('#jd-brk-reg', draftReg);
    drawBrks('#jd-brk-jum', draftJum);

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
      const jumOn = div.querySelector('#jd-jum-on').checked;
      nextOv.Jumat = jumOn ? {
        aktif: true,
        jam_mulai: div.querySelector('#jd-jf-mulai').value || '07:00',
        durasi_jam: Math.max(20, Number(div.querySelector('#jd-jf-durasi').value) || 35),
        jumlah_jam: Math.max(3, Math.min(10, Number(div.querySelector('#jd-jf-jumlah').value) || 6)),
        istirahat: draftJum.filter((b) => b.setelah_jam > 0 && b.durasi > 0).sort((a, b) => a.setelah_jam - b.setelah_jam),
      } : { aktif: true };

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
      ? `<span class="jd-pill jum">Jum: ${esc(cfg.jfMulai)} · ${cfg.jfDurasi}m · ${durUnit(cfg.jfJumlah, cfg)}${cfg.jfIstirahat.length ? ` · ☕ ${cfg.jfIstirahat.map((b) => b.setelah_jam).join(',')}` : ''}</span>`
      : '';

    const thead = `<thead><tr><th>${esc(cfg.jpLabel)}</th>${activeDays.map((d) => `<th class="${d === 'Jumat' && cfg.jumatOn ? 'th-jum' : ''}">${DAY_SHORT[d] || d}</th>`).join('')}</tr></thead>`;
    const tbody = regTl.map((row) => {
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
        const b = startMap.get(key);
        if (b) {
          const span = Math.min(b.dur, maxJp - b.startJp + 1);
          const hStyle = span > 1 ? `style="height:${span * 54 + (span - 1)}px"` : '';
          const jumEnd = isJum ? jumInfo.map.get(row.jp + span - 1) : null;
          const metaTxt = isJum && jumSlot ? `${jumSlot.start}–${(jumEnd || jumSlot).end}` : durUnit(b.dur, cfg);
          const bKey = `${b.hari}:${b.startJp}`;
          return `<td class="jd-slot ${isJum ? 'is-jum' : ''}" rowspan="${span}" data-hari="${d}" data-jp="${row.jp}" ${hStyle}>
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
        return `<td class="jd-slot ${isJum ? 'is-jum' : ''}" data-hari="${d}" data-jp="${row.jp}">
          ${jumSlot ? `<span class="jd-jum-time">${jumSlot.start}–${jumSlot.end}</span>` : ''}
          ${jumBrk ? `<span class="jd-jum-brk">☕ ${jumBrk.start} (${jumBrk.durasi}m)</span>` : ''}
        </td>`;
      }).join('');
      return `<tr><td class="jd-time-cell"><div class="jd-time-jp">${esc(jpName(row.jp, cfg))}</div><div class="jd-time-range">${row.start}–${row.end}</div></td>${cells}</tr>`;
    }).join('');

    container.innerHTML = `
      <div class="card jd-jam-bar">
        <div class="jd-pills">
          <span class="jd-pill">⏰ ${esc(cfg.mulai)} · ${cfg.durasi}m · ${durUnit(cfg.jumlah, cfg)}</span>
          <span class="jd-pill">☕ ${esc(brkRegTxt)}</span>
          ${jumPill}
        </div>
        <div class="tp-row-flex">
          <span class="jd-pill">${durUnit(totalJp, cfg)}</span>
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
    container.querySelector('#jd-open-jam').onclick = openJamDialog;
    container.querySelector('#jd-copy-day').onclick = openCopyDayDialog;
    container.querySelector('#jd-ics').onclick = exportICS;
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
        if (e.target.closest('.jd-placed') || !selectedChip) return;
        placeBlock(hari, jp, { type: 'new', kelas: selectedChip.kelas, mapel: activeMapel, dur: blockDur }, cfg);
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
