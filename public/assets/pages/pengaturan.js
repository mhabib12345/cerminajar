export async function render(container, ctx) {
  const { api, state, config, esc, toast, confirmDialog, saveLocalPengaturan, isPengaturanDirty, normalizeTime } = ctx;
  let [remotePeng, siswa] = await Promise.all([
    api.getPengaturan().catch(() => null),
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

  let tab = 'tampilan';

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

    if (tab === 'siswa') {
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
          <h3>Biodata Guru &amp; Sekolah (Otomatis untuk Cetak Berkas)</h3>
          <div class="grid-2">
            <div>
              <label>Nama Sekolah</label>
              <input type="text" name="nama_sekolah" value="${esc(peng.nama_sekolah || '')}" placeholder="Contoh: UPT SMP Negeri 5 Gresik" />
            </div>
            <div>
              <label>Kota (untuk tanggal tanda tangan)</label>
              <input type="text" name="kota_sekolah" value="${esc(peng.kota_sekolah || '')}" placeholder="Contoh: Gresik" />
            </div>
          </div>
          <div class="grid-2">
            <div>
              <label>Nama Guru (lengkap dengan gelar)</label>
              <input type="text" name="nama_guru" value="${esc(peng.nama_guru || '')}" placeholder="Contoh: Budi Santoso, S.Pd." />
            </div>
            <div>
              <label>NIP Guru</label>
              <input type="text" name="nip_guru" value="${esc(peng.nip_guru || '')}" placeholder="Contoh: 19850101 201001 1 001" />
            </div>
          </div>
          <div class="grid-2">
            <div>
              <label>Nama Kepala Sekolah</label>
              <input type="text" name="nama_kepsek" value="${esc(peng.nama_kepsek || '')}" placeholder="Opsional" />
            </div>
            <div>
              <label>NIP Kepala Sekolah</label>
              <input type="text" name="nip_kepsek" value="${esc(peng.nip_kepsek || '')}" placeholder="Opsional" />
            </div>
          </div>
          <h3>Header / Kop Surat Resmi (Cetak Berkas)</h3>
          <div class="kop-preview-box" id="kop-live-preview"></div>
          <div class="kop-upload-row">
            <label class="btn btn-sm btn-secondary" style="margin:0;cursor:pointer">
              Upload Logo Kiri (Pemda)
              <input type="file" id="inp-kop-logo-file" accept="image/*" hidden />
            </label>
            <button type="button" class="btn btn-sm btn-danger" id="btn-kop-logo-del" ${peng.kop_logo ? '' : 'hidden'}>Hapus</button>
            <input type="hidden" name="kop_logo" id="inp-kop-logo" value="${esc(peng.kop_logo || '')}" />
            <label class="btn btn-sm btn-secondary" style="margin:0;cursor:pointer">
              Upload Logo Kanan (Sekolah)
              <input type="file" id="inp-kop-logo-r-file" accept="image/*" hidden />
            </label>
            <button type="button" class="btn btn-sm btn-danger" id="btn-kop-logo-r-del" ${peng.kop_logo_kanan ? '' : 'hidden'}>Hapus</button>
            <input type="hidden" name="kop_logo_kanan" id="inp-kop-logo-r" value="${esc(peng.kop_logo_kanan || '')}" />
          </div>
          <div class="grid-2">
            <div>
              <label>Baris 1 (Instansi Atas)</label>
              <input type="text" name="kop_baris1" id="inp-kop-b1" value="${esc(peng.kop_baris1 || '')}" placeholder="PEMERINTAH KABUPATEN GRESIK" />
            </div>
            <div>
              <label>Baris 2 (Dinas / Yayasan)</label>
              <input type="text" name="kop_baris2" id="inp-kop-b2" value="${esc(peng.kop_baris2 || '')}" placeholder="DINAS PENDIDIKAN" />
            </div>
          </div>
          <label>Alamat, Telp &amp; Kode Pos</label>
          <input type="text" name="kop_alamat" id="inp-kop-alamat" value="${esc(peng.kop_alamat || '')}" placeholder="Jl. Raya Cerme Kidul 69 ☎ (031) 7990030 ✉ 61171 Cerme-Gresik" />
          <label>E-mail &amp; Website</label>
          <input type="text" name="kop_kontak" id="inp-kop-kontak" value="${esc(peng.kop_kontak || '')}" placeholder="e-mail : contoh@sekolah.sch.id, website : www.sekolah.sch.id" />
          <div class="grid-2">
            <div>
              <label>NSS</label>
              <input type="text" name="kop_nss" id="inp-kop-nss" value="${esc(peng.kop_nss || '')}" placeholder="201050108003" />
            </div>
            <div>
              <label>NPSN</label>
              <input type="text" name="kop_npsn" id="inp-kop-npsn" value="${esc(peng.kop_npsn || '')}" placeholder="20500496" />
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.4rem;margin-bottom:0.65rem">
            <div><label>Ukuran Instansi (pt)</label><input type="number" name="kop_fs_b12" id="inp-kop-fs-b12" min="8" max="24" value="${esc(peng.kop_fs_b12 || '13')}" style="margin-bottom:0" /></div>
            <div><label>Ukuran Sekolah (pt)</label><input type="number" name="kop_fs_sekolah" id="inp-kop-fs-sek" min="10" max="32" value="${esc(peng.kop_fs_sekolah || '17')}" style="margin-bottom:0" /></div>
            <div><label>Ukuran Alamat (pt)</label><input type="number" name="kop_fs_alamat" id="inp-kop-fs-alm" min="6" max="16" value="${esc(peng.kop_fs_alamat || '9')}" style="margin-bottom:0" /></div>
            <div><label>Ukuran NSS (pt)</label><input type="number" name="kop_fs_nss" id="inp-kop-fs-nss" min="6" max="18" value="${esc(peng.kop_fs_nss || '10')}" style="margin-bottom:0" /></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:0.4rem;margin-bottom:0.65rem">
            <div><label>Ukuran Logo (px)</label><input type="number" name="kop_logo_size" id="inp-kop-logo-sz" min="40" max="100" value="${esc(peng.kop_logo_size || '64')}" style="margin-bottom:0" /></div>
            <div><label>Posisi Logo</label><select name="kop_logo_align" id="inp-kop-logo-al" style="margin-bottom:0"><option value="flex-start" ${peng.kop_logo_align === 'flex-start' ? 'selected' : ''}>Atas</option><option value="center" ${(peng.kop_logo_align || 'center') === 'center' ? 'selected' : ''}>Tengah</option><option value="flex-end" ${peng.kop_logo_align === 'flex-end' ? 'selected' : ''}>Bawah</option></select></div>
            <div><label>Jarak Tepi (px)</label><input type="number" name="kop_logo_pad" id="inp-kop-logo-pad" min="0" max="36" value="${esc(peng.kop_logo_pad || '0')}" style="margin-bottom:0" /></div>
          </div>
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

      const renderKopPreview = () => {
        const box = body.querySelector('#kop-live-preview');
        if (!box) return;
        const logo = body.querySelector('#inp-kop-logo')?.value || '';
        const logoR = body.querySelector('#inp-kop-logo-r')?.value || '';
        const b1 = body.querySelector('#inp-kop-b1')?.value.trim() || 'PEMERINTAH KABUPATEN / KOTA';
        const b2 = body.querySelector('#inp-kop-b2')?.value.trim() || 'DINAS PENDIDIKAN';
        const b3 = body.querySelector('input[name="nama_sekolah"]')?.value.trim() || 'NAMA SEKOLAH';
        const al = body.querySelector('#inp-kop-alamat')?.value.trim() || 'Alamat sekolah • Telp • Kode Pos';
        const kt = body.querySelector('#inp-kop-kontak')?.value.trim() || '';
        const nss = body.querySelector('#inp-kop-nss')?.value.trim() || '';
        const npsn = body.querySelector('#inp-kop-npsn')?.value.trim() || '';
        const fsB12 = Math.max(8, Math.min(24, Number(body.querySelector('#inp-kop-fs-b12')?.value) || 13));
        const fsSek = Math.max(10, Math.min(32, Number(body.querySelector('#inp-kop-fs-sek')?.value) || 17));
        const fsAlm = Math.max(6, Math.min(16, Number(body.querySelector('#inp-kop-fs-alm')?.value) || 9));
        const fsNss = Math.max(6, Math.min(18, Number(body.querySelector('#inp-kop-fs-nss')?.value) || 10));
        const lgSz = Math.max(40, Math.min(100, Number(body.querySelector('#inp-kop-logo-sz')?.value) || 64));
        const lgAl = ['flex-start', 'center', 'flex-end'].includes(body.querySelector('#inp-kop-logo-al')?.value) ? body.querySelector('#inp-kop-logo-al').value : 'center';
        const lgPad = Math.max(0, Math.min(36, Number(body.querySelector('#inp-kop-logo-pad')?.value) || 0));
        const slotStyle = `width:${lgSz}px;height:${lgSz}px`;
        const imgStyle = `max-width:${lgSz}px;max-height:${lgSz}px`;
        const line5 = [nss ? `NSS : ${nss}` : '', npsn ? `NPSN : ${npsn}` : ''].filter(Boolean).join('        ');
        box.innerHTML = `<div class="kop-inner" style="align-items:${lgAl};padding-inline:${lgPad}px">
          <div class="kop-logo-slot" style="${slotStyle}">${logo ? `<img src="${esc(logo)}" style="${imgStyle}" alt="Logo kiri" />` : `<div class="kop-logo-empty">Kiri</div>`}</div>
          <div class="kop-text">
            <div class="kop-l1" style="font-size:${fsB12}pt">${esc(b1)}</div>
            <div class="kop-l2" style="font-size:${fsB12}pt">${esc(b2)}</div>
            <div class="kop-l3" style="font-size:${fsSek}pt">${esc(b3)}</div>
            <div class="kop-l4" style="font-size:${fsAlm}pt">${esc(al)}${kt ? `<br/>${esc(kt)}` : ''}</div>
            ${line5 ? `<div class="kop-l5" style="font-size:${fsNss}pt">${esc(line5)}</div>` : ''}
          </div>
          <div class="kop-logo-slot" style="${slotStyle}">${logoR ? `<img src="${esc(logoR)}" style="${imgStyle}" alt="Logo kanan" />` : `<div class="kop-logo-empty">Kanan</div>`}</div>
        </div>`;
      };
      renderKopPreview();
      const lgAlEl = body.querySelector('#inp-kop-logo-al'); if (lgAlEl) lgAlEl.addEventListener('change', renderKopPreview);
      ['#inp-kop-b1', '#inp-kop-b2', 'input[name="nama_sekolah"]', '#inp-kop-alamat', '#inp-kop-kontak', '#inp-kop-nss', '#inp-kop-npsn', '#inp-kop-fs-b12', '#inp-kop-fs-sek', '#inp-kop-fs-alm', '#inp-kop-fs-nss', '#inp-kop-logo-sz', '#inp-kop-logo-pad'].forEach((sel) => {
        const el = body.querySelector(sel);
        if (el) el.addEventListener('input', renderKopPreview);
      });
      const bindLogoSlot = (fileSel, hiddenSel, delSel, label) => {
        const fEl = body.querySelector(fileSel);
        const hEl = body.querySelector(hiddenSel);
        const dEl = body.querySelector(delSel);
        if (fEl && hEl) {
          fEl.onchange = () => {
            const file = fEl.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              const img = new Image();
              img.onload = () => {
                const max = 180;
                const scale = Math.min(1, max / Math.max(img.width, img.height));
                const cv = document.createElement('canvas');
                cv.width = Math.max(1, Math.round(img.width * scale));
                cv.height = Math.max(1, Math.round(img.height * scale));
                cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
                const dataUrl = cv.toDataURL('image/png');
                hEl.value = dataUrl.length > 45000 ? cv.toDataURL('image/jpeg', 0.82) : dataUrl;
                if (dEl) dEl.hidden = false;
                renderKopPreview();
                toast(`${label} dimuat (klik Simpan untuk menyimpan)`, 'ok');
              };
              img.src = reader.result;
            };
            reader.readAsDataURL(file);
          };
        }
        if (dEl && hEl) {
          dEl.onclick = () => {
            hEl.value = '';
            if (fEl) fEl.value = '';
            dEl.hidden = true;
            renderKopPreview();
          };
        }
      };
      bindLogoSlot('#inp-kop-logo-file', '#inp-kop-logo', '#btn-kop-logo-del', 'Logo kiri');
      bindLogoSlot('#inp-kop-logo-r-file', '#inp-kop-logo-r', '#btn-kop-logo-r-del', 'Logo kanan');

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
