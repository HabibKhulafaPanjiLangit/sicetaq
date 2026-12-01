# SICETAQ — Sistem Cerdas Taqwa

SICETAQ mengelola akun imam dan muadzin, jadwal per waktu salat, presensi, rekap bulanan, serta ekspor CSV/PDF. Aplikasi menggunakan halaman statis, Vercel Functions sebagai API, dan Neon Postgres sebagai database bersama.

## Persiapan Neon otomatis

Untuk jalur otomatis, cukup buat proyek Neon lalu salin pooled connection string role `neondb_owner`. API akan membuat tabel dan index yang diperlukan saat pertama kali dipanggil; tidak perlu menyalin SQL ke Neon.

Simpan connection string hanya sebagai environment variable `DATABASE_URL` pada Vercel atau file `.env.local` yang tidak di-commit. `DATABASE_URL` dipakai server-side dan tidak dikirim ke browser.

**Trade-off keamanan:** `neondb_owner` memiliki hak luas. Ini paling mudah untuk setup otomatis, tetapi jika kredensial Vercel bocor dampaknya lebih besar. Untuk produksi yang lebih aman, gunakan role terbatas `sicetaq_app`: jalankan `db/schema.sql`, buat role lewat `db/create-app-role.sql` (bukan tombol **Add role**), atur password role di Neon, lalu jalankan `db/grants.sql`. Gunakan pooled connection string role tersebut.

Jika connection string owner pernah dibagikan di chat atau tempat lain, reset/rotasi password Neon terlebih dahulu dan gunakan connection string baru. Bootstrap otomatis hanya membuat tabel/index yang belum ada; perubahan skema di masa depan tetap memerlukan migrasi.

## Menjalankan lokal

Perlu Node.js 20 atau lebih baru dan Vercel CLI.

1. Jalankan `npm install`.
2. Buat `.env.local` di root proyek dengan:

   ```text
   DATABASE_URL=postgresql://...
   SICETAQ_SETUP_TOKEN=<rahasia-acak-minimal-32-karakter>
   ```

3. Jalankan `npm run dev`, lalu buka alamat lokal yang ditampilkan Vercel CLI.

