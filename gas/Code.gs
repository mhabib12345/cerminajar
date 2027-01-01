/**
 * =====================================================================
 * CERMINAJAR — BACKEND GOOGLE APPS SCRIPT (SINGLE TEACHER SMP)
 * Kurikulum Merdeka | 7 Sheet | Tanpa Users/ProgressSiswa/Penilaian
 * =====================================================================
 *
 * Script Properties (Project Settings > Script Properties):
 *   - SHEET_ID        : ID Google Spreadsheet database
 *   - DRIVE_FOLDER_ID : ID folder Google Drive "JurnalFoto"
 */

const CONFIG = {
  TZ: 'Asia/Jakarta',
  MAX_UPLOAD_BYTES: 2 * 1024 * 1024,
  DEFAULT_TARGET_PER_MINGGU: 2,
  VALID_TP: ['ya', 'sebagian', 'belum'],
  VALID_STATUS_RENCANA: ['belum', 'sedang', 'selesai'],
  SHEETS: {
    Jurnal: [
      'id', 'tanggal', 'kelas', 'mapel', 'materi', 'tujuan', 'refleksi',
      'hadir', 'sakit', 'izin', 'alpha', 'link_foto', 'semester',
      'id_rencana', 'pertemuan_ke', 'tp_tercapai', 'daftar_absen',
    ],
    Jadwal: ['hari', 'jam_ke', 'kelas', 'mapel', 'ruang'],
    Siswa: ['NIS', 'Nama', 'Kelas'],
    Rencana: [
      'id_rencana', 'kelas', 'mapel', 'semester', 'pertemuan_ke',
      'materi', 'tp', 'indikator', 'status',
    ],
    Template: ['nama', 'materi', 'refleksi'],
    PengaturanJam: ['key', 'value'],
    KegiatanKustom: [
      'id', 'nama', 'jenis', 'hari', 'waktu_mode', 'waktu_mulai',
      'waktu_selesai', 'jam_ke', 'durasi_menit', 'warna',
      'tampil_di_grid', 'masuk_ics', 'catatan',
    ],
  },
  DEFAULT_PENGATURAN: {
    durasi_jam: '40',
    jumlah_jam: '8',
    jam_mulai: '07:00',
    istirahat: JSON.stringify([
      { setelah_jam: 3, durasi: 15, nama: 'Istirahat 1' },
      { setelah_jam: 6, durasi: 30, nama: 'Ishoma' },
    ]),
    override_hari: JSON.stringify({
      Jumat: { durasi_jam: 35, jumlah_jam: 6, jam_mulai: '07:00' },
      Sabtu: { aktif: false },
    }),
    semester_aktif: 'Ganjil 2026/2027',
    awal_semester: '2026-07-13',
    warna_dasar: '#1e3a5f',
    warna_aksen: '#2e7d5b',
    font: 'Inter',
    pin_login: '1234',
  },
};

// =====================================================================
// 1. SETUP OTOMATIS (JALANKAN SEKALI DARI EDITOR GAS)
// =====================================================================

function setupSheets() {
  const ss = getSpreadsheet_();
  Object.keys(CONFIG.SHEETS).forEach((name) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) sheet = ss.insertSheet(name);
    const headers = CONFIG.SHEETS[name];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  });

  // Seed default PengaturanJam jika kosong
  const pSheet = ss.getSheetByName('PengaturanJam');
  if (pSheet.getLastRow() < 2) {
    const rows = Object.entries(CONFIG.DEFAULT_PENGATURAN).map(([k, v]) => [k, v]);
    pSheet.getRange(2, 1, rows.length, 2).setValues(rows);
  }
  return 'Setup selesai: 7 sheet CerminAjar siap digunakan.';
}

// =====================================================================
// 2. ENTRY POINT HTTP (doGet & doPost)
// =====================================================================

function doGet(e) {
  try {
    const p = (e && e.parameter) ? e.parameter : {};
    const action = String(p.action || '').trim();
    if (!action) return err_('Parameter action wajib diisi.');

    switch (action) {
      case 'listJurnal':         return ok_(listJurnal_(p));
      case 'listJadwal':         return ok_(listJadwal_());
      case 'listSiswa':          return ok_(listSiswa_(p));
      case 'listRencana':        return ok_(listRencana_(p));
      case 'listTemplate':       return ok_(listTemplate_());
      case 'progressKelasMapel': return ok_(progressKelasMapel_(p));
      case 'progressTP':         return ok_(progressTP_(p));
      case 'pertemuanBelum':     return ok_(pertemuanBelum_(p));
      case 'dashboardSummary':   return ok_(dashboardSummary_(p));
      case 'getPengaturan':      return ok_(getPengaturan_());
      case 'listKegiatanKustom': return ok_(listKegiatanKustom_());
      case 'exportCSV':          return ok_(exportCSV_(p));
      default:
        return err_('Action GET tidak dikenal: ' + action);
    }
  } catch (err) {
    return err_(err.message || 'Terjadi kesalahan server.');
  }
}

