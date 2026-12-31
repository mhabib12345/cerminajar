# CerminAjar — Jurnal Mengajar SMP (Kurikulum Merdeka)

Aplikasi web **single-teacher** untuk guru SMP di Indonesia dengan splash screen **CerminAjar** (logo cermin, buku, dan pulpen) dan **kunci PIN model rotary dial telepon jadul**.

## Struktur Folder
- `index.html` — Kerangka aplikasi (splash screen, rotary dial PIN, bottom nav 4 tab mobile, sidebar desktop).
- `assets/style.css` — Tema kustom (warna dasar, aksen, font), dark mode, grid jadwal, `@media print`.
- `assets/api.js` — Wrapper fetch `/api`, validasi foto ≤ 10 MB + kompresi Canvas API → Base64, unduh CSV UTF-8 BOM (`;`).
- `assets/app.js` — Splash transition, rotary-dial PIN engine, router, drawer/modal `<dialog>`, toast.
- `assets/pages/` — Modul `dashboard.js`, `jurnal.js`, `jadwal.js`, `rencana.js`, `rekap.js`, `pengaturan.js`.
- `functions/api/[[path]].js` — Proxy Cloudflare Pages Function menuju URL GAS `/exec`.
- `gas/Code.gs` — Backend Google Apps Script (7 sheet).

## 1. Setup Google Sheets & Drive
1. Buat 1 Google Spreadsheet baru dan catat `SHEET_ID` (bagian antara `/d/` dan `/edit` pada URL).
2. Buat 1 folder Google Drive bernama `JurnalFoto` dan catat `DRIVE_FOLDER_ID` (bagian setelah `/folders/` pada URL).
3. Buka **Extensions > Apps Script**, salin seluruh isi `gas/Code.gs`.
4. Di **Project Settings > Script Properties**, tambahkan:
   - `SHEET_ID`
   - `DRIVE_FOLDER_ID`
5. Kembali ke editor, pilih fungsi **`setupSheets`** di dropdown lalu klik **Run** (otomatis membuat 7 tab: `Jurnal`, `Jadwal`, `Siswa`, `Rencana`, `Template`, `PengaturanJam`, `KegiatanKustom`).

## 2. Deploy GAS Web App
1. Klik **Deploy > New deployment > Web app**.
2. Atur **Execute as: Me** dan **Who has access: Anyone**.
3. Salin URL `/exec` hasil deploy.

## 3. Deploy ke GitHub & Cloudflare Pages
1. Upload isi folder ini langsung ke root repositori GitHub.
2. Di Cloudflare Dashboard: **Workers & Pages > Create > Pages > Connect to Git**.
3. Build settings: **Framework preset:** `None`, **Build command:** *(kosong)*, **Output directory:** `/`.
4. Tambahkan Environment Variable **`GAS_URL`** = URL `/exec` GAS Anda.
5. Lakukan **Retry deployment** agar `GAS_URL` aktif.

> **PIN Login default:** `1234` (dapat diubah kapan saja di menu **Pengaturan & Jam** → disimpan di sheet `PengaturanJam`).

## 4. Import CSV Siswa & Rencana
- Mendukung delimiter **`;`** (Excel lokal Indonesia) maupun **`,`**, encoding UTF-8.
- Kolom CSV Siswa: `NIS;Nama;Kelas`
- Kolom CSV Rencana: `kelas;mapel;semester;pertemuan_ke;materi;tp;indikator`

## 5. Uji API dengan `curl`
```bash
curl "https://<proyek>.pages.dev/api?action=dashboardSummary"
curl "https://<proyek>.pages.dev/api?action=listJurnal&kelas=VII-A"
curl "https://<proyek>.pages.dev/api?action=getPengaturan"
```