Jangan masukkan nilai asli ke GitHub, kode frontend, atau pesan/chat. `DATABASE_URL` hanya dibaca oleh API server-side. Buat token aktivasi yang acak, misalnya dengan `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.

## Deploy ke Vercel

1. Import repository SICETAQ dari GitHub ke Vercel.
2. Pilih preset **Other** tanpa build command; aplikasi memakai `index.html` di root dan Vercel Functions di folder `api`.
3. Pada **Project Settings → Environment Variables**, tambahkan `DATABASE_URL` dan `SICETAQ_SETUP_TOKEN` untuk environment yang digunakan.
4. Deploy. Setelah deploy selesai, buka URL produksi. Pada kunjungan pertama, masukkan token aktivasi, lalu buat dan konfirmasi PIN admin 6 angka.
5. Setelah PIN admin berhasil dibuat, hapus `SICETAQ_SETUP_TOKEN` dari environment Vercel dan deploy ulang. Untuk reset PIN oleh developer, naikkan `ADMIN_PIN_CONFIG_VERSION` di `lib/server.js`, buat token aktivasi baru di Vercel, deploy, lalu admin melakukan setup PIN kembali.

API membuat schema secara otomatis pada permintaan pertama. `SICETAQ_SETUP_TOKEN` tetap diperlukan untuk mencegah pengunjung lain mengambil alih setup admin pertama kali. Setelah membuat atau mengubah environment variable di Vercel, lakukan redeploy agar Function memakai nilainya.

## Akun dan keamanan

- Admin membuat akun pengguna dengan peran imam, muadzin, atau keduanya. Satu akun dapat memegang dua peran.
- Kata sandi awal akun pengguna tetap `attaqwajateng` sesuai perilaku yang diminta; pengguna wajib menggantinya saat masuk pertama kali. Karena kata sandi awal ini sama dan diketahui, jangan gunakan untuk data operasional penting sebelum menggantinya dengan mekanisme kata sandi sementara yang unik.
- Kata sandi pengguna dan PIN admin di-hash di server dengan scrypt. API membatasi percobaan login; sesi disimpan server-side dan browser hanya menerima cookie `HttpOnly`, `SameSite=Strict`, serta `Secure` pada produksi.
- Endpoint API memeriksa autentikasi dan peran di server. Koneksi database tidak pernah dikirim ke browser.
- PIN admin tidak memiliki pemulihan mandiri. Jika lupa, developer menaikkan versi konfigurasi seperti dijelaskan di atas.
- Batasi environment variable ke environment Vercel yang digunakan dan buat backup berkala dari Neon. Jika ingin membatasi dampak kebocoran, gunakan role database terbatas seperti dijelaskan di atas.

## Data dari versi lokal

Data versi lama yang tersimpan di `localStorage` browser tidak otomatis dipindahkan ke Neon. Jangan menghapus data situs lama sebelum memastikan tidak ada jadwal atau presensi yang perlu disimpan. Versi ini tidak lagi memakai `localStorage` untuk autentikasi atau data aplikasi.

## Fitur jadwal dan presensi

- Jadwal dibuat per satu slot tugas, misalnya **Imam Isya** atau **Muadzin Maghrib**. Pola mingguan mengikuti hari kalender dan dijadwalkan hingga 24 bulan ke depan.
- Ringkasan menampilkan perkiraan waktu salat berdasarkan lokasi perangkat. Lokasi panel dihitung di browser dan tidak dikirim ke layanan pihak ketiga. Admin dapat mengizinkan lokasi saat membuat jadwal; jadwal salat otomatis memakai koordinat dan zona waktu admin, lalu pola mingguan menghitung ulang waktu untuk setiap tanggal. Data lokasi disimpan untuk pola mingguan baru. Saat profil perhitungan berubah, kejadian mendatang pada pola dengan lokasi tersimpan dihitung ulang hanya jika belum memiliki presensi; jadwal lampau, yang sudah diisi, dan jadwal sekali jalan tidak diubah.
- Perhitungan lokal memakai kriteria Subuh Muhammadiyah 18°, Isya 18°, mazhab Syafi'i, pembulatan ke atas, dan penyesuaian 2 menit. Muhammadiyah menetapkan sudut Subuh -18° ([sumber](https://muhammadiyah.or.id/2022/03/ketinggian-matahari-untuk-awal-waktu-subuh-itu-minus-18-derajat/)); hasil aplikasi tetap merupakan estimasi astronomi, bukan salinan persis jadwal resmi Muhammadiyah setempat. Jadwal resmi masjid tetap menjadi rujukan utama. Browser harus mengizinkan akses lokasi agar jadwal salat dapat dihitung otomatis.
- Pengguna terjadwal dapat mengisi **Hadir** atau **Tidak hadir** pada tanggal tugas. Jadwal yang lewat tanpa presensi menjadi **Alfa**.
- Pengguna dengan peran yang cocok dapat mengisi slot backup hari itu setelah petugas utama menyatakan tidak hadir atau belum mengisi; kehadiran backup tercatat atas nama pengganti.
- Rekap bulanan membedakan Imam/Muadzin untuk masing-masing waktu salat, termasuk hadir, tidak hadir, Alfa, backup, dan menunggu.
- **Excel** mengunduh CSV yang dapat dibuka di Excel. **PDF** membuka dialog cetak browser; pilih **Simpan sebagai PDF**.

## Al-Qur'an dan murojaah

- Pembaca mencakup 114 surah / 6.236 ayat. Warna tajwid pada HP memakai rentang teks asli agar sambungan huruf tetap benar; tanda waqaf dari sumber teks dibedakan warnanya dan hukum tajwid tetap tersedia sebagai label per ayat. Browser tanpa CSS Custom Highlight tetap menampilkan teks utuh serta label hukum. Anotasi warna mengikuti Quran Tajweed Engine dan belum diaudit satu per satu oleh SICETAQ terhadap rujukan resmi KFGQPC, At-Tajweed al-Muyassar; pembaca menampilkan catatan ini agar tidak dianggap sebagai sertifikasi ilmiah. Navigasi dibagi 24 ayat per halaman dan tombol berikut/sebelumnya berpindah surah saat mencapai batas surah.
- **Murojaah** menampilkan Arab dan tajwid; **Makna** menambahkan terjemahan Kementerian Agama RI; **Kultum** menampilkan terjemahan dan satu tafsir berbahasa Indonesia, Al-Mukhtasar. Tafsir tersebut merupakan satu sumber terpilih, bukan rangkuman seluruh pendapat ulama.
- Pengguna mencatat rentang ayat, tanggal, status, dan catatan singkat. Catatan pengguna hanya terlihat oleh pemilik dan admin; admin dapat melihat semua catatan dan juga mencatat murojaah untuk akun adminnya.
- Konten dibundel sebagai aset SICETAQ dan pembaca tidak memanggil layanan Quran eksternal saat dibuka. Situs tetap memerlukan koneksi untuk dimuat dan untuk menyimpan progres ke database.
- Aset serta atribusi sumber disimpan di `assets/quran/`; perbarui dengan `npm run prepare:quran` setelah meninjau sumber dan ketentuan penggunaannya. Script ini mengambil teks/tajwid dari revisi yang dipatok dan teks Indonesia dari QuranEnc. Lihat `assets/quran/SOURCES.txt`; jangan mengubah teks sumber Al-Qur'an, terjemahan, atau tafsir.

## Branding

Logo SICETAQ transparan tersimpan di `assets/sicetaq-logo.png`. Kredit developer ditampilkan pada halaman login dan footer aplikasi.