function doPost(e) {
  try {
    const p = (e && e.parameter) ? e.parameter : {};
    const action = String(p.action || '').trim();
    if (!action) return err_('Parameter action wajib diisi.');

    let body = {};
    if (e && e.postData && e.postData.contents) {
      try {
        body = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        return err_('Body JSON tidak valid.');
      }
    }

    switch (action) {
      case 'saveJurnal':           return ok_(saveJurnal_(body));
      case 'deleteJurnal':         return ok_(deleteJurnal_(body));
      case 'saveJadwal':           return ok_(saveJadwal_(body));
      case 'saveJadwalBatch':      return ok_(saveJadwalBatch_(body));
      case 'deleteJadwal':         return ok_(deleteJadwal_(body));
      case 'saveRencana':          return ok_(saveRencana_(body));
      case 'saveRencanaBatch':     return ok_(saveRencanaBatch_(body));
      case 'reorderRencana':       return ok_(reorderRencana_(body));
      case 'deleteRencana':        return ok_(deleteRencana_(body));
      case 'deleteRencanaBatch':   return ok_(deleteRencanaBatch_(body));
      case 'copyRencanaSemester':  return ok_(copyRencanaSemester_(body));
      case 'saveTemplate':         return ok_(saveTemplate_(body));
      case 'deleteTemplate':       return ok_(deleteTemplate_(body));
      case 'importSiswa':          return ok_(importSiswa_(body));
      case 'importRencana':        return ok_(importRencana_(body));
      case 'savePengaturan':       return ok_(savePengaturan_(body));
      case 'saveKegiatanKustom':   return ok_(saveKegiatanKustom_(body));
      case 'deleteKegiatanKustom': return ok_(deleteKegiatanKustom_(body));
      case 'applyPresetKegiatan':  return ok_(applyPresetKegiatan_(body));
      case 'uploadFoto':           return ok_(uploadFoto_(body));
      default:
        return err_('Action POST tidak dikenal: ' + action);
    }
  } catch (err) {
    return err_(err.message || 'Terjadi kesalahan server.');
  }
}

// =====================================================================
// 3. JURNAL
// =====================================================================

function listJurnal_(p) {
  let rows = rowsToObjects_(getSheet_('Jurnal'));
  if (p.kelas) rows = rows.filter((r) => String(r.kelas) === String(p.kelas));
  if (p.mapel) rows = rows.filter((r) => String(r.mapel) === String(p.mapel));
  if (p.semester) rows = rows.filter((r) => String(r.semester) === String(p.semester));
  if (p.from) rows = rows.filter((r) => formatDate_(r.tanggal) >= String(p.from));
  if (p.to) rows = rows.filter((r) => formatDate_(r.tanggal) <= String(p.to));
  if (p.q) {
    const q = String(p.q).toLowerCase();
    rows = rows.filter((r) =>
      [r.materi, r.tujuan, r.refleksi, r.kelas, r.mapel].join(' ').toLowerCase().includes(q)
    );
  }
  rows.sort((a, b) => formatDate_(b.tanggal).localeCompare(formatDate_(a.tanggal)) || String(b.id).localeCompare(String(a.id)));
  return rows.map((r) => clean_(r, 'Jurnal'));
}

