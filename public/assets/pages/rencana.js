export async function render(container, ctx) {
  const { api, state, esc, toast, openDialog, closeDialog, confirmDialog, getMapelOptions, getJenjang, getSemesterJenis } = ctx;
  const filter = {
    jenjang: '', // '' | '7' | '8' | '9'
    semester: getSemesterJenis(state.semester), // '' | 'Ganjil' | 'Genap'
    mapel: '',
  };

  // Ambil seluruh master data TP-Materi-Indikator (Kelas 7, 8, 9 & Ganjil/Genap)
  let list = await api.listRencana({}).catch(() => []);

  function sortMaster(arr) {
    return [...arr].sort((a, b) =>
      String(getJenjang(a.kelas)).localeCompare(String(getJenjang(b.kelas)), 'id') ||
      String(getSemesterJenis(a.semester)).localeCompare(String(getSemesterJenis(b.semester)), 'id') ||
      String(a.mapel || '').localeCompare(String(b.mapel || ''), 'id') ||
      (Number(a.pertemuan_ke || 0) - Number(b.pertemuan_ke || 0))
    );
  }

  function openMasterForm(existing) {
    const defJenjang = existing ? getJenjang(existing.kelas) : (filter.jenjang || '7');
    const defSem = existing ? getSemesterJenis(existing.semester) : (filter.semester || getSemesterJenis(state.semester));
    const defMapel = existing?.mapel || filter.mapel || state.pengaturan.mapel_default || getMapelOptions()[0] || 'Matematika';

    const div = document.createElement('div');
    div.innerHTML = `
      <form id="ren-form">
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.45rem">
          <div>
            <label>Jenjang Kelas</label>
            <select name="kelas" required>
              <option value="7" ${defJenjang === '7' ? 'selected' : ''}>Kelas 7</option>
              <option value="8" ${defJenjang === '8' ? 'selected' : ''}>Kelas 8</option>
              <option value="9" ${defJenjang === '9' ? 'selected' : ''}>Kelas 9</option>
            </select>
          </div>
          <div>
            <label>Semester</label>
            <select name="semester" required>
              <option value="Ganjil" ${defSem === 'Ganjil' ? 'selected' : ''}>Ganjil</option>
              <option value="Genap" ${defSem === 'Genap' ? 'selected' : ''}>Genap</option>
            </select>
          </div>
          <div>
            <label>Urutan / P-ke</label>
            <input type="number" name="pertemuan_ke" value="${esc(existing?.pertemuan_ke || '')}" min="1" placeholder="Oto" />
          </div>
        </div>
        <label>Mapel</label>
        <select name="mapel" required>${getMapelOptions().map((m) => `<option ${defMapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>
        <label>Materi Pokok</label>
        <input name="materi" required value="${esc(existing?.materi || '')}" placeholder="Contoh: Bilangan Bulat dan Pecahan" />
        <label>Tujuan Pembelajaran (TP)</label>
        <textarea name="tp" rows="2" placeholder="Peserta didik mampu...">${esc(existing?.tp || '')}</textarea>
        <label>Indikator Ketercapaian</label>
        <textarea name="indikator" rows="2" placeholder="Siswa dapat menyelesaikan...">${esc(existing?.indikator || '')}</textarea>
        <div class="dialog-actions">
          <button type="submit" class="btn btn-primary btn-sm" id="btn-save-master">Simpan Master Data</button>
        </div>
      </form>
    `;

    div.querySelector('#ren-form').onsubmit = async (e) => {
      e.preventDefault();
      const btn = div.querySelector('#btn-save-master');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const body = Object.fromEntries(new FormData(e.target));
        body.status = existing?.status || 'belum';
        if (existing?.id_rencana) body.id_rencana = existing.id_rencana;
        const saved = await api.saveRencana(body);
        list = list.filter((x) => x.id_rencana !== saved.id_rencana);
        list.push(saved);
        closeDialog();
        toast('Master TP-Materi-Indikator disimpan', 'ok');
        draw();
      } catch (err) {
        toast('Gagal menyimpan: ' + err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Simpan Master Data';
      }
    };
    openDialog(existing ? 'Edit Master TP & Materi' : 'Tambah Master TP & Materi', div);
  }

  function draw() {
    const filtered = sortMaster(
      list.filter((r) => {
        if (filter.jenjang && getJenjang(r.kelas) !== filter.jenjang) return false;
        if (filter.semester && getSemesterJenis(r.semester) !== filter.semester) return false;
        if (filter.mapel && r.mapel !== filter.mapel) return false;
        return true;
      })
    );

    const countByJenjang = (j) => list.filter((r) => getJenjang(r.kelas) === j && (!filter.semester || getSemesterJenis(r.semester) === filter.semester)).length;

    container.innerHTML = `
      <div class="chip-row">
        <button type="button" class="chip active" id="btn-add-ren">+ Tambah Master TP</button>
        <button type="button" class="chip" id="btn-imp-ren">Import CSV</button>
        <button type="button" class="chip" id="btn-copy-sem">Salin Ganjil/Genap</button>
      </div>

      <div class="card">
        <div class="card-header" style="margin-bottom:0.5rem">
          <h3 style="margin:0">Master Data TP – Materi – Indikator</h3>
          <span class="badge">${filtered.length} data</span>
        </div>
        <p class="muted" style="font-size:0.78rem;margin-bottom:0.65rem">Kelola satu kali per jenjang (<strong>Kelas 7, 8, 9</strong>) &amp; semester (<strong>Ganjil/Genap</strong>). Saat mengisi <strong>Jurnal</strong>, data otomatis muncul di dropdown sesuai kelas &amp; mapel.</p>

        <div class="chip-row" style="margin-bottom:0.45rem">
          <button type="button" class="chip ${filter.jenjang === '' ? 'active' : ''}" data-fj="">Semua Jenjang</button>
          <button type="button" class="chip ${filter.jenjang === '7' ? 'active' : ''}" data-fj="7">Kelas 7 (${countByJenjang('7')})</button>
          <button type="button" class="chip ${filter.jenjang === '8' ? 'active' : ''}" data-fj="8">Kelas 8 (${countByJenjang('8')})</button>
          <button type="button" class="chip ${filter.jenjang === '9' ? 'active' : ''}" data-fj="9">Kelas 9 (${countByJenjang('9')})</button>
        </div>
        <div class="grid-2" style="gap:0.5rem">
          <div class="chip-row" style="margin:0">
            <button type="button" class="chip ${filter.semester === '' ? 'active' : ''}" data-fs="">Semua Smt</button>
            <button type="button" class="chip ${filter.semester === 'Ganjil' ? 'active' : ''}" data-fs="Ganjil">Ganjil</button>
            <button type="button" class="chip ${filter.semester === 'Genap' ? 'active' : ''}" data-fs="Genap">Genap</button>
          </div>
          <select id="r-mapel" style="margin:0">
            <option value="">Semua Mapel</option>
            ${getMapelOptions().map((m) => `<option ${filter.mapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>
        </div>
      </div>

      ${filtered.length ? filtered.map((r) => `
        <div class="card">
          <div class="card-header" style="margin-bottom:0.35rem">
            <div style="display:flex;gap:0.35rem;flex-wrap:wrap;align-items:center">
              <span class="badge">Kelas ${esc(getJenjang(r.kelas))}</span>
              <span class="badge">${esc(getSemesterJenis(r.semester))}</span>
              <strong>${esc(r.mapel)} ${r.pertemuan_ke ? '• P-' + esc(r.pertemuan_ke) : ''}</strong>
            </div>
            <div style="display:flex;gap:0.35rem">
              <button type="button" class="btn btn-sm btn-secondary" data-edit="${esc(r.id_rencana)}">Edit</button>
              <button type="button" class="btn btn-sm btn-danger" data-del="${esc(r.id_rencana)}">Hapus</button>
            </div>
          </div>
          <p style="margin-bottom:0.3rem"><strong>${esc(r.materi)}</strong></p>
          ${r.tp ? `<p class="muted" style="margin-bottom:0.2rem"><strong>TP:</strong> ${esc(r.tp)}</p>` : ''}
          ${r.indikator ? `<p class="muted" style="margin-bottom:0"><strong>Indikator:</strong> ${esc(r.indikator)}</p>` : ''}
        </div>
      `).join('') : '<div class="empty-state">Belum ada master data TP–Materi–Indikator untuk filter ini. Klik <strong>+ Tambah Master TP</strong> atau <strong>Import CSV</strong>.</div>'}
    `;

    container.querySelectorAll('[data-fj]').forEach((b) => { b.onclick = () => { filter.jenjang = b.dataset.fj; draw(); }; });
    container.querySelectorAll('[data-fs]').forEach((b) => { b.onclick = () => { filter.semester = b.dataset.fs; draw(); }; });
    container.querySelector('#r-mapel').onchange = (e) => { filter.mapel = e.target.value; draw(); };
    container.querySelector('#btn-add-ren').onclick = () => openMasterForm(null);

    container.querySelector('#btn-imp-ren').onclick = () => {
      const div = document.createElement('div');
      div.innerHTML = `
        <p class="muted" style="font-size:0.8rem">Header CSV: <code>kelas;mapel;semester;pertemuan_ke;materi;tp;indikator</code><br/>Contoh isi: <code>7;Matematika;Ganjil;1;Bilangan Bulat;Menjelaskan operasi bilangan bulat;Siswa mampu menghitung</code></p>
        <textarea id="csv-ren" rows="6" placeholder="Tempel isi CSV di sini..."></textarea>
        <button type="button" class="btn btn-primary btn-sm" id="do-imp">Import Master Data</button>
      `;
      div.querySelector('#do-imp').onclick = async () => {
        try {
          const res = await api.importRencana(div.querySelector('#csv-ren').value, filter.semester || 'Ganjil');
          list = await api.listRencana({});
          closeDialog();
          toast(`${res.added} master data berhasil diimpor`, 'ok');
          draw();
        } catch (err) { toast('Gagal import: ' + err.message, 'err'); }
      };
      openDialog('Import Master TP & Materi (CSV)', div);
    };

    container.querySelector('#btn-copy-sem').onclick = () => {
      const div = document.createElement('div');
      div.innerHTML = `
        <div class="grid-2">
          <div><label>Dari Semester</label><select id="cp-from"><option value="Ganjil">Ganjil</option><option value="Genap">Genap</option></select></div>
          <div><label>Ke Semester</label><select id="cp-to"><option value="Ganjil">Ganjil</option><option value="Genap" selected>Genap</option></select></div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="do-cp">Salin Semua Jenjang</button>
      `;
      div.querySelector('#do-cp').onclick = async () => {
        try {
          const from = div.querySelector('#cp-from').value;
          const to = div.querySelector('#cp-to').value;
          if (from === to) { toast('Pilih semester tujuan yang berbeda.', 'err'); return; }
          const res = await api.copyRencanaSemester({ fromSemester: from, toSemester: to });
          list = await api.listRencana({});
          closeDialog();
          toast(`${res.copied} master data disalin`, 'ok');
          draw();
        } catch (err) { toast('Gagal menyalin: ' + err.message, 'err'); }
      };
      openDialog('Salin Master Data Semester', div);
    };

    container.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = () => openMasterForm(list.find((x) => x.id_rencana === b.dataset.edit));
    });
    container.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        if (!await confirmDialog('Hapus Master Data', 'Yakin menghapus data TP–Materi–Indikator ini?')) return;
        try {
          await api.deleteRencana(b.dataset.del);
          list = list.filter((x) => x.id_rencana !== b.dataset.del);
          toast('Master data dihapus', 'ok');
          draw();
        } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
      };
    });
  }

  draw();
}
