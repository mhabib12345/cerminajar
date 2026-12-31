export async function render(container, ctx) {
  const { api, state, config, esc, toast, confirmDialog } = ctx;
  let [peng, kegiatan, siswa] = await Promise.all([
    api.getPengaturan().catch(() => ({ ...state.pengaturan })),
    api.listKegiatanKustom().catch(() => []),
    api.listSiswa().catch(() => []),
  ]);
  const localKelas = localStorage.getItem('cerminajar_kelas_ampu') || '';
  if (!peng.kelas_ampu && localKelas) peng.kelas_ampu = localKelas;
  state.pengaturan = { ...state.pengaturan, ...peng };
  let tab = 'jam';

  function draw() {
    container.innerHTML = `
      <div class="chip-row">
        <button type="button" class="chip ${tab === 'jam' ? 'active' : ''}" data-tab="jam">Pengaturan Jam</button>
        <button type="button" class="chip ${tab === 'kegiatan' ? 'active' : ''}" data-tab="kegiatan">Kegiatan Kustom</button>
        <button type="button" class="chip ${tab === 'siswa' ? 'active' : ''}" data-tab="siswa">Data Siswa (${siswa.length})</button>
        <button type="button" class="chip ${tab === 'tampilan' ? 'active' : ''}" data-tab="tampilan">Profil, Tampilan &amp; PIN</button>
      </div>
      <div id="peng-body"></div>
    `;
    container.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
    const body = container.querySelector('#peng-body');

    if (tab === 'jam') {
      body.innerHTML = `
        <form id="jam-form" class="card">
          <h3>Pengaturan Jam Pelajaran</h3>
          <div class="grid-2">
            <div><label>Durasi 1 Jam (menit)</label><input type="number" name="durasi_jam" value="${esc(peng.durasi_jam || 40)}" min="20" max="90" /></div>
            <div><label>Jumlah Jam / Hari</label><input type="number" name="jumlah_jam" value="${esc(peng.jumlah_jam || 8)}" min="1" max="12" /></div>
          </div>
          <label>Jam Mulai Pelajaran</label><input type="time" name="jam_mulai" value="${esc(peng.jam_mulai || '07:00')}" />
          <label>Daftar Istirahat (JSON array)</label>
          <textarea name="istirahat" rows="3">${esc(peng.istirahat || '[]')}</textarea>
          <label>Override per Hari (JSON — mis. Jumat/Sabtu)</label>
          <textarea name="override_hari" rows="3">${esc(peng.override_hari || '{}')}</textarea>
          <button type="submit" class="btn btn-primary">Simpan Pengaturan Jam</button>
        </form>
        <div class="card">
          <h3>Preview Timeline (Senin)</h3>
          ${ctx.buildDayTimeline('Senin', peng, kegiatan).map((t) => `<div class="list-item"><strong>${t.type === 'pelajaran' ? 'Jam ' + t.jam_ke : esc(t.label)}</strong><span class="badge">${t.mulai}–${t.selesai}</span></div>`).join('')}
        </div>
      `;
      body.querySelector('#jam-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const kelasChecked = Array.from(e.target.querySelectorAll('input[name="kelas_ampu_item"]:checked'))
          .map((el) => String(el.value).trim())
          .filter(Boolean);
        fd.delete('kelas_ampu_item');
        const data = Object.fromEntries(fd);
        data.kelas_ampu = kelasChecked.join(',');
        peng = await api.savePengaturan(data);
        localStorage.setItem('cerminajar_mapel_default', data.mapel_default || 'Matematika');
        localStorage.setItem('cerminajar_kelas_ampu', data.kelas_ampu || '');
        localStorage.setItem('cerminajar_tahun_ajaran', data.tahun_ajaran);
        localStorage.setItem('cerminajar_semester_jenis', data.semester_jenis);
        localStorage.setItem('cerminajar_semester', data.semester_aktif);
        state.semester = data.semester_aktif;
        state.pengaturan = { ...state.pengaturan, ...peng };
        toast('Pengaturan jam disimpan', 'ok');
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
            <div><label>Mode Waktu</label><select name="waktu_mode"><option value="before_jam">Sebelum jam ke-</option><option value="after_jam">Setelah jam ke-</option><option value="range">Rentang waktu</option></select></div>
          </div>
          <div class="grid-2">
            <div><label>Jam ke-</label><input type="number" name="jam_ke" value="1" min="1" /></div>
            <div><label>Durasi (menit)</label><input type="number" name="durasi_menit" value="20" min="5" /></div>
          </div>
          <div class="grid-2">
            <div><label>Warna</label><input type="color" name="warna" value="#e5a93c" /></div>
            <div><label>Catatan</label><input name="catatan" placeholder="Opsional" /></div>
          </div>
          <button type="submit" class="btn btn-primary btn-sm">Simpan Kegiatan</button>
        </form>
        <div class="card">
          <h3>Daftar Kegiatan Kustom</h3>
          ${kegiatan.map((k) => `<div class="list-item"><div style="border-left:4px solid ${esc(k.warna)};padding-left:0.55rem"><strong>${esc(k.nama)}</strong><div class="muted">${esc(k.hari)} • ${esc(k.jenis)} • ${esc(k.waktu_mode)} (${k.durasi_menit} mnt)</div></div><button type="button" class="btn btn-sm btn-danger" data-del-kgt="${esc(k.id)}">Hapus</button></div>`).join('') || '<p class="muted">Belum ada kegiatan kustom.</p>'}
        </div>
      `;
      body.querySelectorAll('[data-preset]').forEach((b) => {
        b.onclick = async () => {
          await api.applyPresetKegiatan(b.dataset.preset);
          kegiatan = await api.listKegiatanKustom();
          toast('Preset ditambahkan', 'ok');
          draw();
        };
      });
      body.querySelector('#kgt-form').onsubmit = async (e) => {
        e.preventDefault();
        await api.saveKegiatanKustom(Object.fromEntries(new FormData(e.target)));
        kegiatan = await api.listKegiatanKustom();
        toast('Kegiatan disimpan', 'ok');
        draw();
      };
      body.querySelectorAll('[data-del-kgt]').forEach((b) => {
        b.onclick = async () => {
          if (!await confirmDialog('Hapus Kegiatan', 'Hapus kegiatan kustom ini?')) return;
          await api.deleteKegiatanKustom(b.dataset.delKgt);
          kegiatan = await api.listKegiatanKustom();
          toast('Kegiatan dihapus');
          draw();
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
                  const selList = String(peng.kelas_ampu || localStorage.getItem('cerminajar_kelas_ampu') || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
                  const sel = selList.includes(String(k).trim().toLowerCase());
                  return `<label style="display:flex;align-items:center;font-weight:500;margin:0"><input type="checkbox" name="kelas_ampu_item" value="${esc(k)}" ${sel ? 'checked' : ''} />${esc(k)}</label>`;
                }).join('')}
              </div>`;
          })()}
          <h3>Warna, Font &amp; PIN Rotary Dial</h3>
          <div class="grid-2">
            <div><label>Warna Dasar</label><input type="color" name="warna_dasar" value="${esc(peng.warna_dasar || '#1e3a5f')}" /></div>
            <div><label>Warna Aksen</label><input type="color" name="warna_aksen" value="${esc(peng.warna_aksen || '#2e7d5b')}" /></div>
          </div>
          <label>Font Aplikasi</label>
          <select name="font">${Object.keys(config.FONT_MAP).map((f) => `<option ${peng.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>
          <label>PIN Login (4–6 angka)</label>
          <input type="text" name="pin_login" inputmode="numeric" pattern="[0-9]{4,6}" value="${esc(peng.pin_login || '1234')}" required />
          <button type="submit" class="btn btn-primary">Simpan Tampilan &amp; PIN</button>
        </form>
      `;
      body.querySelector('#theme-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const kelasChecked = fd.getAll('kelas_ampu_item');
        fd.delete('kelas_ampu_item');
        const data = Object.fromEntries(fd);
        data.kelas_ampu = kelasChecked.join(',');
        data.tahun_ajaran = String(data.tahun_ajaran || '2026/2027').trim();
        data.semester_jenis = data.semester_jenis === 'Genap' ? 'Genap' : 'Ganjil';
        data.semester_aktif = `${data.semester_jenis} ${data.tahun_ajaran}`;
        data.pin_login = String(data.pin_login || '').trim();

        if (!/^[0-9]{4,6}$/.test(data.pin_login)) {
          toast('PIN harus 4 sampai 6 angka.', 'err');
          return;
        }

        // Terapkan lokal dulu agar langsung aktif meski GAS belum tersinkron
        state.pengaturan = { ...state.pengaturan, ...data };
        peng = { ...peng, ...data };
        localStorage.setItem('cerminajar_pin', data.pin_login);
        localStorage.setItem('cerminajar_mapel_default', data.mapel_default || 'Matematika');
        localStorage.setItem('cerminajar_kelas_ampu', data.kelas_ampu || '');
        ctx.applyVisualTheme(state.pengaturan);

        try {
          const saved = await api.savePengaturan(data);
          peng = { ...peng, ...saved, kelas_ampu: saved.kelas_ampu ?? data.kelas_ampu };
          state.pengaturan = { ...state.pengaturan, ...peng };
          toast('Profil, tampilan & PIN tersimpan ke Google Sheets!', 'ok');
        } catch (err) {
          toast('Tersimpan lokal, tapi gagal ke GAS: ' + err.message, 'err');
        }
      };
    }
  }

  draw();
}