function saveJurnal_(body) {
  const tanggal = String(body.tanggal || '').trim();
  const kelas = String(body.kelas || '').trim();
  const mapel = String(body.mapel || '').trim();
  const materi = String(body.materi || '').trim();
  if (!tanggal || !kelas || !mapel || !materi) {
    throw new Error('Tanggal, kelas, mapel, dan materi wajib diisi.');
  }

  const tpTercapai = String(body.tp_tercapai || '').trim().toLowerCase();
  if (tpTercapai && !CONFIG.VALID_TP.includes(tpTercapai)) {
    throw new Error('tp_tercapai harus: ya, sebagian, atau belum.');
  }

  const sheet = getSheet_('Jurnal');
  const headers = CONFIG.SHEETS.Jurnal;
  const rows = rowsToObjects_(sheet);
  const isEdit = Boolean(body.id);
  const existing = isEdit ? rows.find((r) => String(r.id) === String(body.id)) : null;
  if (isEdit && !existing) throw new Error('Jurnal tidak ditemukan.');

  const idRencana = String(body.id_rencana || '').trim();
  const oldIdRencana = existing ? String(existing.id_rencana || '').trim() : '';

  // Cegah dua jurnal memakai id_rencana yang sama
  if (idRencana) {
    const dup = rows.find((r) => String(r.id_rencana).trim() === idRencana && (!isEdit || String(r.id) !== String(body.id)));
    if (dup) throw new Error('Pertemuan rencana ' + idRencana + ' sudah dijurnal pada ' + dup.id);
  }

  const record = {
    id: isEdit ? String(existing.id) : nextId_('Jurnal', 'id', 'JRN'),
    tanggal,
    kelas,
    mapel,
    materi,
    tujuan: String(body.tujuan || '').trim(),
    refleksi: String(body.refleksi || '').trim(),
    hadir: toInt_(body.hadir),
    sakit: toInt_(body.sakit),
    izin: toInt_(body.izin),
    alpha: toInt_(body.alpha),
    link_foto: isEdit && body.link_foto === undefined ? String(existing.link_foto || '') : String(body.link_foto || ''),
    semester: String(body.semester || '').trim(),
    id_rencana: idRencana,
    pertemuan_ke: body.pertemuan_ke === '' || body.pertemuan_ke == null ? '' : Number(body.pertemuan_ke),
    tp_tercapai: tpTercapai,
    daftar_absen: typeof body.daftar_absen === 'string'
      ? body.daftar_absen.trim()
      : (Array.isArray(body.daftar_absen) ? JSON.stringify(body.daftar_absen) : (isEdit ? String(existing.daftar_absen || '') : '')),
  };

  // Pastikan header daftar_absen ada di sheet Jurnal lama tanpa migrasi manual
  if (sheet.getLastColumn() < headers.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  const vals = toRow_(headers, record);
  if (isEdit) sheet.getRange(existing._row, 1, 1, headers.length).setValues([vals]);
  else sheet.appendRow(vals);

  if (oldIdRencana && oldIdRencana !== idRencana) setRencanaStatus_(oldIdRencana, 'belum');
  if (idRencana) setRencanaStatus_(idRencana, 'selesai');

  return record;
}

function deleteJurnal_(body) {
  const id = String(body.id || '').trim();
  if (!id) throw new Error('ID jurnal wajib diisi.');
  const sheet = getSheet_('Jurnal');
  const found = rowsToObjects_(sheet).find((r) => String(r.id) === id);
  if (!found) throw new Error('Jurnal tidak ditemukan.');
  const oldRen = String(found.id_rencana || '').trim();
  sheet.deleteRow(found._row);
  if (oldRen) setRencanaStatus_(oldRen, 'belum');
  return { ok: true, id };
}

// =====================================================================
// 4. JADWAL & SISWA & TEMPLATE
// =====================================================================

function listJadwal_() {
  const order = { Senin: 1, Selasa: 2, Rabu: 3, Kamis: 4, Jumat: 5, Sabtu: 6 };
  const rows = rowsToObjects_(getSheet_('Jadwal'));
  rows.sort((a, b) => (order[a.hari] || 9) - (order[b.hari] || 9) || Number(a.jam_ke || 0) - Number(b.jam_ke || 0));
  return rows.map((r) => clean_(r, 'Jadwal'));
}

function saveJadwal_(body) {
  const hari = String(body.hari || '').trim();
  const jamKe = Number(body.jam_ke);
  const kelas = String(body.kelas || '').trim();
  const mapel = String(body.mapel || '').trim();
  const ruang = String(body.ruang || '').trim();
  if (!hari || !jamKe || !kelas || !mapel) throw new Error('Hari, jam_ke, kelas, dan mapel wajib diisi.');

  const sheet = getSheet_('Jadwal');
  const headers = CONFIG.SHEETS.Jadwal;
  const rows = rowsToObjects_(sheet);
  const existing = rows.find((r) => String(r.hari) === hari && Number(r.jam_ke) === jamKe);
  const record = { hari, jam_ke: jamKe, kelas, mapel, ruang };
  const vals = toRow_(headers, record);
  if (existing) sheet.getRange(existing._row, 1, 1, headers.length).setValues([vals]);
  else sheet.appendRow(vals);
  return record;
}

function saveJadwalBatch_(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new Error('Daftar jadwal kosong.');
  const sheet = getSheet_('Jadwal');
  const headers = CONFIG.SHEETS.Jadwal;
  const rows = rowsToObjects_(sheet);
  const existingMap = {};
  rows.forEach((r) => { existingMap[String(r.hari) + '::' + Number(r.jam_ke)] = r._row; });

  const appends = [];
  const saved = [];
  items.forEach((it) => {
    const hari = String(it.hari || '').trim();
    const jamKe = Number(it.jam_ke);
    const kelas = String(it.kelas || '').trim();
    const mapel = String(it.mapel || '').trim();
    const ruang = String(it.ruang || '').trim();
    if (!hari || !jamKe || !kelas || !mapel) return;
    const record = { hari, jam_ke: jamKe, kelas, mapel, ruang };
    const vals = toRow_(headers, record);
    const key = hari + '::' + jamKe;
    if (existingMap[key]) {
      sheet.getRange(existingMap[key], 1, 1, headers.length).setValues([vals]);
    } else {
      appends.push(vals);
    }
    saved.push(record);
  });
  if (appends.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, headers.length).setValues(appends);
  }
  return { count: saved.length, items: saved };
}

function deleteJadwal_(body) {
  const hari = String(body.hari || '').trim();
  const jamKe = Number(body.jam_ke);
  const sheet = getSheet_('Jadwal');
  const found = rowsToObjects_(sheet).find((r) => String(r.hari) === hari && Number(r.jam_ke) === jamKe);
  if (!found) throw new Error('Slot jadwal tidak ditemukan.');
  sheet.deleteRow(found._row);
  return { ok: true };
}

function listSiswa_(p) {
  let rows = rowsToObjects_(getSheet_('Siswa'));
  if (p.kelas) rows = rows.filter((r) => String(r.Kelas) === String(p.kelas));
  rows.sort((a, b) => String(a.Kelas).localeCompare(String(b.Kelas)) || String(a.Nama).localeCompare(String(b.Nama)));
  return rows.map((r) => clean_(r, 'Siswa'));
}

