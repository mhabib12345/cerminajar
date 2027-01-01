import { compressImageToBase64 } from '../api.js';

export async function render(container, ctx) {
  const { api, state, esc, todayStr, toast, confirmDialog, openDialog, closeDialog, openPhotoLightbox, getKelasOptions, getMapelOptions, getSemesterOptions, getJenjang, getSemesterJenis } = ctx;
  const HARI_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  let mode = state.prefillJurnal?.openForm ? 'form' : 'list';
  let editing = state.prefillJurnal?.openForm ? { ...state.prefillJurnal, semester: state.semester } : null;
  const filterDate = state.prefillJurnal?.filterOnly ? state.prefillJurnal.tanggal : '';
  state.prefillJurnal = null;

  let [jurnalList, rencanaList, templateList, jadwalList, siswaList] = await Promise.all([
    api.listJurnal({ semester: state.semester }).catch(() => []),
    api.listRencana({}).catch(() => []),
    api.listTemplate().catch(() => []),
    api.listJadwal().catch(() => []),
    api.listSiswa({}).catch(() => []),
  ]);

  const filters = { q: '', kelas: '', mapel: '', tanggal: filterDate || '' };

  function getHariFromDate(dateStr) {
    if (!dateStr) return HARI_NAMES[new Date().getDay()];
    const [y, m, d] = String(dateStr).split('-').map(Number);
    if (!y || !m || !d) return HARI_NAMES[new Date().getDay()];
    return HARI_NAMES[new Date(y, m - 1, d).getDay()] || 'Senin';
  }

  function getScheduledForDay(hari) {
    const seen = new Set();
    const out = [];
    jadwalList
      .filter((j) => String(j.hari || '').trim().toLowerCase() === String(hari || '').trim().toLowerCase())
      .sort((a, b) => Number(a.jam_ke || 0) - Number(b.jam_ke || 0))
      .forEach((j) => {
        const key = String(j.kelas || '').trim();
        if (!key || seen.has(key)) return;
        seen.add(key);
        out.push({ kelas: key, mapel: String(j.mapel || '').trim() });
      });
    return out;
  }

  function parseAbsen(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }

  function getSiswaInKelas(kelas) {
    const target = String(kelas || '').trim().toLowerCase();
    return siswaList.filter((s) => String(s.Kelas || s.kelas || '').trim().toLowerCase() === target);
  }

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

      ${filtered.length ? filtered.map((j) => {
        const absList = parseAbsen(j.daftar_absen);
        const absBadges = absList.length
          ? `<div style="display:flex;gap:0.3rem;flex-wrap:wrap;margin-top:0.35rem">` +
            absList.map((a) => {
              const cls = a.status === 'S' ? 'abs-s' : a.status === 'I' ? 'abs-i' : 'abs-a';
              return `<span class="badge ${cls}">${esc(a.status)}: ${esc(a.nama)}${a.ket ? ` (${esc(a.ket)})` : ''}</span>`;
            }).join('') +
            `</div>`
          : '';
        return `
        <div class="card">
          <div class="card-header" style="margin-bottom:0.4rem">
            <div><strong>${esc(j.tanggal)} • ${esc(j.kelas)} • ${esc(j.mapel)}</strong></div>
            <span class="badge ${j.tp_tercapai === 'ya' ? 'badge-green' : j.tp_tercapai === 'sebagian' ? 'badge-yellow' : 'badge-red'}">TP: ${esc(j.tp_tercapai || '-')}</span>
          </div>
          <p><strong>${esc(j.materi)}</strong></p>
          ${j.tujuan ? `<p class="muted">TP: ${esc(j.tujuan)}</p>` : ''}
          ${j.refleksi ? `<p class="muted">Refleksi: ${esc(j.refleksi)}</p>` : ''}
          <p class="muted" style="margin-bottom:0">Hadir: ${j.hadir} | Sakit: ${j.sakit} | Izin: ${j.izin} | Alpha: ${j.alpha}</p>
          ${absBadges}
          ${j.link_foto ? `<div class="foto-thumb-wrap"><img src="${esc(j.link_foto)}" class="foto-thumb" data-zoom-foto="${esc(j.link_foto)}" alt="Foto tugas" /><button type="button" class="btn btn-sm btn-secondary" data-zoom-foto="${esc(j.link_foto)}">🔍 Perbesar Foto</button></div>` : ''}
          <div style="display:flex;gap:0.4rem;margin-top:0.55rem;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-secondary" data-edit="${esc(j.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-secondary" data-dup="${esc(j.id)}">Duplikat</button>
            <button type="button" class="btn btn-sm btn-danger" data-del="${esc(j.id)}">Hapus</button>
          </div>
        </div>
      `;
      }).join('') : `<div class="empty-state">Belum ada jurnal sesuai filter.</div>`}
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
          await api.saveTemplate(Object.fromEntries(new FormData(e.target)));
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
        if (!await confirmDialog('Hapus Jurnal', 'Yakin menghapus jurnal ini?')) return;
        await api.deleteJurnal(b.dataset.del);
        jurnalList = await api.listJurnal({ semester: state.semester });
        rencanaList = await api.listRencana({});
        toast('Jurnal dihapus', 'ok');
        draw();
      };
    });
  }

  function drawForm() {
    const j = editing || {};
    const draftAbsen = {};
    parseAbsen(j.daftar_absen).forEach((a) => {
      if (a && a.nis && ['S', 'I', 'A'].includes(a.status)) {
        draftAbsen[String(a.nis)] = { nis: String(a.nis), nama: a.nama || '', status: a.status, ket: a.ket || '' };
      }
    });
    let showAllKelas = false;

    container.innerHTML = `
      <form id="jurnal-form">
        <div class="card">
          <div class="card-header"><h3>${j.id ? 'Edit Jurnal ' + esc(j.id) : 'Tambah Jurnal Baru'}</h3></div>
          ${templateList.length ? `<label>Pakai Template Cepat</label><select id="pick-tpl"><option value="">— Pilih template —</option>${templateList.map((t, i) => `<option value="${i}">${esc(t.nama)}</option>`).join('')}</select>` : ''}
          <div class="grid-2">
            <div><label>Tanggal</label><input type="date" name="tanggal" id="inp-tgl" value="${esc(j.tanggal || todayStr())}" required /></div>
            <div><label>Semester</label><select name="semester" id="inp-semester">${getSemesterOptions().map((s) => `<option ${(j.semester || state.semester) === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          </div>
          <div class="grid-2">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.3rem">
                <label style="margin:0">Kelas</label>
                <button type="button" id="btn-toggle-all-kelas" style="border:0;background:transparent;color:var(--primary-mid);font:inherit;font-size:0.71rem;font-weight:700;cursor:pointer;padding:0">Semua kelas</button>
              </div>
              <select name="kelas" id="inp-kelas" required></select>
              <div id="kelas-day-hint" class="muted" style="font-size:0.72rem;margin:-0.45rem 0 0.55rem"></div>
            </div>
            <div><label>Mapel</label><select name="mapel" id="inp-mapel" required>${getMapelOptions().map((m) => `<option ${(j.mapel || state.pengaturan.mapel_default) === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
          </div>
          <label>Master TP</label>
          <select name="id_rencana" id="pick-rencana">
            <option value="">— Pilih TP / isi manual —</option>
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
          <div class="card-header" style="margin-bottom:0.35rem">
            <h3 style="margin:0">Kehadiran</h3>
            <button type="button" class="btn btn-sm btn-primary" id="btn-pick-absen">+ Tandai Absen</button>
          </div>
          <div class="abs-kpi-strip" id="abs-kpi-box">
            <div class="abs-kpi abs-h"><strong id="kpi-h">${j.hadir ?? 0}</strong><span>Hadir</span></div>
            <div class="abs-kpi abs-s"><strong id="kpi-s">${j.sakit ?? 0}</strong><span>Sakit</span></div>
            <div class="abs-kpi abs-i"><strong id="kpi-i">${j.izin ?? 0}</strong><span>Izin</span></div>
            <div class="abs-kpi abs-a"><strong id="kpi-a">${j.alpha ?? 0}</strong><span>Alpha</span></div>
          </div>
          <div id="abs-list-box"></div>
          <div id="abs-manual-box" style="display:grid;grid-template-columns:repeat(4,1fr);gap:0.45rem" hidden>
            <div><label>Hadir</label><input type="number" name="hadir" id="inp-hadir" min="0" value="${j.hadir ?? 0}" style="margin-bottom:0" /></div>
            <div><label>Sakit</label><input type="number" name="sakit" id="inp-sakit" min="0" value="${j.sakit ?? 0}" style="margin-bottom:0" /></div>
            <div><label>Izin</label><input type="number" name="izin" id="inp-izin" min="0" value="${j.izin ?? 0}" style="margin-bottom:0" /></div>
            <div><label>Alpha</label><input type="number" name="alpha" id="inp-alpha" min="0" value="${j.alpha ?? 0}" style="margin-bottom:0" /></div>
          </div>
        </div>

        <div class="card">
          <h3>Foto Tugas (maks 10 MB)</h3>
          <input type="file" id="inp-foto" accept="image/*" />
          <div id="foto-preview">${j.link_foto ? `<div class="foto-thumb-wrap" style="margin-top:0.5rem"><img src="${esc(j.link_foto)}" id="saved-foto-zoom" class="foto-thumb" alt="Foto tugas tersimpan" /><button type="button" class="btn btn-sm btn-secondary" id="saved-foto-zoom-btn">🔍 Perbesar Foto</button></div>` : ''}</div>
        </div>

        <div class="sticky-actions">
          <button type="submit" class="btn btn-accent" style="flex:1">Simpan Jurnal</button>
          <button type="button" class="btn btn-secondary" id="btn-cancel-jurnal">Batal</button>
        </div>
      </form>
    `;

    const selTgl = container.querySelector('#inp-tgl');
    const selKelas = container.querySelector('#inp-kelas');
    const selMapel = container.querySelector('#inp-mapel');
    const selSem = container.querySelector('#inp-semester');
    const pickRen = container.querySelector('#pick-rencana');
    const indPrev = container.querySelector('#indikator-preview');
    const dayHint = container.querySelector('#kelas-day-hint');
    const toggleAllBtn = container.querySelector('#btn-toggle-all-kelas');

    function updateKelasByDay(preferKelas, autoPickMapel = false) {
      const hari = getHariFromDate(selTgl.value);
      const scheduled = getScheduledForDay(hari);
      const allKelas = getKelasOptions();
      const schedSet = new Set(scheduled.map((x) => x.kelas));
      const others = allKelas.filter((k) => !schedSet.has(k));

      let html = '';
      if (scheduled.length) {
        html += `<optgroup label="Jadwal ${esc(hari)}">` +
          scheduled.map((x) => `<option value="${esc(x.kelas)}">${esc(x.kelas)}${x.mapel ? ' • ' + esc(x.mapel) : ''}</option>`).join('') +
          `</optgroup>`;
      }
      if (showAllKelas && others.length) {
        html += `<optgroup label="Kelas Lainnya">` +
          others.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join('') +
          `</optgroup>`;
      }
      if (!html) {
        html = `<option value="">— Tidak ada jadwal ${esc(hari)} —</option>`;
      }
      selKelas.innerHTML = html;

      if (preferKelas && [...selKelas.options].some((o) => o.value === preferKelas)) {
        selKelas.value = preferKelas;
      } else if (scheduled.length) {
        selKelas.value = scheduled[0].kelas;
      } else {
        selKelas.value = '';
      }
      if (autoPickMapel && scheduled.length) {
        const hit = scheduled.find((x) => x.kelas === selKelas.value);
        if (hit && hit.mapel && [...selMapel.options].some((o) => o.value === hit.mapel)) {
          selMapel.value = hit.mapel;
        }
      }

      if (scheduled.length) {
        dayHint.textContent = `Jadwal ${hari}: ${scheduled.map((x) => x.kelas).join(', ')}`;
      } else {
        dayHint.textContent = `${hari}: tidak ada jadwal`;
      }
      toggleAllBtn.hidden = false;
      toggleAllBtn.textContent = showAllKelas ? (scheduled.length ? 'Hanya hari ini' : 'Kunci sesuai jadwal') : 'Semua kelas';
    }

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

    function renderAttendanceUI() {
      const students = getSiswaInKelas(selKelas.value);
      const manualBox = container.querySelector('#abs-manual-box');
      const kpiBox = container.querySelector('#abs-kpi-box');
      const listBox = container.querySelector('#abs-list-box');
      const pickBtn = container.querySelector('#btn-pick-absen');

      if (!students.length) {
        manualBox.hidden = false;
        kpiBox.hidden = true;
        listBox.innerHTML = '';
        pickBtn.hidden = true;
        return;
      }

      manualBox.hidden = true;
      kpiBox.hidden = false;
      pickBtn.hidden = false;

      let s = 0, i = 0, a = 0;
      const absRows = [];
      students.forEach((st) => {
        const nis = String(st.NIS || st.nis || '');
        const rec = draftAbsen[nis];
        if (!rec) return;
        if (rec.status === 'S') s++;
        else if (rec.status === 'I') i++;
        else if (rec.status === 'A') a++;
        absRows.push(rec);
      });
      const h = Math.max(0, students.length - s - i - a);

      container.querySelector('#kpi-h').textContent = h;
      container.querySelector('#kpi-s').textContent = s;
      container.querySelector('#kpi-i').textContent = i;
      container.querySelector('#kpi-a').textContent = a;
      container.querySelector('#inp-hadir').value = h;
      container.querySelector('#inp-sakit').value = s;
      container.querySelector('#inp-izin').value = i;
      container.querySelector('#inp-alpha').value = a;

      listBox.innerHTML = absRows.length
        ? absRows.map((r) => `
          <div class="abs-row">
            <div style="display:flex;align-items:center;gap:0.45rem;min-width:0">
              <span class="badge ${r.status === 'S' ? 'abs-s' : r.status === 'I' ? 'abs-i' : 'abs-a'}">${esc(r.status)}</span>
              <div style="min-width:0">
                <div style="font-size:0.82rem;font-weight:700">${esc(r.nama)}</div>
                ${r.ket ? `<div class="muted" style="font-size:0.72rem">${esc(r.ket)}</div>` : ''}
              </div>
            </div>
            <button type="button" class="tp-icon-btn del" data-rm-abs="${esc(r.nis)}">✕</button>
          </div>
        `).join('')
        : `<p class="muted" style="text-align:center;font-size:0.8rem;margin:0.2rem 0 0">Semua hadir (${students.length} siswa).</p>`;

      listBox.querySelectorAll('[data-rm-abs]').forEach((btn) => {
        btn.onclick = () => { delete draftAbsen[btn.dataset.rmAbs]; renderAttendanceUI(); };
      });
    }

    function openAbsenPicker() {
      const kelas = selKelas.value;
      const students = getSiswaInKelas(kelas);
      if (!students.length) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <input type="search" id="abs-search" placeholder="Cari nama..." style="margin-bottom:0" />
        <div class="abs-picker-list" id="abs-pick-list"></div>
        <div class="dialog-actions"><button type="button" class="btn btn-sm btn-primary" id="abs-done">Selesai</button></div>
      `;
      const listEl = wrap.querySelector('#abs-pick-list');
      const drawPicker = () => {
        const q = wrap.querySelector('#abs-search').value.trim().toLowerCase();
        const filtered = students.filter((st) => {
          const nama = String(st.Nama || st.nama || '').toLowerCase();
          const nis = String(st.NIS || st.nis || '').toLowerCase();
          return !q || nama.includes(q) || nis.includes(q);
        });
        listEl.innerHTML = filtered.map((st) => {
          const nis = String(st.NIS || st.nis || '');
          const nama = String(st.Nama || st.nama || '');
          const rec = draftAbsen[nis];
          const cur = rec ? rec.status : 'H';
          return `
            <div class="abs-pick-item ${cur !== 'H' ? 'is-abs' : ''}">
              <div class="abs-pick-top">
                <strong style="font-size:0.82rem">${esc(nama)}</strong>
                <div class="abs-st-grp">
                  ${['H', 'S', 'I', 'A'].map((k) => `<button type="button" class="abs-st-btn ${cur === k ? 'on-' + k : ''}" data-p-nis="${esc(nis)}" data-p-nama="${esc(nama)}" data-p-st="${k}">${k}</button>`).join('')}
                </div>
              </div>
              ${cur !== 'H' ? `<input type="text" placeholder="Keterangan (opsional)" value="${esc(rec?.ket || '')}" data-p-ket="${esc(nis)}" style="margin:0.4rem 0 0;padding:0.35rem 0.55rem;font-size:0.76rem" />` : ''}
            </div>
          `;
        }).join('');
        listEl.querySelectorAll('[data-p-nis]').forEach((b) => {
          b.onclick = () => {
            const nis = b.dataset.pNis, st = b.dataset.pSt, nama = b.dataset.pNama;
            if (st === 'H') delete draftAbsen[nis];
            else draftAbsen[nis] = { nis, nama, status: st, ket: draftAbsen[nis]?.ket || '' };
            drawPicker();
            renderAttendanceUI();
          };
        });
        listEl.querySelectorAll('[data-p-ket]').forEach((inp) => {
          inp.oninput = () => {
            if (draftAbsen[inp.dataset.pKet]) draftAbsen[inp.dataset.pKet].ket = inp.value;
          };
        });
      };
      wrap.querySelector('#abs-search').oninput = drawPicker;
      wrap.querySelector('#abs-done').onclick = closeDialog;
      drawPicker();
      openDialog(`Absen Kelas ${kelas}`, wrap);
    }

    // Init
    updateKelasByDay(j.kelas || '', !j.id && !j.mapel);
    updateMasterDropdown(j.id_rencana || '');
    renderAttendanceUI();

    const tplSel = container.querySelector('#pick-tpl');
    if (tplSel) {
      tplSel.onchange = () => {
        const t = templateList[Number(tplSel.value)];
        if (!t) return;
        container.querySelector('#inp-materi').value = t.materi || '';
        container.querySelector('#inp-refleksi').value = t.refleksi || '';
      };
    }

    selTgl.onchange = () => {
      updateKelasByDay('', !j.id);
      Object.keys(draftAbsen).forEach((k) => delete draftAbsen[k]);
      updateMasterDropdown('');
      renderAttendanceUI();
    };
    toggleAllBtn.onclick = () => {
      const cur = selKelas.value;
      showAllKelas = !showAllKelas;
      updateKelasByDay(cur, false);
    };
    selKelas.onchange = () => {
      const scheduled = getScheduledForDay(getHariFromDate(selTgl.value));
      const hit = scheduled.find((x) => x.kelas === selKelas.value);
      if (!j.id && hit && hit.mapel && [...selMapel.options].some((o) => o.value === hit.mapel)) {
        selMapel.value = hit.mapel;
      }
      Object.keys(draftAbsen).forEach((k) => delete draftAbsen[k]);
      updateMasterDropdown('');
      renderAttendanceUI();
    };
    selMapel.onchange = () => updateMasterDropdown('');
    selSem.onchange = () => updateMasterDropdown('');
    container.querySelector('#btn-pick-absen').onclick = openAbsenPicker;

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
      fd.daftar_absen = JSON.stringify(Object.values(draftAbsen));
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
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Simpan Jurnal'; }
      }
    };
  }

  draw();
}
