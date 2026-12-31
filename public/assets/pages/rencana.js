export async function render(container, ctx) {
  const { api, state, config, esc, toast, openDialog, closeDialog, confirmDialog, getKelasOptions, getSemesterOptions } = ctx;
  const filter = { kelas: '', mapel: '' };
  let list = await api.listRencana({ semester: state.semester }).catch(() => []);

  function openRencanaForm(existing) {
    const div = document.createElement('div');
    div.innerHTML = `
      <form id="ren-form">
        <div class="grid-2">
          <div><label>Kelas</label><select name="kelas">${getKelasOptions().map((k) => `<option ${existing?.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
          <div><label>Mapel</label><select name="mapel">${config.MAPEL_LIST.map((m) => `<option ${(existing?.mapel || state.pengaturan.mapel_default) === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        </div>
        <div class="grid-2">
          <div><label>Semester</label><select name="semester">${getSemesterOptions().map((s) => `<option ${(existing?.semester || state.semester) === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div><label>Pertemuan ke- (kosong = otomatis)</label><input type="number" name="pertemuan_ke" value="${esc(existing?.pertemuan_ke || '')}" min="1" /></div>
        </div>
        <label>Materi</label><input name="materi" required value="${esc(existing?.materi || '')}" />
        <label>Tujuan Pembelajaran (TP)</label><textarea name="tp" rows="2">${esc(existing?.tp || '')}</textarea>
        <label>Indikator Ketercapaian (opsional)</label><textarea name="indikator" rows="2">${esc(existing?.indikator || '')}</textarea>
        <label>Status</label><select name="status"><option value="belum" ${existing?.status === 'belum' ? 'selected' : ''}>Belum</option><option value="sedang" ${existing?.status === 'sedang' ? 'selected' : ''}>Sedang</option><option value="selesai" ${existing?.status === 'selesai' ? 'selected' : ''}>Selesai</option></select>
        <div class="dialog-actions"><button type="submit" class="btn btn-primary btn-sm">Simpan</button></div>
      </form>
    `;
    div.querySelector('#ren-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target));
      if (existing?.id_rencana) body.id_rencana = existing.id_rencana;
      try {
        await api.saveRencana(body);
        list = await api.listRencana({ semester: state.semester });
        closeDialog();
        toast('Rencana disimpan', 'ok');
        draw();
      } catch (err) { toast('Gagal menyimpan rencana: ' + err.message, 'err'); }
    };
    openDialog(existing ? 'Edit Rencana' : 'Tambah Rencana Materi', div);
  }

  function draw() {
    const filtered = list.filter((r) => (!filter.kelas || r.kelas === filter.kelas) && (!filter.mapel || r.mapel === filter.mapel));
    const selesai = filtered.filter((r) => r.status === 'selesai').length;
    const persen = filtered.length ? Math.round((selesai / filtered.length) * 100) : 0;

    container.innerHTML = `
      <div class="chip-row">
        <button type="button" class="chip active" id="btn-add-ren">+ Tambah Rencana</button>
        <button type="button" class="chip" id="btn-imp-ren">Import CSV</button>
        <button type="button" class="chip" id="btn-copy-sem">Salin Semester</button>
      </div>
      <div class="card">
        <div class="grid-2">
          <select id="r-kelas" style="margin-bottom:0"><option value="">Semua Kelas</option>${getKelasOptions().map((k) => `<option ${filter.kelas === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
          <select id="r-mapel" style="margin-bottom:0"><option value="">Semua Mapel</option>${config.MAPEL_LIST.map((m) => `<option ${filter.mapel === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
        </div>
        <p class="muted" style="margin-top:0.6rem">Progress: ${selesai}/${filtered.length} selesai (${persen}%)</p>
        <div class="prog-track"><div class="prog-fill" style="width:${persen}%"></div></div>
      </div>

      ${filtered.length ? filtered.map((r) => `
        <div class="card">
          <div class="card-header" style="margin-bottom:0.3rem">
            <strong>P-${r.pertemuan_ke} • ${esc(r.kelas)} ${esc(r.mapel)}</strong>
            <span class="badge ${r.status === 'selesai' ? 'badge-green' : r.status === 'sedang' ? 'badge-yellow' : ''}">${esc(r.status)}</span>
          </div>
          <p><strong>${esc(r.materi)}</strong></p>
          ${r.tp ? `<p class="muted">TP: ${esc(r.tp)}</p>` : ''}
          ${r.indikator ? `<p class="muted">Indikator: ${esc(r.indikator)}</p>` : ''}
          <div style="display:flex;gap:0.4rem;margin-top:0.5rem">
            <button type="button" class="btn btn-sm btn-secondary" data-edit="${esc(r.id_rencana)}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger" data-del="${esc(r.id_rencana)}">Hapus</button>
          </div>
        </div>
      `).join('') : '<div class="empty-state">Belum ada rencana materi untuk filter ini.</div>'}
    `;

    container.querySelector('#r-kelas').onchange = (e) => { filter.kelas = e.target.value; draw(); };
    container.querySelector('#r-mapel').onchange = (e) => { filter.mapel = e.target.value; draw(); };
    container.querySelector('#btn-add-ren').onclick = () => openRencanaForm(null);
    container.querySelector('#btn-imp-ren').onclick = () => {
      const div = document.createElement('div');
      div.innerHTML = `<p class="muted">Header CSV: <code>kelas;mapel;semester;pertemuan_ke;materi;tp;indikator</code></p><textarea id="csv-ren" rows="6" placeholder="Tempel isi CSV di sini..."></textarea><button type="button" class="btn btn-primary btn-sm" id="do-imp">Import</button>`;
      div.querySelector('#do-imp').onclick = async () => {
        try {
          const res = await api.importRencana(div.querySelector('#csv-ren').value, state.semester);
          list = await api.listRencana({ semester: state.semester });
          closeDialog();
          toast(`${res.added} rencana berhasil diimpor`, 'ok');
          draw();
        } catch (err) { toast('Gagal import rencana: ' + err.message, 'err'); }
      };
      openDialog('Import Rencana CSV', div);
    };
    container.querySelector('#btn-copy-sem').onclick = () => {
      const div = document.createElement('div');
      div.innerHTML = `
        <label>Dari Semester</label><select id="cp-from">${getSemesterOptions().map((s) => `<option ${s === state.semester ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <label>Ke Semester</label><select id="cp-to">${getSemesterOptions().map((s) => `<option ${s !== state.semester ? 'selected' : ''}>${s}</option>`).join('')}</select>
        <button type="button" class="btn btn-primary btn-sm" id="do-cp">Salin</button>`;
      div.querySelector('#do-cp').onclick = async () => {
        try {
          const res = await api.copyRencanaSemester({ fromSemester: div.querySelector('#cp-from').value, toSemester: div.querySelector('#cp-to').value });
          list = await api.listRencana({ semester: state.semester });
          closeDialog();
          toast(`${res.copied} rencana disalin`, 'ok');
          draw();
        } catch (err) { toast('Gagal menyalin semester: ' + err.message, 'err'); }
      };
      openDialog('Salin Rencana Semester', div);
    };
    container.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => openRencanaForm(list.find((x) => x.id_rencana === b.dataset.edit)); });
    container.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        if (!await confirmDialog('Hapus Rencana', 'Yakin menghapus rencana ini?')) return;
        try {
          await api.deleteRencana(b.dataset.del);
          list = await api.listRencana({ semester: state.semester });
          toast('Rencana dihapus', 'ok');
          draw();
        } catch (err) { toast('Gagal menghapus rencana: ' + err.message, 'err'); }
      };
    });
  }

  draw();
}