function importSiswa_(body) {
  const csvText = String(body.csvText || '').trim();
  if (!csvText) throw new Error('CSV kosong.');
  const parsed = parseCsvAuto_(csvText);
  if (parsed.length < 2) throw new Error('CSV minimal berisi header dan 1 baris data.');
  const h = parsed[0].map((x) => x.trim().toLowerCase());
  const iNis = h.indexOf('nis'), iNama = h.indexOf('nama'), iKelas = h.indexOf('kelas');
  if (iNis === -1 || iNama === -1 || iKelas === -1) {
    throw new Error('Header CSV siswa wajib: NIS, Nama, Kelas');
  }
  const sheet = getSheet_('Siswa');
  const existing = {};
  rowsToObjects_(sheet).forEach((r) => { existing[String(r.NIS)] = r._row; });
  let added = 0, updated = 0;
  const appends = [];
  for (let i = 1; i < parsed.length; i++) {
    const row = parsed[i];
    const nis = String(row[iNis] || '').trim();
    const nama = String(row[iNama] || '').trim();
    const kelas = String(row[iKelas] || '').trim();
    if (!nis || !nama) continue;
    const cleanRow = [san_(nis), san_(nama), san_(kelas)];
    if (existing[nis]) {
      sheet.getRange(existing[nis], 1, 1, 3).setValues([cleanRow]);
      updated++;
    } else {
      appends.push(cleanRow);
      added++;
    }
  }
  if (appends.length) sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, 3).setValues(appends);
  return { added, updated, total: added + updated };
}

function listTemplate_() {
  return rowsToObjects_(getSheet_('Template')).map((r) => clean_(r, 'Template'));
}

function saveTemplate_(body) {
  const nama = String(body.nama || '').trim();
  if (!nama) throw new Error('Nama template wajib diisi.');
  const sheet = getSheet_('Template');
  const existing = rowsToObjects_(sheet).find((r) => String(r.nama).toLowerCase() === nama.toLowerCase());
  const rec = { nama, materi: String(body.materi || '').trim(), refleksi: String(body.refleksi || '').trim() };
  const vals = toRow_(CONFIG.SHEETS.Template, rec);
  if (existing) sheet.getRange(existing._row, 1, 1, 3).setValues([vals]);
  else sheet.appendRow(vals);
  return rec;
}

function deleteTemplate_(body) {
  const nama = String(body.nama || '').trim();
  const sheet = getSheet_('Template');
  const found = rowsToObjects_(sheet).find((r) => String(r.nama) === nama);
  if (!found) throw new Error('Template tidak ditemukan.');
  sheet.deleteRow(found._row);
  return { ok: true };
}

// =====================================================================
// 5. RENCANA MATERI & TP
// =====================================================================

function listRencana_(p) {
  let rows = rowsToObjects_(getSheet_('Rencana'));
  if (p.kelas) rows = rows.filter((r) => String(r.kelas) === String(p.kelas));
  if (p.mapel) rows = rows.filter((r) => String(r.mapel) === String(p.mapel));
  if (p.semester) rows = rows.filter((r) => String(r.semester) === String(p.semester));
  rows.sort((a, b) => Number(a.pertemuan_ke || 0) - Number(b.pertemuan_ke || 0));
  return rows.map((r) => clean_(r, 'Rencana'));
}

function saveRencana_(body) {
  const kelas = String(body.kelas || '').trim();
  const mapel = String(body.mapel || '').trim();
  const semester = String(body.semester || '').trim();
  const materi = String(body.materi || '').trim();
  if (!kelas || !mapel || !semester || !materi) throw new Error('Kelas, mapel, semester, dan materi wajib diisi.');

  const status = String(body.status || 'belum').toLowerCase();
  if (!CONFIG.VALID_STATUS_RENCANA.includes(status)) throw new Error('Status harus belum/sedang/selesai.');

  const sheet = getSheet_('Rencana');
  const headers = CONFIG.SHEETS.Rencana;
  const rows = rowsToObjects_(sheet);
  const isEdit = Boolean(body.id_rencana);
  const existing = isEdit ? rows.find((r) => String(r.id_rencana) === String(body.id_rencana)) : null;
  if (isEdit && !existing) throw new Error('Rencana tidak ditemukan.');

  let pKe = Number(body.pertemuan_ke);
  if (!pKe || pKe < 1) {
    const same = rows.filter((r) => r.kelas === kelas && r.mapel === mapel && r.semester === semester);
    pKe = same.reduce((m, r) => Math.max(m, Number(r.pertemuan_ke || 0)), 0) + 1;
  }

  const rec = {
    id_rencana: isEdit ? String(existing.id_rencana) : nextId_('Rencana', 'id_rencana', 'REN'),
    kelas,
    mapel,
    semester,
    pertemuan_ke: pKe,
    materi,
    tp: String(body.tp || '').trim(),
    indikator: String(body.indikator || '').trim(),
    status,
  };
  const vals = toRow_(headers, rec);
  if (isEdit) sheet.getRange(existing._row, 1, 1, headers.length).setValues([vals]);
  else sheet.appendRow(vals);
  return rec;
}

