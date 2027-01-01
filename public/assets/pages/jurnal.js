import { compressImageToBase64 } from '../api.js';

export async function render(container, ctx) {
  const { api, state, config, esc, todayStr, toast, confirmDialog, openDialog, closeDialog, openPhotoLightbox, getKelasOptions, getMapelOptions, getSemesterOptions, getJenjang, getSemesterJenis } = ctx;
  let mode = state.prefillJurnal?.openForm ? 'form' : 'list';
  let editing = state.prefillJurnal?.openForm ? { ...state.prefillJurnal, semester: state.semester } : null;
  const filterDate = state.prefillJurnal?.filterOnly ? state.prefillJurnal.tanggal : '';
  state.prefillJurnal = null;

  let [jurnalList, rencanaList, templateList] = await Promise.all([
    api.listJurnal({ semester: state.semester }).catch(() => []),
    api.listRencana({}).catch(() => []),
    api.listTemplate().catch(() => []),
  ]);

  const filters = { q: '', kelas: '', mapel: '', tanggal: filterDate || '' };

  function draw() {
    if (mode === 'form') return drawForm();
    const filtered = jurnalList.filter((j) => {
      if (filters.kelas && j.kelas !== filters.kelas) return false;
      if (filters.mapel && j.mapel !== filters.mapel) return false;
      if (filters.tanggal && j.tanggal !== filters.tanggal) return false;
      if (filters.q && ![j.materi, j.tujuan, j.refleksi, j.kelas, j.mapel].join(' ').toLowerCase().includes(filters.q.toLowerCase())) return false;
      return true;
    });

    container.innerHTML = `
      <div class="chip-row">
        <button type="button" class="chip active">Daftar Jurnal (${filtered.length})</button>
        <button type="button" class="chip" id="btn-new-jurnal">+ Tambah Jurnal</button>
        <button type="button" class="chip" id="btn-manage-tpl">Kelola Template</button>
      </div>
      <div class="card">
        <div class="grid-2">
          <input type="search" id="f-q" placeholder="Cari materi / refleksi..." value="${esc(filters.q)}" style="margin-bottom:0" />
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.4rem">
            <select id="f-kelas" style="margin-bottom:0"><option value="">Semua Kelas</option>${getKelasOptions().map((k) => `<option ${filters.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
            <select id="f-mapel" style="margin-bottom:0"><option value="">Semua Mapel</option>${getMapelOptions().map((m) => `<option ${filters.mapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
            <input type="date" id="f-tgl" value="${esc(filters.tanggal)}" style="margin-bottom:0" />
          </div>
        </div>
      </div>

      ${filtered.length ? filtered.map((j) => `
        <div class="card">
          <div class="card-header" style="margin-bottom:0.4rem">
            <div><strong>${esc(j.tanggal)} • ${esc(j.kelas)} • ${esc(j.mapel)}</strong></div>
            <span class="badge ${j.tp_tercapai === 'ya' ? 'badge-green' : j.tp_tercapai === 'sebagian' ? 'badge-yellow' : 'badge-red'}">TP: ${esc(j.tp_tercapai || '-')}</span>
          </div>
          <p><strong>${esc(j.materi)}</strong></p>
          ${j.tujuan ? `<p class="muted">TP: ${esc(j.tujuan)}</p>` : ''}
          ${j.refleksi ? `<p class="muted">Refleksi: ${esc(j.refleksi)}</p>` : ''}
          <p class="muted">Hadir: ${j.hadir} | Sakit: ${j.sakit} | Izin: ${j.izin} | Alpha: ${j.alpha}</p>
          ${j.link_foto ? `<div class="foto-thumb-wrap"><img src="${esc(j.link_foto)}" class="foto-thumb" data-zoom-foto="${esc(j.link_foto)}" alt="Foto tugas" /><button type="button" class="btn btn-sm btn-secondary" data-zoom-foto="${esc(j.link_foto)}">🔍 Perbesar Foto</button></div>` : ''}
          <div style="display:flex;gap:0.4rem;margin-top:0.5rem;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-secondary" data-edit="${esc(j.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary" data-dup="${esc(j.id)}">Duplikat</button>
            <button type="button" class="btn btn-sm btn-danger" data-del="${esc(j.id)}">Hapus</button>
          </div>
        </div>
      `).join('') : `<div class="empty-state">Belum ada jurnal sesuai filter.</div>`}
    `;

    container.querySelector('#btn-new-jurnal').onclick = () => { editing = { tanggal: todayStr(), semester: state.semester }; mode = 'form'; draw(); };
    container.querySelector('#f-q').oninput = (e) => { filters.q = e.target.value; draw(); };
    container.querySelector('#f-kelas').onchange = (e) => { filters.kelas = e.target.value; draw(); };
    container.querySelector('#f-mapel').onchange = (e) => { filters.mapel = e.target.value; draw(); };
    container.querySelector('#f-tgl').onchange = (e) => { filters.tanggal = e.target.value; draw(); };

    container.querySelector('#btn-manage-tpl').onclick = () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <form id="tpl-form">
          <label>Nama Template</label><input name="nama" required placeholder="Mis. Refleksi Diskusi Kelompok" />
          <label>Materi Default</label><textarea name="materi" rows="2"></textarea>
          <label>Refleksi Default</label><textarea name="refleksi" rows="2"></textarea>
          <button type="submit" class="btn btn-primary btn-sm">Simpan Template</button>
        </form>
        <hr style="border:none;border-top:1px solid var(--border);margin:0.85rem 0" />
        ${templateList.map((t) => `<div class="list-item"><div><strong>${esc(t.nama)}</strong><div class="muted">${esc(t.materi)}</div></div><button type="button" class="btn btn-sm btn-danger" data-del-tpl="${esc(t.nama)}">Hapus</button></div>`).join('') || '<p class="muted">Belum ada template.</p>'}
      `;
      wrap.querySelector('#tpl-form').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const fd = new FormData(e.target);
          await api.saveTemplate(Object.fromEntries(fd));
          templateList = await api.listTemplate();
          toast('Template disimpan', 'ok');
          closeDialog();
        } catch (err) { toast('Gagal menyimpan template: ' + err.message, 'err'); }
      };
      wrap.querySelectorAll('[data-del-tpl]').forEach((b) => {
        b.onclick = async () => {
          try {
            await api.deleteTemplate(b.dataset.delTpl);
            templateList = await api.listTemplate();
            toast('Template dihapus');
            closeDialog();
          } catch (err) { toast('Gagal menghapus template: ' + err.message, 'err'); }
        };
      });
      openDialog('Template Jurnal Cepat', wrap);
    };

    container.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = () => { editing = { ...jurnalList.find((x) => x.id === b.dataset.edit) }; mode = 'form'; draw(); };
    });
    container.querySelectorAll('[data-dup]').forEach((b) => {
      b.onclick = () => {
        const src = jurnalList.find((x) => x.id === b.dataset.dup);
        editing = { ...src, id: '', id_rencana: '', link_foto: '', tanggal: todayStr() };
        mode = 'form'; draw();
        toast('Jurnal diduplikasi (id_rencana & foto dikosongkan)');
      };
    });
    container.querySelectorAll('[data-zoom-foto]').forEach((el) => {
      el.onclick = () => openPhotoLightbox(el.dataset.zoomFoto);
    });
    container.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        const ok = await confirmDialog('Hapus Jurnal', 'Yakin menghapus jurnal ini? Status rencana terkait akan dikembalikan ke "belum".');
        if (!ok) return;
        await api.deleteJurnal(b.dataset.del);
        jurnalList = await api.listJurnal({ semester: state.semester });
        rencanaList = await api.listRencana({ semester: state.semester });
        toast('Jurnal dihapus', 'ok');
        draw();
      };
    });
  }

  function drawForm() {
    const j = editing || {};

    container.innerHTML = `
      <form id="jurnal-form">
        <div class="card">
          <div class="card-header"><h3>${j.id ? 'Edit Jurnal ' + esc(j.id) : 'Tambah Jurnal Baru'}</h3></div>
          ${templateList.length ? `<label>Pakai Template Cepat</label><select id="pick-tpl"><option value="">— Pilih template —</option>${templateList.map((t, i) => `<option value="${i}">${esc(t.nama)}</option>`).join('')}</select>` : ''}
          <div class="grid-2">
            <div><label>Tanggal</label><input type="date" name="tanggal" value="${esc(j.tanggal || todayStr())}" required /></div>
            <div><label>Semester</label><select name="semester" id="inp-semester">${getSemesterOptions().map((s) => `<option ${(j.semester || state.semester) === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          </div>
          <div class="grid-2">
            <div><label>Kelas</label><select name="kelas" id="inp-kelas" required>${getKelasOptions().map((k) => `<option ${j.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
            <div><label>Mapel</label><select name="mapel" id="inp-mapel" required>${getMapelOptions().map((m) => `<option ${(j.mapel || state.pengaturan.mapel_default) === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
          </div>
          <label>Pilih dari Master TP – Materi – Indikator (otomatis sesuai Kelas, Mapel &amp; Semester)</label>
          <select name="id_rencana" id="pick-rencana">
            <option value="">— Pilih materi / isi manual —</option>
          </select>
          <p id="indikator-preview" class="muted" style="font-size:0.78rem;margin:-0.35rem 0 0.65rem" hidden></p>
          <input type="hidden" name="pertemuan_ke" id="inp-pke" value="${esc(j.pertemuan_ke || '')}" />
          <label>Materi</label><input type="text" name="materi" id="inp-materi" value="${esc(j.materi || '')}" required placeholder="Topik pembelajaran hari ini" />
          <label>Tujuan Pembelajaran (TP)</label><textarea name="tujuan" id="inp-tp" rows="2">${esc(j.tujuan || '')}</textarea>
          <label>Refleksi</label><textarea name="refleksi" id="inp-refleksi" rows="3">${esc(j.refleksi || '')}</textarea>
          <label>Ketercapaian TP</label>
          <select name="tp_tercapai">
            <option value="ya" ${j.tp_tercapai === 'ya' ? 'selected' : ''}>Ya — Tercapai</option>
            <option value="sebagian" ${j.tp_tercapai === 'sebagian' ? 'selected' : ''}>Sebagian</option>
            <option value="belum" ${j.tp_tercapai === 'belum' ? 'selected' : ''}>Belum</option>
          </select>
        </div>

        <div class="card">
          <h3>Kehadiran Siswa</h3>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.5rem">
            <div><label>Hadir</label><input type="number" name="hadir" min="0" value="${j.hadir ?? 0}" /></div>
            <div><label>Sakit</label><input type="number" name="sakit" min="0" value="${j.sakit ?? 0}" /></div>
            <div><label>Izin</label><input type="number" name="izin" min="0" value="${j.izin ?? 0}" /></div>
            <div><label>Alpha</label><input type="number" name="alpha" min="0" value="${j.alpha ?? 0}" /></div>
          </div>
        </div>

        <div class="card">
          <h3>Foto Tugas (maks 10 MB, otomatis dikompres)</h3>
          <input type="file" id="inp-foto" accept="image/*" />
          <div id="foto-preview">${j.link_foto ? `<div class="foto-thumb-wrap" style="margin-top:0.5rem"><img src="${esc(j.link_foto)}" id="saved-foto-zoom" class="foto-thumb" alt="Foto tugas tersimpan" /><button type="button" class="btn btn-sm btn-secondary" id="saved-foto-zoom-btn">🔍 Perbesar Foto</button></div>` : ''}</div>
        </div>

        <div class="sticky-actions">
          <button type="submit" class="btn btn-accent" style="flex:1">💾 Simpan Jurnal</button>
          <button type="button" class="btn btn-secondary" id="btn-cancel-jurnal">Batal</button>
        </div>
      </form>
    `;

    const tplSel = container.querySelector('#pick-tpl');
    if (tplSel) {
      tplSel.onchange = () => {
        const t = templateList[Number(tplSel.value)];
        if (!t) return;
        container.querySelector('#inp-materi').value = t.materi || '';
        container.querySelector('#inp-refleksi').value = t.refleksi || '';
      };
    }

    const pickRen = container.querySelector('#pick-rencana');
    const indPrev = container.querySelector('#indikator-preview');
    const selKelas = container.querySelector('#inp-kelas');
    const selMapel = container.querySelector('#inp-mapel');
    const selSem = container.querySelector('#inp-semester');

    function updateIndikatorPreview(r) {
      if (r && r.indikator) {
        indPrev.innerHTML = `<strong>Indikator:</strong> ${esc(r.indikator)}`;
        indPrev.hidden = false;
      } else {
        indPrev.hidden = true;
      }
    }

    function updateMasterDropdown(preserveId) {
      const jenjang = getJenjang(selKelas.value);
      const mapel = String(selMapel.value || '').toLowerCase();
      const semJenis = getSemesterJenis(selSem.value);
      const matched = rencanaList
        .filter((r) =>
          getJenjang(r.kelas) === jenjang &&
          String(r.mapel || '').toLowerCase() === mapel &&
          getSemesterJenis(r.semester) === semJenis
        )
        .sort((a, b) => Number(a.pertemuan_ke || 0) - Number(b.pertemuan_ke || 0));

      const semNum = String(semJenis).toLowerCase().includes('genap') ? '2' : '1';
      const tpItems = matched.filter((r) => String(r.tp || '').trim() !== '');
      const displayList = tpItems.length ? tpItems : matched;
      const targetId = preserveId !== undefined ? preserveId : pickRen.value;
      if (displayList.length) {
        pickRen.innerHTML = `<option value="">— Pilih Master TP (${esc(jenjang)} • ${esc(semJenis)}) —</option>` +
          displayList.map((r, i) => {
            const code = `TP ${jenjang}.${semNum}${i + 1}`;
            const label = r.tp ? `${code}: ${r.materi} — ${String(r.tp).slice(0, 48)}` : `${code}: ${r.materi}`;
            return `<option value="${esc(r.id_rencana)}" ${String(targetId) === String(r.id_rencana) ? 'selected' : ''}>${esc(label)}</option>`;
          }).join('');
      } else {
        pickRen.innerHTML = `<option value="">— Belum ada Master TP Kelas ${esc(jenjang)} ${esc(semJenis)} (${esc(selMapel.value)}) —</option>`;
      }
      const cur = matched.find((x) => String(x.id_rencana) === String(pickRen.value));
      updateIndikatorPreview(cur);
    }

    updateMasterDropdown(j.id_rencana || '');
    selKelas.onchange = () => updateMasterDropdown('');
    selMapel.onchange = () => updateMasterDropdown('');
    selSem.onchange = () => updateMasterDropdown('');

    pickRen.onchange = (e) => {
      const r = rencanaList.find((x) => String(x.id_rencana) === String(e.target.value));
      if (!r) {
        container.querySelector('#inp-pke').value = '';
        updateIndikatorPreview(null);
        return;
      }
      container.querySelector('#inp-materi').value = r.materi || '';
      container.querySelector('#inp-tp').value = r.tp || '';
      container.querySelector('#inp-pke').value = r.pertemuan_ke || '';
      updateIndikatorPreview(r);
    };

    const savedFotoImg = container.querySelector('#saved-foto-zoom');
    const savedFotoBtn = container.querySelector('#saved-foto-zoom-btn');
    if (savedFotoImg) savedFotoImg.onclick = () => openPhotoLightbox(j.link_foto);
    if (savedFotoBtn) savedFotoBtn.onclick = () => openPhotoLightbox(j.link_foto);

    let pendingFoto = null;
    container.querySelector('#inp-foto').onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        pendingFoto = await compressImageToBase64(file);
        container.querySelector('#foto-preview').innerHTML = `<img src="${pendingFoto.previewUrl}" id="preview-zoom-img" style="max-width:100%;max-height:180px;border-radius:8px;margin-top:0.5rem;cursor:zoom-in" alt="Pratinjau foto" />`;
        container.querySelector('#preview-zoom-img').onclick = () => openPhotoLightbox(pendingFoto.previewUrl);
      } catch (err) {
        toast(err.message, 'err');
        e.target.value = '';
      }
    };

    container.querySelector('#btn-cancel-jurnal').onclick = () => { mode = 'list'; draw(); };

    container.querySelector('#jurnal-form').onsubmit = async (e) => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Menyimpan...'; }
      const fd = Object.fromEntries(new FormData(e.target));
      if (j.id) fd.id = j.id;
      try {
        const saved = await api.saveJurnal(fd);
        if (pendingFoto) {
          toast('Mengunggah foto tugas...');
          await api.uploadFoto({ id_jurnal: saved.id, mimeType: pendingFoto.mimeType, base64Data: pendingFoto.base64Data });
        }
        [jurnalList, rencanaList] = await Promise.all([
          api.listJurnal({ semester: state.semester }),
          api.listRencana({}),
        ]);
        toast('Jurnal tersimpan', 'ok');
        mode = 'list';
        draw();
      } catch (err) {
        toast(err.message, 'err');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '💾 Simpan Jurnal'; }
      }
    };
  }

  draw();
}
