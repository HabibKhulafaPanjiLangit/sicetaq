# SICETAQ — Sistem Cerdas Taqwa

SICETAQ mengelola akun imam dan muadzin, jadwal per waktu salat, presensi, rekap bulanan, serta ekspor CSV/PDF. Aplikasi menggunakan halaman statis, Vercel Functions sebagai API, dan Neon Postgres sebagai database bersama.

## Persiapan Neon

1. Buat proyek Neon dan database Postgres.
2. Buka **SQL Editor** Neon, jalankan seluruh isi `db/schema.sql` satu kali.
3. Di SQL Editor, jalankan `db/create-app-role.sql` sebagai pemilik database. Ini membuat role SQL terbatas; jangan buat `sicetaq_app` lewat tombol **Add role**, karena role dari Console dapat memperoleh hak admin Neon.
4. Di pengelolaan roles Neon, atur/reset password untuk `sicetaq_app` dan simpan dengan aman. Kembali ke SQL Editor dan jalankan `db/grants.sql` sebagai pemilik database.
5. Di **Connect** Neon, pilih branch, database, role `sicetaq_app`, dan pooled connection. Simpan connection string hanya sebagai environment variable `DATABASE_URL` pada Vercel atau file lokal yang tidak di-commit. Jangan gunakan connection string pemilik database untuk API produksi.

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

Jalankan `db/schema.sql` di Neon sebelum membuka aplikasi. Jika tidak, API akan menampilkan pesan bahwa database belum siap. Setelah membuat perubahan environment variable di Vercel, lakukan redeploy agar Function memakai nilainya.

## Akun dan keamanan

- Admin membuat akun pengguna dengan peran imam, muadzin, atau keduanya. Satu akun dapat memegang dua peran.
- Kata sandi awal akun pengguna tetap `attaqwajateng` sesuai perilaku yang diminta; pengguna wajib menggantinya saat masuk pertama kali. Karena kata sandi awal ini sama dan diketahui, jangan gunakan untuk data operasional penting sebelum menggantinya dengan mekanisme kata sandi sementara yang unik.
- Kata sandi pengguna dan PIN admin di-hash di server dengan scrypt. API membatasi percobaan login; sesi disimpan server-side dan browser hanya menerima cookie `HttpOnly`, `SameSite=Strict`, serta `Secure` pada produksi.
- Endpoint API memeriksa autentikasi dan peran di server. Koneksi database tidak pernah dikirim ke browser.
- PIN admin tidak memiliki pemulihan mandiri. Jika lupa, developer menaikkan versi konfigurasi seperti dijelaskan di atas.
- Gunakan password Neon dengan hak minimum yang diperlukan, aktifkan environment variable hanya pada environment Vercel yang sesuai, dan buat backup berkala dari Neon.

## Data dari versi lokal

Data versi lama yang tersimpan di `localStorage` browser tidak otomatis dipindahkan ke Neon. Jangan menghapus data situs lama sebelum memastikan tidak ada jadwal atau presensi yang perlu disimpan. Versi ini tidak lagi memakai `localStorage` untuk autentikasi atau data aplikasi.

## Fitur jadwal dan presensi

- Jadwal dibuat per satu slot tugas, misalnya **Imam Isya** atau **Muadzin Maghrib**. Pola mingguan mengikuti hari kalender dan dijadwalkan hingga 24 bulan ke depan.
- Pengguna terjadwal dapat mengisi **Hadir** atau **Tidak hadir** pada tanggal tugas. Jadwal yang lewat tanpa presensi menjadi **Alfa**.
- Pengguna dengan peran yang cocok dapat mengisi slot backup hari itu setelah petugas utama menyatakan tidak hadir atau belum mengisi; kehadiran backup tercatat atas nama pengganti.
- Rekap bulanan membedakan Imam/Muadzin untuk masing-masing waktu salat, termasuk hadir, tidak hadir, Alfa, backup, dan menunggu.
- **Excel** mengunduh CSV yang dapat dibuka di Excel. **PDF** membuka dialog cetak browser; pilih **Simpan sebagai PDF**.

## Branding

Logo SICETAQ transparan tersimpan di `assets/sicetaq-logo.png`. Kredit developer ditampilkan pada halaman login dan footer aplikasi.