function saveRencanaBatch_(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw new Error('Daftar rencana kosong.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_('Rencana');
    const headers = CONFIG.SHEETS.Rencana;
    const rows = rowsToObjects_(sheet);
    const byId = {};
    let maxNum = 0;
    rows.forEach((r) => {
      byId[String(r.id_rencana)] = r;
      const m = String(r.id_rencana || '').match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, Number(m[1]));
    });
    const appends = [];
    const saved = [];
    items.forEach((it) => {
      const kelas = String(it.kelas || '').trim();
      const mapel = String(it.mapel || '').trim();
      const semester = String(it.semester || '').trim();
      const materi = String(it.materi || '').trim();
      if (!kelas || !mapel || !semester || !materi) return;
      const status = CONFIG.VALID_STATUS_RENCANA.includes(String(it.status || 'belum').toLowerCase())
        ? String(it.status || 'belum').toLowerCase()
        : 'belum';
      const existing = it.id_rencana ? byId[String(it.id_rencana)] : null;
      const id = existing ? String(existing.id_rencana) : ('REN-' + String(++maxNum).padStart(4, '0'));
      const rec = {
        id_rencana: id,
        kelas,
        mapel,
        semester,
        pertemuan_ke: Number(it.pertemuan_ke) > 0 ? Number(it.pertemuan_ke) : 1,
        materi,
        tp: String(it.tp || '').trim(),
        indikator: String(it.indikator || '').trim(),
        status,
      };
      const vals = toRow_(headers, rec);
      if (existing) sheet.getRange(existing._row, 1, 1, headers.length).setValues([vals]);
      else appends.push(vals);
      saved.push(rec);
    });
    if (appends.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, appends.length, headers.length).setValues(appends);
    }
    return { count: saved.length, items: saved };
  } finally {
    lock.releaseLock();
  }
}

function reorderRencana_(body) {
  const order = Array.isArray(body.order) ? body.order : [];
  if (!order.length) return { count: 0 };
  const sheet = getSheet_('Rencana');
  const headers = CONFIG.SHEETS.Rencana;
  const colIdx = headers.indexOf('pertemuan_ke') + 1;
  const rows = rowsToObjects_(sheet);
  const byId = {};
  rows.forEach((r) => { byId[String(r.id_rencana)] = r._row; });
  let count = 0;
  order.forEach((it) => {
    const rowNum = byId[String(it.id_rencana)];
    if (!rowNum) return;
    sheet.getRange(rowNum, colIdx).setValue(Number(it.pertemuan_ke) || count + 1);
    count++;
  });
  return { count };
}

function deleteRencana_(body) {
  const id = String(body.id_rencana || '').trim();
  const sheet = getSheet_('Rencana');
  const found = rowsToObjects_(sheet).find((r) => String(r.id_rencana) === id);
  if (!found) throw new Error('Rencana tidak ditemukan.');
  sheet.deleteRow(found._row);
  return { ok: true, id_rencana: id };
}

function deleteRencanaBatch_(body) {
  const ids = Array.isArray(body.ids) ? body.ids.map((x) => String(x || '').trim()).filter(Boolean) : [];
  if (!ids.length) return { deleted: 0 };
  const idSet = {};
  ids.forEach((id) => { idSet[id] = true; });
  const sheet = getSheet_('Rencana');
  const matches = rowsToObjects_(sheet)
    .filter((r) => idSet[String(r.id_rencana)])
    .sort((a, b) => b._row - a._row);
  matches.forEach((r) => sheet.deleteRow(r._row));
  return { deleted: matches.length };
}

function importRencana_(body) {
  const csvText = String(body.csvText || '').trim();
  const defSem = String(body.semester || 'Ganjil 2026/2027').trim();
  if (!csvText) throw new Error('CSV rencana kosong.');
  const parsed = parseCsvAuto_(csvText);
  if (parsed.length < 2) throw new Error('CSV minimal berisi header dan 1 baris.');
  const h = parsed[0].map((x) => x.trim().toLowerCase());
  const i = (k) => h.indexOf(k);
  if (i('kelas') === -1 || i('mapel') === -1 || i('materi') === -1) {
    throw new Error('Header wajib: kelas, mapel, materi (opsional: semester, pertemuan_ke, tp, indikator).');
  }
  let added = 0;
  for (let r = 1; r < parsed.length; r++) {
    const row = parsed[r];
    if (!row[i('kelas')] || !row[i('mapel')] || !row[i('materi')]) continue;
    saveRencana_({
      kelas: row[i('kelas')],
      mapel: row[i('mapel')],
      semester: i('semester') !== -1 ? (row[i('semester')] || defSem) : defSem,
      pertemuan_ke: i('pertemuan_ke') !== -1 ? row[i('pertemuan_ke')] : '',
      materi: row[i('materi')],
      tp: i('tp') !== -1 ? row[i('tp')] : '',
      indikator: i('indikator') !== -1 ? row[i('indikator')] : '',
      status: 'belum',
    });
    added++;
  }
  return { added };
}

function copyRencanaSemester_(body) {
  const from = String(body.fromSemester || '').trim();
  const to = String(body.toSemester || '').trim();
  if (!from || !to || from === to) throw new Error('Semester asal dan tujuan tidak valid.');
  const src = listRencana_({ semester: from, kelas: body.kelas || '', mapel: body.mapel || '' });
  src.forEach((r) => saveRencana_({ ...r, id_rencana: '', semester: to, status: 'belum' }));
  return { copied: src.length };
}

