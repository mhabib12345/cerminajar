export async function render(container, ctx) {
  const { api, state, config, esc, toast, confirmDialog, saveLocalPengaturan, isPengaturanDirty, normalizeTime } = ctx;
  let [remotePeng, kegiatan, siswa] = await Promise.all([
    api.getPengaturan().catch(() => null),
    api.listKegiatanKustom().catch(() => []),
    api.listSiswa().catch(() => []),
  ]);
  let peng = { ...state.pengaturan };
  if (remotePeng && typeof remotePeng === 'object' && !isPengaturanDirty()) {
    Object.entries(remotePeng).forEach(([k, v]) => {
      if (v !== undefined && v !== null) peng[k] = k === 'jam_mulai' ? normalizeTime(v, '07:00') : String(v);
    });
    state.pengaturan = saveLocalPengaturan(peng, { dirty: false });
    if (state.pengaturan.semester_aktif) state.semester = state.pengaturan.semester_aktif;
    peng = { ...state.pengaturan };
  }

  let tab = 'jam';
  let previewDay = 'Senin';

  function parseJsonSafe(raw, fallback) {
    try {
      const v = JSON.parse(raw || '');
      return v && typeof v === 'object' ? v : fallback;
    } catch {
      return fallback;
    }
  }

  function draw() {
    container.innerHTML = `
      <div class="chip-row">
        <button type="button" class="chip ${tab === 'jam' ? 'active' : ''}" data-tab="jam">Pengaturan Jam</button>
        <button type="button" class="chip ${tab === 'kegiatan' ? 'active' : ''}" data-tab="kegiatan">Kegiatan Kustom</button>
        <button type="button" class="chip ${tab === 'siswa' ? 'active' : ''}" data-tab="siswa">Data Siswa (${siswa.length})</button>
        <button type="button" class="chip ${tab === 'tampilan' ? 'active' : ''}" data-tab="tampilan">Profil, Tampilan &amp; PIN</button>
      </div>
      ${isPengaturanDirty() ? `<div class="card" style="border-left:4px solid var(--accent);padding:0.75rem 0.9rem;display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap"><span style="font-size:0.85rem">Perubahan tersimpan di perangkat ini, tapi belum tersinkron ke Google Sheets.</span><button type="button" class="btn btn-sm btn-primary" id="btn-sync-peng">Sinkronkan Sekarang</button></div>` : ''}
      <div id="peng-body"></div>
    `;
    container.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    const syncBtn = container.querySelector('#btn-sync-peng');
    if (syncBtn) {
      syncBtn.onclick = async () => {
        syncBtn.disabled = true;
        try {
          const saved = await api.savePengaturan(state.pengaturan);
          peng = { ...state.pengaturan, ...saved };
          state.pengaturan = saveLocalPengaturan(peng, { dirty: false });
          toast('Semua pengaturan berhasil disinkronkan ke Google Sheets!', 'ok');
          draw();
        } catch (err) {
          toast('Gagal sinkron ke GAS: ' + err.message, 'err');
          syncBtn.disabled = false;
        }
      };
    }

    const body = container.querySelector('#peng-body');

    if (tab === 'jam') {
      let istirahatList = parseJsonSafe(peng.istirahat, []);
      if (!Array.isArray(istirahatList)) istirahatList = [];
      const ovObj = parseJsonSafe(peng.override_hari, {});

      body.innerHTML = `
        <form id="jam-form" class="card">
          <h3>Pengaturan Jam Pelajaran (Default)</h3>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.5rem">
            <div><label>Jam Mulai</label><input type="time" name="jam_mulai" value="${esc(normalizeTime(peng.jam_mulai, '07:00'))}" /></div>
            <div><label>Durasi 1 JP (mnt)</label><input type="number" name="durasi_jam" value="${esc(peng.durasi_jam || 40)}" min="20" max="90" /></div>
            <div><label>Jumlah JP / Hari</label><input type="number" name="jumlah_jam" value="${esc(peng.jumlah_jam || 8)}" min="1" max="14" /></div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;margin:0.85rem 0 0.4rem">
            <h3 style="margin:0;font-size:0.98rem">Daftar Istirahat</h3>
            <button type="button" class="btn btn-sm btn-secondary" id="btn-add-ist">+ Tambah Istirahat</button>
          </div>
          <div id="ist-rows">
            ${istirahatList.length ? istirahatList.map((it, i) => `
              <div class="ist-row" style="display:grid;grid-template-columns:1fr 1fr 1.6fr auto;gap:0.4rem;align-items:end;margin-bottom:0.45rem">
                <div><label style="font-size:0.75rem">Stlh Jam ke-</label><input type="number" class="ist-after" min="1" max="14" value="${esc(it.setelah_jam ?? 3)}" style="margin:0" /></div>
                <div><label style="font-size:0.75rem">Durasi (mnt)</label><input type="number" class="ist-dur" min="5" max="120" value="${esc(it.durasi ?? 15)}" style="margin:0" /></div>
                <div><label style="font-size:0.75rem">Nama</label><input type="text" class="ist-nama" value="${esc(it.nama || 'Istirahat')}" style="margin:0" /></div>
                <button type="button" class="btn btn-sm btn-danger" data-del-ist="${i}" style="margin:0">✕</button>
              </div>
            `).join('') : '<p class="muted" style="font-size:0.82rem;margin:0 0 0.5rem">Belum ada istirahat. Klik <strong>+ Tambah Istirahat</strong> bila perlu.</p>'}
          </div>

          <h3 style="margin:0.95rem 0 0.35rem;font-size:0.98rem">Aturan Khusus per Hari (mis. Jumat / Sabtu)</h3>
          <p class="muted" style="margin:0 0 0.5rem;font-size:0.78rem">Kosongkan kolom jika ingin memakai pengaturan default di atas.</p>
          <div style="display:grid;gap:0.4rem;margin-bottom:0.85rem">
            ${config.HARI_LIST.map((h) => {
              const d = ovObj[h] || {};
              const aktif = d.aktif !== false;
              return `
                <div class="ov-row" data-hari="${h}" style="display:grid;grid-template-columns:96px 1fr 1fr 1fr;gap:0.4rem;align-items:center;padding:0.45rem 0.55rem;border:1px solid var(--border);border-radius:8px;background:var(--surface-alt)">
                  <label style="display:flex;align-items:center;gap:0.35rem;margin:0;font-weight:600;font-size:0.85rem">
                    <input type="checkbox" class="ov-aktif" ${aktif ? 'checked' : ''} style="width:auto;margin:0" />${h}
                  </label>
                  <input type="time" class="ov-mulai" value="${esc(d.jam_mulai ? normalizeTime(d.jam_mulai, '') : '')}" placeholder="Mulai" style="margin:0" ${aktif ? '' : 'disabled'} />
                  <input type="number" class="ov-dur" value="${esc(d.durasi_jam || '')}" placeholder="Mnt/JP" min="20" max="90" style="margin:0" ${aktif ? '' : 'disabled'} />
                  <input type="number" class="ov-jml" value="${esc(d.jumlah_jam || '')}" placeholder="Jml JP" min="1" max="14" style="margin:0" ${aktif ? '' : 'disabled'} />
                </div>
              `;
            }).join('')}
          </div>

          <button type="submit" class="btn btn-primary" id="btn-save-jam">Simpan Pengaturan Jam</button>
        </form>

        <div class="card">
          <div class="card-header" style="flex-wrap:wrap;gap:0.4rem">
            <h3 style="margin:0">Preview Timeline (${esc(previewDay)})</h3>
            <div class="chip-row" style="margin:0">
              ${config.HARI_LIST.map((h) => `<button type="button" class="chip ${previewDay === h ? 'active' : ''}" data-prev-day="${h}" style="padding:0.25rem 0.55rem;font-size:0.75rem">${h.slice(0, 3)}</button>`).join('')}
            </div>
          </div>
          ${(() => {
            const tl = ctx.buildDayTimeline(previewDay, peng, kegiatan);
            if (!tl.length) return `<p class="muted">Hari ${esc(previewDay)} libur / tidak aktif.</p>`;
            return tl.map((t) => `<div class="list-item"><strong>${t.type === 'pelajaran' ? 'Jam ' + t.jam_ke : esc(t.label)}</strong><span class="badge">${t.mulai}–${t.selesai}</span></div>`).join('');
          })()}
        </div>
      `;

      body.querySelectorAll('[data-prev-day]').forEach((b) => {
        b.onclick = () => { previewDay = b.dataset.prevDay; draw(); };
      });
      body.querySelector('#btn-add-ist').onclick = () => {
        const nextList = collectIstirahat();
        const lastAfter = nextList.length ? Number(nextList[nextList.length - 1].setelah_jam || 0) : 0;
        nextList.push({ setelah_jam: Math.min(12, lastAfter + 3), durasi: 15, nama: `Istirahat ${nextList.length + 1}` });
        peng = { ...peng, istirahat: JSON.stringify(nextList) };
        draw();
      };
      body.querySelectorAll('[data-del-ist]').forEach((b) => {
        b.onclick = () => {
          const idx = Number(b.dataset.delIst);
          const nextList = collectIstirahat().filter((_, i) => i !== idx);
          peng = { ...peng, istirahat: JSON.stringify(nextList) };
          draw();
        };
      });
      body.querySelectorAll('.ov-aktif').forEach((chk) => {
        chk.onchange = () => {
          const row = chk.closest('.ov-row');
          row.querySelectorAll('input:not(.ov-aktif)').forEach((el) => { el.disabled = !chk.checked; });
        };
      });

      function collectIstirahat() {
        return Array.from(body.querySelectorAll('.ist-row')).map((row) => ({
          setelah_jam: Math.max(1, Number(row.querySelector('.ist-after').value || 1)),
          durasi: Math.max(5, Number(row.querySelector('.ist-dur').value || 15)),
          nama: String(row.querySelector('.ist-nama').value || 'Istirahat').trim(),
        }));
      }

      body.querySelector('#jam-form').onsubmit = async (e) => {
        e.preventDefault();
        const btn = body.querySelector('#btn-save-jam');
        btn.disabled = true;
        btn.textContent = 'Menyimpan...';

        const override = {};
        body.querySelectorAll('.ov-row').forEach((row) => {
          const h = row.dataset.hari;
          const aktif = row.querySelector('.ov-aktif').checked;
          if (!aktif) {
            override[h] = { aktif: false };
            return;
          }
          const jm = row.querySelector('.ov-mulai').value;
          const dur = row.querySelector('.ov-dur').value;
          const jml = row.querySelector('.ov-jml').value;
          if (jm || dur || jml) {
            override[h] = {};
            if (jm) override[h].jam_mulai = normalizeTime(jm, '07:00');
            if (dur) override[h].durasi_jam = Number(dur);
            if (jml) override[h].jumlah_jam = Number(jml);
          }
        });

        const data = {
          jam_mulai: normalizeTime(e.target.jam_mulai.value, '07:00'),
          durasi_jam: String(e.target.durasi_jam.value || 40),
          jumlah_jam: String(e.target.jumlah_jam.value || 8),
          istirahat: JSON.stringify(collectIstirahat()),
          override_hari: JSON.stringify(override),
        };
        state.pengaturan = saveLocalPengaturan(data, { dirty: true });
        peng = { ...state.pengaturan };
        try {
          const saved = await api.savePengaturan(data);
          peng = { ...state.pengaturan, ...saved };
          state.pengaturan = saveLocalPengaturan(peng, { dirty: false });
          toast('Pengaturan jam disimpan ke Google Sheets!', 'ok');
        } catch (err) {
          toast('Tersimpan lokal, tapi gagal ke GAS: ' + err.message, 'err');
        }
        draw();
      };
    } else if (tab === 'kegiatan') {
      body.innerHTML = `
        <div class="card">
          <h3>Preset Kegiatan Sekolah</h3>
          <div class="chip-row">
            <button type="button" class="chip" data-preset="upacara">+ Upacara Senin</button>
            <button type="button" class="chip" data-preset="literasi">+ Literasi Pagi</button>
            <button type="button" class="chip" data-preset="jumat_pagi">+ Jumat Pagi</button>
            <button type="button" class="chip" data-preset="mbg">+ MBG</button>
            <button type="button" class="chip" data-preset="ishoma">+ Ishoma</button>
          </div>
        </div>
        <form id="kgt-form" class="card">
          <h3>Tambah Kegiatan Kustom</h3>
          <div class="grid-2">
            <div><label>Nama</label><input name="nama" required placeholder="Mis. Senam Pagi / P5" /></div>
            <div><label>Jenis</label><select name="jenis"><option value="blokir">Blokir (ganti jam)</option><option value="sisipan">Sisipan (baris baru)</option></select></div>
          </div>
          <div class="grid-2">
            <div><label>Hari (pisahkan koma)</label><input name="hari" value="Senin" /></div>
            <div><label>Mode Waktu</label><select name="waktu_mode" id="kgt-mode"><option value="before_jam">Sebelum jam ke-</option><option value="after_jam">Setelah jam ke-</option><option value="range">Rentang waktu</option></select></div>
          </div>
          <div id="kgt-jam-wrap" class="grid-2">
            <div><label>Jam ke-</label><input type="number" name="jam_ke" value="1" min="1" /></div>
            <div><label>Durasi (menit)</label><input type="number" name="durasi_menit" value="20" min="5" /></div>
          </div>
          <div id="kgt-range-wrap" class="grid-2" hidden>
            <div><label>Jam Mulai</label><input type="time" name="waktu_mulai" value="07:00" /></div>
            <div><label>Jam Selesai</label><input type="time" name="waktu_selesai" value="07:45" /></div>
          </div>
          <div class="grid-2">
            <div><label>Warna</label><input type="color" name="warna" value="#e5a93c" /></div>
            <div><label>Catatan</label><input name="catatan" placeholder="Opsional" /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Simpan Kegiatan</button>
        </form>
        <div class="card">
          <h3>Daftar Kegiatan Kustom</h3>
          ${kegiatan.map((k) => `<div class="list-item"><div style="border-left:4px solid ${esc(k.warna)};padding-left:0.55rem"><strong>${esc(k.nama)}</strong><div class="muted">${esc(k.hari)} • ${esc(k.jenis)} • ${esc(k.waktu_mode === 'range' ? `${k.waktu_mulai}–${k.waktu_selesai}` : `${k.waktu_mode} Jam ${k.jam_ke} (${k.durasi_menit} mnt)`)}</div></div><button type="button" class="btn btn-sm btn-danger" data-del-kgt="${esc(k.id)}">Hapus</button></div>`).join('') || '<p class="muted">Belum ada kegiatan kustom.</p>'}
        </div>
      `;
      const modeSel = body.querySelector('#kgt-mode');
      const jamWrap = body.querySelector('#kgt-jam-wrap');
      const rangeWrap = body.querySelector('#kgt-range-wrap');
      modeSel.onchange = () => {
        const isRange = modeSel.value === 'range';
        jamWrap.hidden = isRange;
        rangeWrap.hidden = !isRange;
      };

      body.querySelectorAll('[data-preset]').forEach((b) => {
        b.onclick = async () => {
          try {
            await api.applyPresetKegiatan(b.dataset.preset);
            kegiatan = await api.listKegiatanKustom();
            toast('Preset ditambahkan', 'ok');
            draw();
          } catch (err) { toast('Gagal menambah preset: ' + err.message, 'err'); }
        };
      });
      body.querySelector('#kgt-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api.saveKegiatanKustom(Object.fromEntries(new FormData(e.target)));
          kegiatan = await api.listKegiatanKustom();
          toast('Kegiatan disimpan', 'ok');
          draw();
        } catch (err) { toast('Gagal menyimpan kegiatan: ' + err.message, 'err'); }
      };
      body.querySelectorAll('[data-del-kgt]').forEach((b) => {
        b.onclick = async () => {
          if (!await confirmDialog('Hapus Kegiatan', 'Hapus kegiatan kustom ini?')) return;
          try {
            await api.deleteKegiatanKustom(b.dataset.delKgt);
            kegiatan = await api.listKegiatanKustom();
            toast('Kegiatan dihapus', 'ok');
            draw();
          } catch (err) { toast('Gagal menghapus kegiatan: ' + err.message, 'err'); }
        };
      });
    } else if (tab === 'siswa') {
      body.innerHTML = `
        <div class="card">
          <h3>Import Data Siswa (CSV)</h3>
          <p class="muted">Header wajib: <code>NIS;Nama;Kelas</code> (mendukung delimiter <code>;</code> atau <code>,</code>).</p>
          <textarea id="csv-siswa" rows="5" placeholder="001;Adit Pratama;VII-A"></textarea>
          <button type="button" class="btn btn-primary btn-sm" id="btn-imp-siswa">Import Siswa</button>
        </div>
        <div class="card">
          <h3>Daftar Siswa (${siswa.length})</h3>
          <div class="table-wrap"><table><thead><tr><th>NIS</th><th>Nama</th><th>Kelas</th></tr></thead><tbody>${siswa.slice(0, 100).map((s) => `<tr><td>${esc(s.NIS)}</td><td>${esc(s.Nama)}</td><td>${esc(s.Kelas)}</td></tr>`).join('') || '<tr><td colspan="3">Belum ada data siswa.</td></tr>'}</tbody></table></div>
        </div>
      `;
      body.querySelector('#btn-imp-siswa').onclick = async () => {
        try {
          const res = await api.importSiswa(body.querySelector('#csv-siswa').value);
          siswa = await api.listSiswa();
          toast(`Berhasil: +${res.added} baru, ${res.updated} diperbarui`, 'ok');
          draw();
        } catch (err) { toast(err.message, 'err'); }
      };
    } else {
      body.innerHTML = `
        <form id="theme-form" class="card">
          <h3>Tahun Ajaran &amp; Semester Aktif</h3>
          <div class="grid-2">
            <div>
              <label>Tahun Ajaran</label>
              <input type="text" name="tahun_ajaran" value="${esc(peng.tahun_ajaran || String(state.semester).split(' ').slice(1).join(' ') || '2026/2027')}" placeholder="Contoh: 2026/2027" required />
            </div>
            <div>
              <label>Semester</label>
              <select name="semester_jenis">
                <option value="Ganjil" ${(peng.semester_jenis || (String(state.semester).startsWith('Genap') ? 'Genap' : 'Ganjil')) === 'Ganjil' ? 'selected' : ''}>Ganjil</option>
                <option value="Genap" ${(peng.semester_jenis || (String(state.semester).startsWith('Genap') ? 'Genap' : 'Ganjil')) === 'Genap' ? 'selected' : ''}>Genap</option>
              </select>
            </div>
          </div>
          <h3>Profil Mengajar (Default Otomatis)</h3>
          <label>Mapel Default (otomatis terpilih di Jurnal, Jadwal &amp; Rencana)</label>
          <select name="mapel_default">${config.MAPEL_LIST.map((m) => `<option ${(peng.mapel_default || 'Matematika') === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
          <label>Mapel yang Diampu (kosongkan = tampilkan semua mapel)</label>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.35rem;margin-bottom:0.85rem;font-size:0.82rem">
            ${config.MAPEL_LIST.map((m) => {
              const selList = String(peng.mapel_ampu ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
              const sel = selList.includes(String(m).trim().toLowerCase());
              return `<label style="display:flex;align-items:center;font-weight:500;margin:0"><input type="checkbox" name="mapel_ampu_item" value="${esc(m)}" ${sel ? 'checked' : ''} />${esc(m)}</label>`;
            }).join('')}
          </div>
          ${(() => {
            const kelasDariSiswa = [...new Set(siswa.map((s) => String(s.Kelas || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
            const daftarKelas = kelasDariSiswa.length ? kelasDariSiswa : config.KELAS_LIST;
            const srcNote = kelasDariSiswa.length
              ? `Diambil otomatis dari ${kelasDariSiswa.length} kelas di tab <strong>Siswa</strong>.`
              : `Tab <strong>Siswa</strong> masih kosong — menampilkan daftar kelas default sementara.`;
            return `
              <label>Kelas yang Diampu (kosongkan = tampilkan semua kelas)</label>
              <p class="muted" style="margin:-0.15rem 0 0.45rem;font-size:0.78rem">${srcNote}</p>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.35rem;margin-bottom:0.85rem;font-size:0.82rem">
                ${daftarKelas.map((k) => {
                  const selList = String(peng.kelas_ampu ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
                  const sel = selList.includes(String(k).trim().toLowerCase());
                  return `<label style="display:flex;align-items:center;font-weight:500;margin:0"><input type="checkbox" name="kelas_ampu_item" value="${esc(k)}" ${sel ? 'checked' : ''} />${esc(k)}</label>`;
                }).join('')}
              </div>`;
          })()}
          <h3>Tema (Warna Dasar / Tint), Font &amp; PIN</h3>
          <label>Preset Warna Dasar</label>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;margin-bottom:0.75rem" id="preset-swatches">
            ${[
              { hex: '#3d2e22', label: 'Espresso' },
              { hex: '#2f5d50', label: 'Hijau Pinus' },
              { hex: '#1e3a5f', label: 'Biru Klasik' },
              { hex: '#7c4d6b', label: 'Plum' },
              { hex: '#a8553a', label: 'Terakota' },
              { hex: '#334155', label: 'Slate' },
            ].map((sw) => `<button type="button" data-swatch="${sw.hex}" title="${sw.label}" style="width:32px;height:32px;border-radius:50%;border:2px solid ${(peng.warna_dasar || '#3d2e22').toLowerCase() === sw.hex ? 'var(--text)' : 'transparent'};background:${sw.hex};cursor:pointer"></button>`).join('')}
          </div>
          <div class="grid-2">
            <div><label>Warna Dasar (kustom)</label><input type="color" name="warna_dasar" id="inp-warna-dasar" value="${esc(peng.warna_dasar || '#3d2e22')}" /></div>
            <div><label>Warna Aksen (progress / simpan)</label><input type="color" name="warna_aksen" id="inp-warna-aksen" value="${esc(peng.warna_aksen || '#2f9e58')}" /></div>
          </div>
          <label>Gaya Tint / Header Tema</label>
          <select name="tema_tint" id="inp-tema-tint">
            <option value="pastel" ${(peng.tema_tint || 'pastel') === 'pastel' ? 'selected' : ''}>Pastel Hangat (gaya ZeroSlip)</option>
            <option value="netral" ${peng.tema_tint === 'netral' ? 'selected' : ''}>Minimalis Netral (putih bersih)</option>
            <option value="pekat" ${peng.tema_tint === 'pekat' ? 'selected' : ''}>Header Pekat (kontras tegas)</option>
          </select>
          <label>Font Aplikasi</label>
          <select name="font">${Object.keys(config.FONT_MAP).map((f) => `<option ${peng.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
          <label>PIN Login (4–6 angka)</label>
          <input type="text" name="pin_login" inputmode="numeric" pattern="[0-9]{4,6}" value="${esc(peng.pin_login || '1234')}" required />
          <button type="submit" class="btn btn-primary" id="btn-save-theme">Simpan Tampilan &amp; PIN</button>
        </form>
      `;
      const previewTheme = () => {
        ctx.applyVisualTheme({
          ...state.pengaturan,
          warna_dasar: body.querySelector('#inp-warna-dasar').value,
          warna_aksen: body.querySelector('#inp-warna-aksen').value,
          tema_tint: body.querySelector('#inp-tema-tint').value,
        });
      };
      body.querySelectorAll('[data-swatch]').forEach((sw) => {
        sw.onclick = () => {
          body.querySelector('#inp-warna-dasar').value = sw.dataset.swatch;
          body.querySelectorAll('[data-swatch]').forEach((x) => { x.style.borderColor = x === sw ? 'var(--text)' : 'transparent'; });
          previewTheme();
        };
      });
      body.querySelector('#inp-warna-dasar').oninput = previewTheme;
      body.querySelector('#inp-warna-aksen').oninput = previewTheme;
      body.querySelector('#inp-tema-tint').onchange = previewTheme;

      body.querySelector('#theme-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const mapelChecked = Array.from(e.target.querySelectorAll('input[name="mapel_ampu_item"]:checked'))
          .map((el) => String(el.value).trim())
          .filter(Boolean);
        fd.delete('mapel_ampu_item');
        const kelasChecked = Array.from(e.target.querySelectorAll('input[name="kelas_ampu_item"]:checked'))
          .map((el) => String(el.value).trim())
          .filter(Boolean);
        fd.delete('kelas_ampu_item');
        const data = Object.fromEntries(fd);
        data.kelas_ampu = kelasChecked.join(',');
        data.mapel_ampu = mapelChecked.join(',');
        data.tahun_ajaran = String(data.tahun_ajaran || '2026/2027').trim();
        data.semester_jenis = data.semester_jenis === 'Genap' ? 'Genap' : 'Ganjil';
        data.semester_aktif = `${data.semester_jenis} ${data.tahun_ajaran}`;
        data.pin_login = String(data.pin_login || '').trim();

        if (!/^[0-9]{4,6}$/.test(data.pin_login)) {
          toast('PIN harus 4 sampai 6 angka.', 'err');
          return;
        }

        state.semester = data.semester_aktif;
        state.pengaturan = saveLocalPengaturan(data, { dirty: true });
        peng = { ...state.pengaturan };
        ctx.applyVisualTheme(state.pengaturan);

        try {
          const saved = await api.savePengaturan(data);
          peng = { ...state.pengaturan, ...saved, kelas_ampu: saved.kelas_ampu ?? data.kelas_ampu, mapel_ampu: saved.mapel_ampu ?? data.mapel_ampu };
          state.pengaturan = saveLocalPengaturan(peng, { dirty: false });
          toast('Profil, tampilan & PIN tersimpan ke Google Sheets!', 'ok');
          draw();
        } catch (err) {
          toast('Tersimpan lokal, tapi gagal ke GAS: ' + err.message, 'err');
          draw();
        }
      };
    }
  }

  draw();
}
