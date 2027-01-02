export async function render(container, ctx) {
  const { api, state, esc, toast, confirmDialog, openDialog, closeDialog, getMapelOptions, getJenjang, getSemesterJenis } = ctx;

  const mapelOpts = getMapelOptions();
  const filter = {
    jenjang: '7',
    semester: getSemesterJenis(state.semester) || 'Ganjil',
    mapel: state.pengaturan?.mapel_default || mapelOpts[0] || 'Matematika',
  };
  if (mapelOpts.length && !mapelOpts.includes(filter.mapel)) filter.mapel = mapelOpts[0];

  let allRows = await api.listRencana({}).catch(() => []);
  let expandedMateri = null;
  let addOpenMateri = null;
  let addTab = 'single'; // 'single' | 'paste'
  let pasteText = '';
  let previewRows = [];
  let skipDup = true;
  let busy = false;

  let selectMode = false;
  const selectedMateri = new Set();
  const selectedTp = new Set();

  let dragMateriName = null;
  let dragTpId = null;
  let dragPrevIdx = null;

  const semCode = (sem) => String(sem).toLowerCase().includes('genap') ? '2' : '1';
  const tpCode = (jenjang, sem, urutan) => `TP ${jenjang}.${semCode(sem)}${urutan}`;
  const isRealTp = (r) => String(r.tp || '').trim() !== '';

  function getContextRows() {
    return allRows
      .filter((r) =>
        getJenjang(r.kelas) === filter.jenjang &&
        getSemesterJenis(r.semester) === filter.semester &&
        String(r.mapel || '').toLowerCase() === String(filter.mapel || '').toLowerCase()
      )
      .sort((a, b) => Number(a.pertemuan_ke || 0) - Number(b.pertemuan_ke || 0));
  }

  function groupMateri(rows) {
    const groups = [];
    const byKey = new Map();
    rows.forEach((r) => {
      const name = String(r.materi || '').trim() || 'Tanpa Materi';
      const key = name.toLowerCase();
      if (!byKey.has(key)) {
        const g = { key, name, rows: [], tps: [], placeholders: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      const g = byKey.get(key);
      g.rows.push(r);
      if (isRealTp(r)) g.tps.push(r);
      else g.placeholders.push(r);
    });
    return groups;
  }

  function computeCodeMap(groups) {
    const map = new Map();
    let seq = 0;
    groups.forEach((g) => {
      g.tps.forEach((t) => {
        seq++;
        map.set(t.id_rencana, tpCode(filter.jenjang, filter.semester, seq));
      });
    });
    return { map, total: seq };
  }

  function isDupTp(tpText, materiKey) {
    const norm = String(tpText || '').trim().toLowerCase();
    if (!norm) return false;
    return getContextRows().some((r) =>
      String(r.materi || '').trim().toLowerCase() === materiKey &&
      isRealTp(r) &&
      String(r.tp || '').trim().toLowerCase() === norm
    );
  }

  function detectDelim(text) {
    const first = text.split('\n')[0] || '';
    const tabs = (first.match(/\t/g) || []).length;
    const semis = (first.match(/;/g) || []).length;
    const commas = (first.match(/,/g) || []).length;
    if (tabs >= semis && tabs >= commas && tabs > 0) return '\t';
    if (semis >= commas && semis > 0) return ';';
    return ',';
  }

  function parseLine(line, d) {
    if (d === '\t') return line.split('\t').map((s) => s.trim());
    const out = []; let cur = ''; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else {
        if (ch === '"') q = true;
        else if (ch === d) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  async function saveBatchFallback(items) {
    try {
      const res = await api.saveRencanaBatch(items);
      return res?.items || [];
    } catch {
      const saved = [];
      for (const it of items) {
        saved.push(await api.saveRencana(it));
      }
      return saved;
    }
  }

  async function deleteBatchFallback(ids) {
    if (!ids.length) return;
    try {
      await api.deleteRencanaBatch(ids);
    } catch {
      for (const id of ids) {
        await api.deleteRencana(id);
      }
    }
  }

  async function persistOrder(groups) {
    const order = [];
    let seq = 0;
    groups.forEach((g) => {
      g.rows.forEach((r) => {
        seq++;
        r.pertemuan_ke = seq;
        order.push({ id_rencana: r.id_rencana, pertemuan_ke: seq });
      });
    });
    if (!order.length) return;
    try {
      await api.reorderRencana(order);
    } catch {
      for (const g of groups) {
        for (const r of g.rows) {
          await api.saveRencana(r);
        }
      }
    }
  }

  async function refreshAll() {
    allRows = await api.listRencana({}).catch(() => allRows);
  }

  function removeBulkBar() {
    const old = document.getElementById('tp-bulk-bar');
    if (old) old.remove();
  }

  function exitSelect() {
    selectMode = false;
    selectedMateri.clear();
    selectedTp.clear();
    draw();
  }

  function renderBulkBar(groups) {
    removeBulkBar();
    if (!selectMode) return;
    const mCount = selectedMateri.size;
    const tOnly = [...selectedTp].filter((id) => {
      const r = allRows.find((x) => x.id_rencana === id);
      return r && !selectedMateri.has(String(r.materi || '').trim().toLowerCase());
    }).length;
    const total = mCount + tOnly;
    const allSelected = groups.length > 0 && groups.every((g) => selectedMateri.has(g.key));

    const bar = document.createElement('div');
    bar.id = 'tp-bulk-bar';
    bar.className = 'tp-bulk-bar';
    bar.innerHTML = `
      <strong style="font-size:0.79rem;white-space:nowrap">${total} dipilih</strong>
      <button type="button" class="btn btn-sm btn-secondary" id="tp-sel-all">${allSelected ? 'Reset' : 'Semua'}</button>
      <button type="button" class="btn btn-sm btn-danger" id="tp-bulk-del" ${total ? '' : 'disabled'}>Hapus</button>
      <button type="button" class="btn btn-sm btn-secondary" id="tp-sel-exit">Batal</button>
    `;
    document.body.appendChild(bar);

    bar.querySelector('#tp-sel-exit').onclick = exitSelect;
    bar.querySelector('#tp-sel-all').onclick = () => {
      selectedMateri.clear();
      selectedTp.clear();
      if (!allSelected) groups.forEach((g) => selectedMateri.add(g.key));
      draw();
    };
    bar.querySelector('#tp-bulk-del').onclick = async () => {
      const ids = new Set();
      let materiDelCount = 0;
      let tpDelCount = 0;
      groups.forEach((g) => {
        if (selectedMateri.has(g.key)) {
          materiDelCount++;
          g.rows.forEach((r) => ids.add(r.id_rencana));
          tpDelCount += g.tps.length;
        } else {
          g.tps.forEach((t) => {
            if (selectedTp.has(t.id_rencana)) {
              ids.add(t.id_rencana);
              tpDelCount++;
            }
          });
        }
      });
      if (!ids.size) return;
      const title = materiDelCount && tpDelCount
        ? `Hapus ${materiDelCount} Materi (${tpDelCount} TP)?`
        : materiDelCount
          ? `Hapus ${materiDelCount} Materi?`
          : `Hapus ${tpDelCount} TP?`;
      const msg = 'Nomor TP lain otomatis disesuaikan.';
      if (!await confirmDialog(title, msg)) return;

      busy = true;
      try {
        await deleteBatchFallback([...ids]);
        allRows = allRows.filter((r) => !ids.has(r.id_rencana));
        const remGroups = groupMateri(getContextRows());
        await persistOrder(remGroups);
        selectedMateri.clear();
        selectedTp.clear();
        selectMode = false;
        expandedMateri = remGroups[0]?.key || null;
        toast('Data dihapus', 'ok');
      } catch (err) {
        toast('Gagal menghapus: ' + err.message, 'err');
      } finally {
        busy = false;
        draw();
      }
    };
  }

  function draw() {
    const ctxRows = getContextRows();
    const groups = groupMateri(ctxRows);
    const { map: codeMap, total: totalTp } = computeCodeMap(groups);
    if (expandedMateri && !groups.some((g) => g.key === expandedMateri)) {
      expandedMateri = groups[0]?.key || null;
    }

    const nextCode = tpCode(filter.jenjang, filter.semester, totalTp + 1);
    const curMapels = getMapelOptions();

    const cardsHtml = groups.length ? groups.map((g, gIdx) => {
      const isOpen = selectMode || expandedMateri === g.key;
      const isAdding = !selectMode && addOpenMateri === g.key;
      const mChecked = selectedMateri.has(g.key);

      let bodyHtml = '';
      if (isOpen) {
        const tpItemsHtml = g.tps.length ? g.tps.map((t, tIdx) => {
          const tChecked = mChecked || selectedTp.has(t.id_rencana);
          return `
            <div class="tp-item ${tChecked && selectMode ? 'selected' : ''}" draggable="${!selectMode}" data-tp-id="${esc(t.id_rencana)}" data-mkey="${esc(g.key)}">
              <div style="display:flex;gap:0.45rem;align-items:flex-start;min-width:0;flex:1">
                ${selectMode
                  ? `<input type="checkbox" class="tp-chk" style="margin-top:3px" data-chk-tp="${esc(t.id_rencana)}" ${tChecked ? 'checked' : ''} ${mChecked ? 'disabled' : ''} />`
                  : `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;flex:none">
                      <span class="tp-drag" title="Geser">⋮⋮</span>
                      <div style="display:flex;gap:2px">
                        <button type="button" class="btn btn-secondary tp-xs" data-mv-tp="${esc(t.id_rencana)}" data-delta="-1" ${tIdx === 0 ? 'disabled' : ''}>↑</button>
                        <button type="button" class="btn btn-secondary tp-xs" data-mv-tp="${esc(t.id_rencana)}" data-delta="1" ${tIdx === g.tps.length - 1 ? 'disabled' : ''}>↓</button>
                      </div>
                    </div>`
                }
                <div style="min-width:0;flex:1">
                  <span class="badge tp-badge-code" style="margin-bottom:3px">${codeMap.get(t.id_rencana)}</span>
                  <div style="font-size:0.83rem;font-weight:600">${esc(t.tp)}</div>
                  ${t.indikator ? `<div class="muted" style="font-size:0.76rem;margin-top:2px">• ${esc(t.indikator)}</div>` : ''}
                </div>
              </div>
              ${selectMode ? '' : `<div style="display:flex;gap:3px;flex:none">
                <button type="button" class="tp-icon-btn" data-edit-tp="${esc(t.id_rencana)}" title="Edit TP">✎</button>
                <button type="button" class="tp-icon-btn del" data-del-tp="${esc(t.id_rencana)}" title="Hapus">✕</button>
              </div>`}
            </div>
          `;
        }).join('') : `<p class="muted" style="text-align:center;font-size:0.8rem;margin:0.4rem 0">Belum ada TP.</p>`;

        let drawerHtml = '';
        if (isAdding) {
          if (addTab === 'single') {
            drawerHtml = `
              <div class="tp-drawer">
                <div class="tp-row-flex tp-between" style="margin-bottom:0.5rem">
                  <div class="tp-seg">
                    <button type="button" class="active" data-add-tab="single">Satuan</button>
                    <button type="button" data-add-tab="paste">Paste / CSV</button>
                  </div>
                  <div class="tp-row-flex">
                    <span class="badge tp-badge-code">${nextCode}</span>
                    <button type="button" class="tp-icon-btn" id="tp-close-add">✕</button>
                  </div>
                </div>
                <form id="tp-single-form">
                  <input type="text" id="tp-in-tp" placeholder="Tujuan Pembelajaran (TP)" required style="margin-bottom:0.45rem" />
                  <input type="text" id="tp-in-ind" placeholder="Indikator" style="margin-bottom:0.55rem" />
                  <div class="tp-row-flex" style="justify-content:flex-end">
                    <button type="submit" class="btn btn-sm btn-secondary" data-mode="once">Simpan</button>
                    <button type="submit" class="btn btn-sm btn-primary" data-mode="next">Simpan &amp; Lanjut</button>
                  </div>
                </form>
              </div>
            `;
          } else {
            const validNew = previewRows.filter((r) => r.tp.trim() && !isDupTp(r.tp, g.key)).length;
            const dups = previewRows.filter((r) => isDupTp(r.tp, g.key)).length;
            const toSave = skipDup ? validNew : previewRows.filter((r) => r.tp.trim()).length;
            let cursor = totalTp;

            const prevTableHtml = previewRows.length ? `
              <div class="tp-row-flex tp-between" style="margin-top:0.55rem">
                <div class="tp-row-flex">
                  <span class="badge tp-badge-ok">${validNew} baru</span>
                  ${dups ? `<span class="badge tp-badge-warn">${dups} duplikat</span>` : ''}
                </div>
                <label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:var(--muted);margin:0;cursor:pointer">
                  <input type="checkbox" class="tp-chk" id="tp-chk-skip" ${skipDup ? 'checked' : ''} />
                  Lewati duplikat
                </label>
              </div>
              <div class="table-wrap" style="margin-top:0.45rem;border:1px solid var(--border);border-radius:10px">
                <table class="tp-prev-table">
                  <thead><tr><th style="width:92px">Kode</th><th>TP</th><th>Indikator</th><th style="width:30px"></th></tr></thead>
                  <tbody id="tp-prev-body">
                    ${previewRows.map((r, i) => {
                      const dup = isDupTp(r.tp, g.key);
                      const willSave = r.tp.trim() && !(skipDup && dup);
                      const code = willSave ? tpCode(filter.jenjang, filter.semester, ++cursor) : '—';
                      return `
                        <tr class="${dup ? 'is-dup' : ''}" draggable="true" data-prev-idx="${i}">
                          <td>
                            <div class="tp-row-flex" style="gap:3px;flex-wrap:nowrap;margin-bottom:3px">
                              <span class="tp-drag">⋮⋮</span>
                              <span class="badge ${willSave ? 'tp-badge-code' : ''}">${code}</span>
                            </div>
                            <div style="display:flex;gap:2px">
                              <button type="button" class="btn btn-secondary tp-xs" data-mv-prev="${i}" data-delta="-1" ${i === 0 ? 'disabled' : ''}>↑</button>
                              <button type="button" class="btn btn-secondary tp-xs" data-mv-prev="${i}" data-delta="1" ${i === previewRows.length - 1 ? 'disabled' : ''}>↓</button>
                            </div>
                          </td>
                          <td>
                            <textarea rows="2" data-upd-prev="${i}" data-field="tp">${esc(r.tp)}</textarea>
                            ${dup ? `<span class="badge tp-badge-warn" style="margin-top:3px">Duplikat</span>` : ''}
                          </td>
                          <td><textarea rows="2" data-upd-prev="${i}" data-field="indikator">${esc(r.indikator)}</textarea></td>
                          <td><button type="button" class="tp-icon-btn del" data-del-prev="${i}">✕</button></td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>
              <div class="tp-row-flex" style="justify-content:flex-end;margin-top:0.55rem">
                <button type="button" class="btn btn-sm btn-accent" id="tp-save-batch" ${toSave && !busy ? '' : 'disabled'}>Simpan (${toSave})</button>
              </div>
            ` : '';

            drawerHtml = `
              <div class="tp-drawer">
                <div class="tp-row-flex tp-between" style="margin-bottom:0.5rem">
                  <div class="tp-seg">
                    <button type="button" data-add-tab="single">Satuan</button>
                    <button type="button" class="active" data-add-tab="paste">Paste / CSV</button>
                  </div>
                  <div class="tp-row-flex">
                    <button type="button" class="btn btn-sm btn-secondary" id="tp-sample">Contoh</button>
                    <label class="tp-file-lbl">📂 CSV<input type="file" id="tp-csv-file" accept=".csv,.txt,.tsv" hidden /></label>
                    <button type="button" class="tp-icon-btn" id="tp-close-add">✕</button>
                  </div>
                </div>
                <textarea id="tp-paste-box" rows="3" placeholder="TP | Indikator (dari Excel / Sheets / Word)" style="margin-bottom:0.45rem">${esc(pasteText)}</textarea>
                <div class="tp-row-flex">
                  <button type="button" class="btn btn-sm btn-primary" id="tp-parse-btn">Pratinjau</button>
                  <button type="button" class="btn btn-sm btn-secondary" id="tp-add-empty">+ Baris</button>
                </div>
                ${prevTableHtml}
              </div>
            `;
          }
        }

        bodyHtml = `
          <div class="tp-materi-body">
            ${tpItemsHtml}
            ${!selectMode ? (drawerHtml || `<div style="margin-top:0.4rem"><button type="button" class="btn btn-sm btn-secondary" data-open-add="${esc(g.key)}">+ TP</button></div>`) : ''}
          </div>
        `;
      }

      return `
        <div class="tp-materi-card ${mChecked && selectMode ? 'selected' : ''}" draggable="${!selectMode}" data-mcard="${esc(g.key)}">
          <div class="tp-materi-head" data-toggle-m="${esc(g.key)}">
            <div class="tp-row-flex" style="gap:0.45rem;flex-wrap:nowrap;min-width:0">
              ${selectMode
                ? `<input type="checkbox" class="tp-chk" data-chk-m="${esc(g.key)}" ${mChecked ? 'checked' : ''} />`
                : `<span class="tp-drag" data-stop title="Geser">⋮⋮</span>`
              }
              <span class="tp-materi-title">${esc(g.name)}</span>
              <span class="badge">${g.tps.length} TP</span>
            </div>
            ${selectMode ? '' : `
              <div class="tp-row-flex" style="gap:0.2rem;flex-wrap:nowrap" data-stop>
                <button type="button" class="btn btn-secondary tp-xs" data-mv-m="${esc(g.key)}" data-delta="-1" ${gIdx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-secondary tp-xs" data-mv-m="${esc(g.key)}" data-delta="1" ${gIdx === groups.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="btn btn-primary tp-xs" data-open-add="${esc(g.key)}">+ TP</button>
                <button type="button" class="tp-icon-btn del" data-del-m="${esc(g.key)}" title="Hapus">✕</button>
                <span class="muted" style="font-size:0.75rem;padding:0 3px;cursor:pointer" data-toggle-m="${esc(g.key)}">${isOpen ? '▴' : '▾'}</span>
              </div>
            `}
          </div>
          ${bodyHtml}
        </div>
      `;
    }).join('') : `<div class="empty-state">Belum ada materi.</div>`;

    container.innerHTML = `
      <div class="card" style="padding:0.65rem 0.78rem">
        <div class="tp-row-flex tp-between">
          <div class="tp-ctx-selects">
            <select id="tp-f-jenjang" aria-label="Kelas">
              <option value="7" ${filter.jenjang === '7' ? 'selected' : ''}>Kelas 7</option>
              <option value="8" ${filter.jenjang === '8' ? 'selected' : ''}>Kelas 8</option>
              <option value="9" ${filter.jenjang === '9' ? 'selected' : ''}>Kelas 9</option>
            </select>
            <select id="tp-f-sem" aria-label="Semester">
              <option value="Ganjil" ${filter.semester === 'Ganjil' ? 'selected' : ''}>Ganjil</option>
              <option value="Genap" ${filter.semester === 'Genap' ? 'selected' : ''}>Genap</option>
            </select>
            <select id="tp-f-mapel" aria-label="Mapel">
              ${curMapels.map((m) => `<option value="${esc(m)}" ${filter.mapel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="tp-row-flex">
            <span class="badge">${groups.length} Materi · ${totalTp} TP</span>
            <button type="button" class="btn btn-sm ${selectMode ? 'btn-primary' : 'btn-secondary'}" id="tp-sel-toggle" ${groups.length || selectMode ? '' : 'hidden'}>${selectMode ? 'Selesai' : 'Pilih'}</button>
          </div>
        </div>
      </div>

      <div class="card" id="tp-add-materi-card" ${selectMode ? 'hidden' : ''} style="padding:0.7rem 0.78rem">
        <div class="tp-row-flex" style="flex-wrap:nowrap">
          <input type="text" id="tp-new-materi" placeholder="Tambah materi..." style="flex:1;margin-bottom:0" />
          <button type="button" class="btn btn-primary btn-sm" id="tp-btn-add-m">+ Materi</button>
          <button type="button" class="btn btn-secondary btn-sm" id="tp-btn-bulk-m">Paste</button>
        </div>
        <div id="tp-bulk-m-box" hidden style="margin-top:0.55rem">
          <textarea id="tp-bulk-m-text" rows="3" placeholder="1 materi per baris" style="margin-bottom:0.45rem"></textarea>
          <div class="tp-row-flex tp-between">
            <button type="button" class="btn btn-sm btn-secondary" id="tp-bulk-m-sample">Contoh</button>
            <div class="tp-row-flex">
              <button type="button" class="btn btn-sm btn-secondary" id="tp-bulk-m-close">Tutup</button>
              <button type="button" class="btn btn-sm btn-accent" id="tp-bulk-m-save">Tambahkan</button>
            </div>
          </div>
        </div>
      </div>

      <div id="tp-materi-list">${cardsHtml}</div>
    `;

    renderBulkBar(groups);
    bindEvents(groups);
  }

  function bindEvents(groups) {
    // Context filters
    container.querySelector('#tp-f-jenjang').onchange = (e) => {
      filter.jenjang = e.target.value;
      selectedMateri.clear(); selectedTp.clear(); selectMode = false;
      addOpenMateri = null; previewRows = []; expandedMateri = null; draw();
    };
    container.querySelector('#tp-f-sem').onchange = (e) => {
      filter.semester = e.target.value;
      selectedMateri.clear(); selectedTp.clear(); selectMode = false;
      addOpenMateri = null; previewRows = []; expandedMateri = null; draw();
    };
    container.querySelector('#tp-f-mapel').onchange = (e) => {
      filter.mapel = e.target.value;
      selectedMateri.clear(); selectedTp.clear(); selectMode = false;
      addOpenMateri = null; previewRows = []; expandedMateri = null; draw();
    };
    container.querySelector('#tp-sel-toggle').onclick = () => {
      if (selectMode) exitSelect();
      else { selectMode = true; draw(); }
    };

    // Add single Materi
    const newMInput = container.querySelector('#tp-new-materi');
    async function doAddMateri() {
      const name = newMInput.value.trim();
      if (!name || busy) return;
      if (groups.some((g) => g.key === name.toLowerCase())) {
        toast('Materi sudah ada', 'err');
        return;
      }
      busy = true;
      try {
        const nextOrder = getContextRows().length + 1;
        const saved = await api.saveRencana({
          kelas: filter.jenjang,
          mapel: filter.mapel,
          semester: filter.semester,
          pertemuan_ke: nextOrder,
          materi: name,
          tp: '',
          indikator: '',
          status: 'belum',
        });
        allRows.push(saved);
        expandedMateri = name.toLowerCase();
        toast('Materi ditambahkan', 'ok');
      } catch (err) {
        toast('Gagal menambah: ' + err.message, 'err');
      } finally {
        busy = false;
        draw();
      }
    }
    container.querySelector('#tp-btn-add-m').onclick = doAddMateri;
    newMInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAddMateri(); } });

    // Bulk paste Materi
    const bulkBox = container.querySelector('#tp-bulk-m-box');
    const bulkTxt = container.querySelector('#tp-bulk-m-text');
    container.querySelector('#tp-btn-bulk-m').onclick = () => {
      bulkBox.hidden = !bulkBox.hidden;
      if (!bulkBox.hidden) bulkTxt.focus();
    };
    container.querySelector('#tp-bulk-m-close').onclick = () => { bulkBox.hidden = true; };
    container.querySelector('#tp-bulk-m-sample').onclick = () => {
      bulkTxt.value = 'Bilangan Bulat\nPecahan\nPersamaan Linear\nPerbandingan';
    };
    container.querySelector('#tp-bulk-m-save').onclick = async () => {
      if (busy) return;
      const existing = new Set(groups.map((g) => g.key));
      let nextOrder = getContextRows().length;
      const toAdd = [];
      bulkTxt.value.split('\n').forEach((line) => {
        const name = line.trim();
        if (!name || existing.has(name.toLowerCase())) return;
        existing.add(name.toLowerCase());
        toAdd.push({
          kelas: filter.jenjang,
          mapel: filter.mapel,
          semester: filter.semester,
          pertemuan_ke: ++nextOrder,
          materi: name,
          tp: '',
          indikator: '',
          status: 'belum',
        });
      });
      if (!toAdd.length) { toast('Tidak ada materi baru'); return; }
      busy = true;
      try {
        const saved = await saveBatchFallback(toAdd);
        allRows.push(...saved);
        expandedMateri = toAdd[toAdd.length - 1].materi.toLowerCase();
        bulkBox.hidden = true;
        toast(`${saved.length} materi ditambahkan`, 'ok');
      } catch (err) {
        toast('Gagal menyimpan: ' + err.message, 'err');
      } finally {
        busy = false;
        draw();
      }
    };

    // Stop propagation helper
    container.querySelectorAll('[data-stop]').forEach((el) => {
      el.onclick = (e) => e.stopPropagation();
    });

    // Toggle Materi / Select Materi
    container.querySelectorAll('[data-toggle-m]').forEach((el) => {
      el.onclick = () => {
        const key = el.dataset.toggleM;
        if (selectMode) {
          if (selectedMateri.has(key)) selectedMateri.delete(key);
          else {
            selectedMateri.add(key);
            const g = groups.find((x) => x.key === key);
            if (g) g.tps.forEach((t) => selectedTp.delete(t.id_rencana));
          }
          draw();
          return;
        }
        expandedMateri = expandedMateri === key ? null : key;
        if (expandedMateri !== addOpenMateri) addOpenMateri = null;
        draw();
      };
    });
    container.querySelectorAll('[data-chk-m]').forEach((chk) => {
      chk.onclick = (e) => e.stopPropagation();
      chk.onchange = () => {
        const key = chk.dataset.chkM;
        if (chk.checked) {
          selectedMateri.add(key);
          const g = groups.find((x) => x.key === key);
          if (g) g.tps.forEach((t) => selectedTp.delete(t.id_rencana));
        } else {
          selectedMateri.delete(key);
        }
        draw();
      };
    });
    container.querySelectorAll('[data-chk-tp]').forEach((chk) => {
      chk.onchange = () => {
        const id = chk.dataset.chkTp;
        if (chk.checked) selectedTp.add(id);
        else selectedTp.delete(id);
        draw();
      };
    });

    // Open inline "+ TP"
    container.querySelectorAll('[data-open-add]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.openAdd;
        expandedMateri = key;
        addOpenMateri = key;
        previewRows = [];
        pasteText = '';
        draw();
        setTimeout(() => { container.querySelector('#tp-in-tp')?.focus(); }, 20);
      };
    });
    const closeAddBtn = container.querySelector('#tp-close-add');
    if (closeAddBtn) closeAddBtn.onclick = () => { addOpenMateri = null; previewRows = []; pasteText = ''; draw(); };
    container.querySelectorAll('[data-add-tab]').forEach((b) => {
      b.onclick = () => { addTab = b.dataset.addTab; draw(); };
    });

    // Move Materi ↑/↓
    container.querySelectorAll('[data-mv-m]').forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.mvM;
        const delta = Number(btn.dataset.delta);
        const idx = groups.findIndex((g) => g.key === key);
        const tIdx = idx + delta;
        if (idx === -1 || tIdx < 0 || tIdx >= groups.length) return;
        [groups[idx], groups[tIdx]] = [groups[tIdx], groups[idx]];
        await persistOrder(groups);
        toast('Urutan materi diperbarui', 'ok');
        draw();
      };
    });

    // Move TP ↑/↓
    container.querySelectorAll('[data-mv-tp]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.mvTp;
        const delta = Number(btn.dataset.delta);
        const g = groups.find((x) => x.tps.some((t) => t.id_rencana === id));
        if (!g) return;
        const idx = g.tps.findIndex((t) => t.id_rencana === id);
        const tIdx = idx + delta;
        if (idx === -1 || tIdx < 0 || tIdx >= g.tps.length) return;
        [g.tps[idx], g.tps[tIdx]] = [g.tps[tIdx], g.tps[idx]];
        g.rows = [...g.tps, ...g.placeholders];
        await persistOrder(groups);
        toast('Urutan TP diperbarui', 'ok');
        draw();
      };
    });

    // Delete single Materi
    container.querySelectorAll('[data-del-m]').forEach((btn) => {
      btn.onclick = async () => {
        const g = groups.find((x) => x.key === btn.dataset.delM);
        if (!g) return;
        const msg = g.tps.length ? `${g.tps.length} TP di dalamnya ikut terhapus.` : 'Data materi ini akan dihapus.';
        if (!await confirmDialog(`Hapus "${g.name}"?`, msg)) return;
        const ids = g.rows.map((r) => r.id_rencana);
        try {
          await deleteBatchFallback(ids);
          allRows = allRows.filter((r) => !ids.includes(r.id_rencana));
          await persistOrder(groupMateri(getContextRows()));
          if (expandedMateri === g.key) expandedMateri = null;
          if (addOpenMateri === g.key) addOpenMateri = null;
          toast('Materi dihapus', 'ok');
          draw();
        } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
      };
    });

    // Edit single TP
    container.querySelectorAll('[data-edit-tp]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.dataset.editTp;
        const item = allRows.find((r) => String(r.id_rencana) === String(id));
        if (!item) return;
        const code = computeCodeMap(groups).map.get(item.id_rencana) || 'TP';
        const wrap = document.createElement('div');
        wrap.innerHTML = `
          <form id="tp-edit-form">
            <div style="margin-bottom:0.5rem"><span class="badge tp-badge-code">${esc(code)}</span> <span class="muted" style="font-size:0.76rem">${esc(item.materi || '')}</span></div>
            <label for="tp-ed-text">Tujuan Pembelajaran (TP)</label>
            <textarea id="tp-ed-text" rows="3" required>${esc(item.tp || '')}</textarea>
            <label for="tp-ed-ind">Indikator / Keterangan (opsional)</label>
            <input type="text" id="tp-ed-ind" value="${esc(item.indikator || '')}" placeholder="Opsional" />
            <div class="dialog-actions">
              <button type="button" class="btn btn-sm btn-secondary" id="tp-ed-cancel">Batal</button>
              <button type="submit" class="btn btn-sm btn-primary" id="tp-ed-save">Simpan</button>
            </div>
          </form>
        `;
        wrap.querySelector('#tp-ed-cancel').onclick = () => closeDialog();
        wrap.querySelector('#tp-edit-form').onsubmit = async (ev) => {
          ev.preventDefault();
          const newTp = wrap.querySelector('#tp-ed-text').value.trim();
          const newInd = wrap.querySelector('#tp-ed-ind').value.trim();
          if (!newTp) { toast('Isi TP wajib diisi', 'err'); return; }
          const saveBtn = wrap.querySelector('#tp-ed-save');
          saveBtn.disabled = true;
          saveBtn.textContent = 'Menyimpan...';
          try {
            const payload = { ...item, tp: newTp, indikator: newInd };
            const saved = await api.saveRencana(payload);
            const idx = allRows.findIndex((r) => String(r.id_rencana) === String(id));
            if (idx >= 0) allRows[idx] = { ...allRows[idx], ...payload, ...(saved || {}) };
            closeDialog();
            toast('TP diperbarui', 'ok');
            draw();
          } catch (err) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Simpan';
            toast('Gagal menyimpan TP: ' + err.message, 'err');
          }
        };
        openDialog('Edit TP', wrap);
      };
    });

    // Delete single TP
    container.querySelectorAll('[data-del-tp]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.delTp;
        const code = computeCodeMap(groups).map.get(id) || 'TP';
        if (!await confirmDialog(`Hapus ${code}?`, 'Nomor TP lain otomatis disesuaikan.')) return;
        try {
          await api.deleteRencana(id);
          allRows = allRows.filter((r) => r.id_rencana !== id);
          await persistOrder(groupMateri(getContextRows()));
          toast(`${code} dihapus`, 'ok');
          draw();
        } catch (err) { toast('Gagal menghapus: ' + err.message, 'err'); }
      };
    });

    // Single TP submit
    const singleForm = container.querySelector('#tp-single-form');
    if (singleForm) {
      singleForm.onsubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const mode = e.submitter?.dataset?.mode || 'once';
        const g = groups.find((x) => x.key === addOpenMateri);
        if (!g) return;
        const tp = container.querySelector('#tp-in-tp').value.trim();
        const indikator = container.querySelector('#tp-in-ind').value.trim();
        if (!tp) return;
        busy = true;
        try {
          // Gunakan baris placeholder jika Materi masih kosong TP
          if (g.placeholders.length) {
            const ph = g.placeholders[0];
            const updated = await api.saveRencana({
              id_rencana: ph.id_rencana,
              kelas: ph.kelas,
              mapel: ph.mapel,
              semester: ph.semester,
              pertemuan_ke: ph.pertemuan_ke,
              materi: g.name,
              tp,
              indikator,
              status: ph.status || 'belum',
            });
            allRows = allRows.map((r) => r.id_rencana === updated.id_rencana ? updated : r);
          } else {
            const saved = await api.saveRencana({
              kelas: filter.jenjang,
              mapel: filter.mapel,
              semester: filter.semester,
              pertemuan_ke: getContextRows().length + 1,
              materi: g.name,
              tp,
              indikator,
              status: 'belum',
            });
            allRows.push(saved);
          }
          await persistOrder(groupMateri(getContextRows()));
          if (mode === 'next') {
            toast('Lanjut TP berikutnya', 'ok');
          } else {
            addOpenMateri = null;
            toast('TP disimpan', 'ok');
          }
        } catch (err) {
          toast('Gagal menyimpan: ' + err.message, 'err');
        } finally {
          busy = false;
          draw();
          if (mode === 'next') setTimeout(() => container.querySelector('#tp-in-tp')?.focus(), 20);
        }
      };
    }

    // Paste / CSV controls inside inline drawer
    const pasteBox = container.querySelector('#tp-paste-box');
    if (pasteBox) {
      pasteBox.oninput = () => { pasteText = pasteBox.value; };
      const parseNow = () => {
        const raw = String(pasteText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
        if (!raw) { toast('Teks masih kosong'); return; }
        const d = detectDelim(raw);
        previewRows = [];
        raw.split('\n').filter((l) => l.trim()).forEach((line, i) => {
          const cols = parseLine(line, d);
          if (i === 0 && /^(tp|tujuan|indikator)\b/i.test(cols[0] || '')) return;
          previewRows.push({ tp: cols[0] || '', indikator: cols[1] || '' });
        });
        toast(`${previewRows.length} baris siap`, 'ok');
        draw();
      };
      container.querySelector('#tp-parse-btn').onclick = parseNow;
      container.querySelector('#tp-sample').onclick = () => {
        pasteText = [
          'TP\tIndikator',
          'Menjelaskan konsep dasar materi.\tMenyebutkan contoh penerapan.',
          'Menyelesaikan masalah kontekstual.\tMenentukan langkah penyelesaian tepat.',
        ].join('\n');
        parseNow();
      };
      container.querySelector('#tp-csv-file').onchange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => { pasteText = String(r.result || ''); parseNow(); };
        r.readAsText(f);
        e.target.value = '';
      };
      container.querySelector('#tp-add-empty').onclick = () => {
        previewRows.push({ tp: '', indikator: '' }); draw();
      };
    }

    const chkSkip = container.querySelector('#tp-chk-skip');
    if (chkSkip) chkSkip.onchange = () => { skipDup = chkSkip.checked; draw(); };

    container.querySelectorAll('[data-upd-prev]').forEach((el) => {
      el.oninput = () => { previewRows[Number(el.dataset.updPrev)][el.dataset.field] = el.value; };
    });
    container.querySelectorAll('[data-del-prev]').forEach((btn) => {
      btn.onclick = () => { previewRows.splice(Number(btn.dataset.delPrev), 1); draw(); };
    });
    container.querySelectorAll('[data-mv-prev]').forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.mvPrev);
        const t = i + Number(btn.dataset.delta);
        if (t < 0 || t >= previewRows.length) return;
        [previewRows[i], previewRows[t]] = [previewRows[t], previewRows[i]];
        draw();
      };
    });

    const saveBatchBtn = container.querySelector('#tp-save-batch');
    if (saveBatchBtn) {
      saveBatchBtn.onclick = async () => {
        const g = groups.find((x) => x.key === addOpenMateri);
        if (!g || busy) return;
        const valid = previewRows.filter((r) => r.tp.trim() && !(skipDup && isDupTp(r.tp, g.key)));
        if (!valid.length) return;
        busy = true;
        saveBatchBtn.disabled = true;
        try {
          let seq = getContextRows().length;
          const items = valid.map((r, idx) => {
            if (idx === 0 && g.placeholders.length) {
              const ph = g.placeholders[0];
              return {
                id_rencana: ph.id_rencana,
                kelas: ph.kelas,
                mapel: ph.mapel,
                semester: ph.semester,
                pertemuan_ke: ph.pertemuan_ke,
                materi: g.name,
                tp: r.tp.trim(),
                indikator: r.indikator.trim(),
                status: ph.status || 'belum',
              };
            }
            return {
              kelas: filter.jenjang,
              mapel: filter.mapel,
              semester: filter.semester,
              pertemuan_ke: ++seq,
              materi: g.name,
              tp: r.tp.trim(),
              indikator: r.indikator.trim(),
              status: 'belum',
            };
          });
          await saveBatchFallback(items);
          await refreshAll();
          await persistOrder(groupMateri(getContextRows()));
          previewRows = [];
          pasteText = '';
          addOpenMateri = null;
          toast(`${valid.length} TP disimpan`, 'ok');
        } catch (err) {
          toast('Gagal menyimpan: ' + err.message, 'err');
        } finally {
          busy = false;
          draw();
        }
      };
    }

    // Drag-and-drop handlers (disabled in selectMode)
    if (!selectMode) {
      container.querySelectorAll('.tp-materi-card[draggable="true"]').forEach((card) => {
        const key = card.dataset.mcard;
        card.addEventListener('dragstart', (e) => {
          if (e.target.closest('.tp-item') || e.target.closest('tr[draggable="true"]') || e.target.closest('input, textarea')) return;
          dragMateriName = key;
          card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
          dragMateriName = null;
          card.classList.remove('dragging');
          container.querySelectorAll('.tp-materi-card.drag-over').forEach((x) => x.classList.remove('drag-over'));
        });
        card.addEventListener('dragover', (e) => {
          if (!dragMateriName || dragMateriName === key) return;
          e.preventDefault();
          card.classList.add('drag-over');
        });
        card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
        card.addEventListener('drop', async (e) => {
          if (!dragMateriName || dragMateriName === key) return;
          e.preventDefault();
          card.classList.remove('drag-over');
          const from = groups.findIndex((g) => g.key === dragMateriName);
          const to = groups.findIndex((g) => g.key === key);
          if (from === -1 || to === -1) return;
          const [moved] = groups.splice(from, 1);
          groups.splice(to, 0, moved);
          await persistOrder(groups);
          toast('Urutan materi diperbarui', 'ok');
          draw();
        });
      });

      container.querySelectorAll('.tp-item[draggable="true"]').forEach((item) => {
        const id = item.dataset.tpId;
        const mkey = item.dataset.mkey;
        item.addEventListener('dragstart', (e) => {
          e.stopPropagation();
          dragTpId = id;
          item.classList.add('dragging');
        });
        item.addEventListener('dragend', () => {
          dragTpId = null;
          item.classList.remove('dragging');
          container.querySelectorAll('.tp-item.drag-over').forEach((x) => x.classList.remove('drag-over'));
        });
        item.addEventListener('dragover', (e) => {
          if (!dragTpId || dragTpId === id) return;
          const g = groups.find((x) => x.key === mkey);
          if (!g || !g.tps.some((t) => t.id_rencana === dragTpId)) return;
          e.preventDefault();
          e.stopPropagation();
          item.classList.add('drag-over');
        });
        item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
        item.addEventListener('drop', async (e) => {
          if (!dragTpId || dragTpId === id) return;
          e.preventDefault();
          e.stopPropagation();
          item.classList.remove('drag-over');
          const g = groups.find((x) => x.key === mkey);
          if (!g) return;
          const from = g.tps.findIndex((t) => t.id_rencana === dragTpId);
          const to = g.tps.findIndex((t) => t.id_rencana === id);
          if (from === -1 || to === -1) return;
          const [moved] = g.tps.splice(from, 1);
          g.tps.splice(to, 0, moved);
          g.rows = [...g.tps, ...g.placeholders];
          await persistOrder(groups);
          toast('Urutan TP diperbarui', 'ok');
          draw();
        });
      });

      container.querySelectorAll('#tp-prev-body tr[draggable="true"]').forEach((tr) => {
        const idx = Number(tr.dataset.prevIdx);
        tr.addEventListener('dragstart', (e) => {
          e.stopPropagation();
          dragPrevIdx = idx;
          tr.classList.add('dragging');
        });
        tr.addEventListener('dragend', () => {
          dragPrevIdx = null;
          tr.classList.remove('dragging');
          container.querySelectorAll('#tp-prev-body tr.drag-over').forEach((x) => x.classList.remove('drag-over'));
        });
        tr.addEventListener('dragover', (e) => {
          if (dragPrevIdx === null || dragPrevIdx === idx) return;
          e.preventDefault();
          e.stopPropagation();
          tr.classList.add('drag-over');
        });
        tr.addEventListener('dragleave', () => tr.classList.remove('drag-over'));
        tr.addEventListener('drop', (e) => {
          if (dragPrevIdx === null || dragPrevIdx === idx) return;
          e.preventDefault();
          e.stopPropagation();
          tr.classList.remove('drag-over');
          const [moved] = previewRows.splice(dragPrevIdx, 1);
          previewRows.splice(idx, 0, moved);
          draw();
        });
      });
    }
  }

  // Cleanup floating bulk bar when navigating away
  const observer = new MutationObserver(() => {
    if (!document.body.contains(container) || !container.querySelector('#tp-materi-list')) {
      removeBulkBar();
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  draw();
}