// =====================================================================
// 6. PROGRESS & DASHBOARD
// =====================================================================

function dashboardSummary_(p) {
  const bulan = String(p.bulan || todayWib_().slice(0, 7));
  const sem = String(p.semester || '');
  const jAll = listJurnal_({ semester: sem });
  const jBulan = jAll.filter((j) => formatDate_(j.tanggal).startsWith(bulan));
  const perMapel = {}, perKelas = {}, tanggalSet = new Set();
  jBulan.forEach((j) => {
    perMapel[j.mapel] = (perMapel[j.mapel] || 0) + 1;
    perKelas[j.kelas] = (perKelas[j.kelas] || 0) + 1;
    tanggalSet.add(formatDate_(j.tanggal));
  });
  const rencana = listRencana_({ semester: sem });
  const selesai = rencana.filter((r) => r.status === 'selesai').length;
  return {
    bulan,
    total_jurnal_bulan: jBulan.length,
    total_jurnal_semester: jAll.length,
    per_mapel: perMapel,
    per_kelas: perKelas,
    tanggal_terjurnal: Array.from(tanggalSet).sort(),
    rencana_total: rencana.length,
    rencana_selesai: selesai,
    rencana_persen: rencana.length ? Math.round((selesai / rencana.length) * 100) : 0,
  };
}

function progressKelasMapel_(p) {
  const rencana = listRencana_(p);
  const g = {};
  rencana.forEach((r) => {
    const key = r.kelas + '||' + r.mapel;
    if (!g[key]) g[key] = { kelas: r.kelas, mapel: r.mapel, total: 0, selesai: 0 };
    g[key].total++;
    if (r.status === 'selesai') g[key].selesai++;
  });
  return Object.values(g).map((x) => ({
    ...x,
    belum: x.total - x.selesai,
    persen: x.total ? Math.round((x.selesai / x.total) * 100) : 0,
  }));
}

function progressTP_(p) {
  const rencana = listRencana_(p);
  const jurnal = listJurnal_(p);
  const jMap = {};
  jurnal.forEach((j) => { if (j.id_rencana) jMap[j.id_rencana] = j; });
  let ya = 0, sebagian = 0, belum = 0, belum_dijurnal = 0;
  const detail = rencana.map((r) => {
    const j = jMap[r.id_rencana];
    const tp_tercapai = j ? (j.tp_tercapai || 'belum') : 'belum_dijurnal';
    if (tp_tercapai === 'ya') ya++;
    else if (tp_tercapai === 'sebagian') sebagian++;
    else if (tp_tercapai === 'belum') belum++;
    else belum_dijurnal++;
    return { ...r, tp_tercapai, tanggal_jurnal: j ? formatDate_(j.tanggal) : '' };
  });
  const total = rencana.length;
  return { total, ya, sebagian, belum, belum_dijurnal, persen_tercapai: total ? Math.round((ya / total) * 100) : 0, detail };
}

function pertemuanBelum_(p) {
  return listRencana_(p).filter((r) => r.status !== 'selesai');
}

// =====================================================================
// 7. PENGATURAN JAM & KEGIATAN KUSTOM (K)
// =====================================================================

function formatTime_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return Utilities.formatDate(v, CONFIG.TZ, 'HH:mm');
  }
  const s = String(v).trim();
  const hm = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (hm) return hm[1].padStart(2, '0') + ':' + hm[2];
  const anyHm = s.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (anyHm && (s.includes('1899') || s.includes('GMT') || s.includes('T'))) {
    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) return Utilities.formatDate(parsed, CONFIG.TZ, 'HH:mm');
  }
  return s;
}

function getPengaturan_() {
  const out = { ...CONFIG.DEFAULT_PENGATURAN };
  rowsToObjects_(getSheet_('PengaturanJam')).forEach((r) => {
    if (!r.key) return;
    const k = String(r.key);
    let val = r.value === undefined || r.value === null ? '' : r.value;
    if (k === 'jam_mulai' || k.startsWith('waktu_')) val = formatTime_(val);
    else val = String(val);
    out[k] = val;
  });
  return out;
}

function savePengaturan_(body) {
  const sheet = getSheet_('PengaturanJam');
  const existing = {};
  rowsToObjects_(sheet).forEach((r) => { existing[String(r.key)] = r._row; });
  Object.entries(body).forEach(([k, v]) => {
    let val = v === null || v === undefined ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    if ((k === 'jam_mulai' || k.startsWith('waktu_')) && val) val = formatTime_(val);
    const isTimeText = /^([01]?\d|2[0-3]):[0-5]\d$/.test(val);
    if (existing[k]) {
      const cell = sheet.getRange(existing[k], 2);
      if (isTimeText) cell.setNumberFormat('@');
      cell.setValue(isTimeText ? "'" + val : val);
    } else {
      sheet.appendRow([k, isTimeText ? "'" + val : val]);
      if (isTimeText) sheet.getRange(sheet.getLastRow(), 2).setNumberFormat('@');
    }
  });
  return getPengaturan_();
}

function listKegiatanKustom_() {
  return rowsToObjects_(getSheet_('KegiatanKustom')).map((r) => clean_(r, 'KegiatanKustom'));
}

function saveKegiatanKustom_(body) {
  const nama = String(body.nama || '').trim();
  const jenis = String(body.jenis || 'blokir').trim();
  const hari = String(body.hari || 'Senin').trim();
  if (!nama) throw new Error('Nama kegiatan wajib diisi.');
  if (!['blokir', 'sisipan'].includes(jenis)) throw new Error('Jenis harus blokir atau sisipan.');

  const sheet = getSheet_('KegiatanKustom');
  const headers = CONFIG.SHEETS.KegiatanKustom;
  const rows = rowsToObjects_(sheet);
  const isEdit = Boolean(body.id);
  const existing = isEdit ? rows.find((r) => String(r.id) === String(body.id)) : null;

  const rec = {
    id: isEdit && existing ? String(existing.id) : nextId_('KegiatanKustom', 'id', 'KGT'),
    nama,
    jenis,
    hari,
    waktu_mode: String(body.waktu_mode || 'range'),
    waktu_mulai: String(body.waktu_mulai || ''),
    waktu_selesai: String(body.waktu_selesai || ''),
    jam_ke: String(body.jam_ke || ''),
    durasi_menit: toInt_(body.durasi_menit),
    warna: String(body.warna || '#e5a93c'),
    tampil_di_grid: body.tampil_di_grid === false || String(body.tampil_di_grid) === 'false' ? 'false' : 'true',
    masuk_ics: body.masuk_ics === false || String(body.masuk_ics) === 'false' ? 'false' : 'true',
    catatan: String(body.catatan || '').trim(),
  };
  const vals = toRow_(headers, rec);
  if (isEdit && existing) sheet.getRange(existing._row, 1, 1, headers.length).setValues([vals]);
  else sheet.appendRow(vals);
  return rec;
}

function deleteKegiatanKustom_(body) {
  const id = String(body.id || '').trim();
  const sheet = getSheet_('KegiatanKustom');
  const found = rowsToObjects_(sheet).find((r) => String(r.id) === id);
  if (!found) throw new Error('Kegiatan kustom tidak ditemukan.');
  sheet.deleteRow(found._row);
  return { ok: true, id };
}

function applyPresetKegiatan_(body) {
  const presets = {
    upacara: { nama: 'Upacara Bendera', jenis: 'blokir', hari: 'Senin', waktu_mode: 'before_jam', jam_ke: 1, durasi_menit: 40, warna: '#c0392b', catatan: 'Upacara rutin Senin' },
    literasi: { nama: 'Literasi Pagi', jenis: 'sisipan', hari: 'Selasa,Rabu,Kamis', waktu_mode: 'before_jam', jam_ke: 1, durasi_menit: 15, warna: '#2e7d5b', catatan: 'Membaca 15 menit' },
    jumat_pagi: { nama: 'Kegiatan Jumat Pagi', jenis: 'blokir', hari: 'Jumat', waktu_mode: 'before_jam', jam_ke: 1, durasi_menit: 45, warna: '#e5a93c', catatan: 'Senam / Pembiasaan / Keputrian' },
    mbg: { nama: 'MBG (Makan Bergizi Gratis)', jenis: 'sisipan', hari: 'Senin,Selasa,Rabu,Kamis,Jumat', waktu_mode: 'after_jam', jam_ke: 4, durasi_menit: 20, warna: '#2b6cb0', catatan: 'Distribusi MBG' },
    ishoma: { nama: 'Sholat Dzuhur / Ishoma', jenis: 'sisipan', hari: 'Senin,Selasa,Rabu,Kamis', waktu_mode: 'after_jam', jam_ke: 6, durasi_menit: 30, warna: '#6b46c1', catatan: 'Ishoma' },
  };
  const key = String(body.preset || '').trim();
  const tpl = presets[key];
  if (!tpl) throw new Error('Preset tidak dikenal: ' + key);
  return saveKegiatanKustom_(tpl);
}

// =====================================================================
// 8. UPLOAD FOTO & EXPORT CSV
// =====================================================================

function uploadFoto_(body) {
  const idJurnal = String(body.id_jurnal || '').trim();
  const mimeType = String(body.mimeType || 'image/jpeg').trim();
  let base64Data = String(body.base64Data || '').trim();
  if (!idJurnal || !base64Data) throw new Error('id_jurnal dan base64Data wajib diisi.');
  if (base64Data.startsWith('data:') && base64Data.includes(',')) {
    base64Data = base64Data.split(',')[1];
  }
  const bytes = Utilities.base64Decode(base64Data);
  if (bytes.length > CONFIG.MAX_UPLOAD_BYTES) throw new Error('Ukuran foto hasil kompresi > 2 MB.');

  const sheet = getSheet_('Jurnal');
  const headers = CONFIG.SHEETS.Jurnal;
  const found = rowsToObjects_(sheet).find((r) => String(r.id) === idJurnal);
  if (!found) throw new Error('Jurnal tidak ditemukan.');

  const folder = DriveApp.getFolderById(getProp_('DRIVE_FOLDER_ID', true));
  const file = folder.createFile(Utilities.newBlob(bytes, mimeType, idJurnal + '_' + Date.now() + '.jpg'));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const fileId = file.getId();
  const viewUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1000';

  sheet.getRange(found._row, headers.indexOf('link_foto') + 1).setValue(viewUrl);
  return { fileId, viewUrl, fileUrl: file.getUrl() };
}

function exportCSV_(p) {
  const type = String(p.type || 'jurnal').toLowerCase();
  if (type === 'rekap_tp') {
    const res = progressTP_(p);
    const h = ['id_rencana', 'kelas', 'mapel', 'pertemuan_ke', 'materi', 'tp', 'status', 'tp_tercapai', 'tanggal_jurnal'];
    return { filename: 'rekap_tp_' + todayWib_() + '.csv', csvText: toCsv_(h, res.detail, ';') };
  }
  const rows = listJurnal_(p);
  return { filename: 'jurnal_cerminajar_' + todayWib_() + '.csv', csvText: toCsv_(CONFIG.SHEETS.Jurnal, rows, ';') };
}

// =====================================================================
// 9. HELPER
// =====================================================================

function getProp_(k, req) {
  const v = PropertiesService.getScriptProperties().getProperty(k);
  if (req && !v) throw new Error('Script Property "' + k + '" belum diatur.');
  return v || '';
}
var _ssMemo_ = null;
var _sheetMemo_ = {};
function getSpreadsheet_() {
  if (_ssMemo_) return _ssMemo_;
  const id = getProp_('SHEET_ID', false);
  _ssMemo_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  return _ssMemo_;
}
function getSheet_(name) {
  if (_sheetMemo_[name]) return _sheetMemo_[name];
  const s = getSpreadsheet_().getSheetByName(name);
  if (!s) throw new Error('Sheet "' + name + '" tidak ditemukan. Jalankan setupSheets() dulu.');
  _sheetMemo_[name] = s;
  return s;
}
function rowsToObjects_(sheet) {
  const lr = sheet.getLastRow(), lc = sheet.getLastColumn();
  if (lr < 2 || lc < 1) return [];
  const vals = sheet.getRange(1, 1, lr, lc).getValues();
  const h = vals[0].map((x) => String(x).trim());
  const out = [];
  for (let r = 1; r < vals.length; r++) {
    const obj = { _row: r + 1 };
    let empty = true;
    for (let c = 0; c < h.length; c++) {
      let v = vals[r][c];
      if (v !== '' && v !== null) empty = false;
      if (h[c] === 'tanggal') v = formatDate_(v);
      else if (h[c] === 'waktu_mulai' || h[c] === 'waktu_selesai') v = formatTime_(v);
      else if (typeof v === 'string' && v.startsWith("'") && /^[=+\-@]/.test(v.slice(1))) v = v.slice(1);
      obj[h[c]] = v;
    }
    if (!empty) out.push(obj);
  }
  return out;
}
function toRow_(headers, obj) {
  return headers.map((h) => {
    const v = obj[h] === undefined || obj[h] === null ? '' : obj[h];
    return typeof v === 'string' ? san_(v) : v;
  });
}
function clean_(row, sheetName) {
  const o = {};
  CONFIG.SHEETS[sheetName].forEach((h) => { o[h] = row[h] === undefined ? '' : row[h]; });
  return o;
}
function san_(v) {
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}
function nextId_(sheetName, idCol, prefix) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const max = rowsToObjects_(getSheet_(sheetName)).reduce((m, r) => {
      const m2 = String(r[idCol] || '').match(/(\d+)$/);
      return Math.max(m, m2 ? Number(m2[1]) : 0);
    }, 0);
    return prefix + '-' + String(max + 1).padStart(4, '0');
  } finally {
    lock.releaseLock();
  }
}
function setRencanaStatus_(idRencana, status) {
  const sheet = getSheet_('Rencana');
  const h = CONFIG.SHEETS.Rencana;
  const f = rowsToObjects_(sheet).find((r) => String(r.id_rencana) === idRencana);
  if (f) sheet.getRange(f._row, h.indexOf('status') + 1).setValue(status);
}
function parseCsvAuto_(text) {
  const c = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const fl = c.split('\n')[0] || '';
  const d = fl.split(';').length > fl.split(',').length ? ';' : ',';
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < c.length; i++) {
    const ch = c[i], nx = c[i + 1];
    if (q) {
      if (ch === '"' && nx === '"') { field += '"'; i++; }
      else if (ch === '"') q = false;
      else field += ch;
    } else {
      if (ch === '"') q = true;
      else if (ch === d) { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += ch;
    }
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}
function toCsv_(headers, objs, delim) {
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return s.includes('"') || s.includes(delim) || s.includes('\n') ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [headers.map(esc).join(delim)].concat(objs.map((o) => headers.map((h) => esc(o[h])).join(delim))).join('\n');
}
function toInt_(v) { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; }
function todayWib_() { return Utilities.formatDate(new Date(), CONFIG.TZ, 'yyyy-MM-dd'); }
function formatDate_(v) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, CONFIG.TZ, 'yyyy-MM-dd');
  const s = String(v).trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}
function ok_(data) { return ContentService.createTextOutput(JSON.stringify({ status: 'ok', data })).setMimeType(ContentService.MimeType.JSON); }
function err_(message) { return ContentService.createTextOutput(JSON.stringify({ status: 'err', message: String(message) })).setMimeType(ContentService.MimeType.JSON); }
