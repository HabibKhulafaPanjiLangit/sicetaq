# SICETAQ — Sistem Cerdas Taqwa

## Menjalankan

Buka `index.html` di browser. Aplikasi tidak memerlukan instalasi atau server.

Logo SICETAQ dengan latar transparan tersimpan di `assets/sicetaq-logo.png` dan digunakan pada halaman login serta header aplikasi.

## PIN admin dan akun pengguna

- PIN admin terdiri dari 6 angka dan dibuat sekali beserta konfirmasinya. Perubahan ini menaikkan `ADMIN_PIN_CONFIG_VERSION` ke versi 2, jadi admin perlu membuat PIN 6 angka baru satu kali saat membuka aplikasi setelah pembaruan; data akun, jadwal, dan presensi tetap tersimpan. Jika PIN lupa, hubungi developer untuk menaikkan versi konfigurasi di `index.html`. Tidak ada fitur buat ulang atau pemulihan PIN untuk admin.
- Kata sandi awal akun pengguna: `attaqwajateng`

Admin dapat membuat satu akun pengguna dengan peran imam, muadzin, atau keduanya. Peran kedua juga bisa ditambahkan pada akun yang sudah ada melalui **Tambah peran** tanpa membuat akun baru. Akun dengan dua peran tetap memakai satu username dan kata sandi, dan dapat dipilih untuk tugas imam maupun muadzin. Pengguna wajib mengganti kata sandi awal saat pertama masuk. Jika pengguna lupa kata sandi, admin dapat menekan **Reset sandi** di dashboard pengguna; kata sandi dikembalikan ke `attaqwajateng` dan harus diganti saat login berikutnya.

Jadwal dibuat per slot tugas: satu petugas untuk satu peran dan satu waktu salat, misalnya **Imam Isya** atau **Muadzin Maghrib**. Buat pola terpisah untuk setiap tugas/hari yang diperlukan. Jika petugas tidak dijadwalkan pada waktu salat tertentu, slot itu tidak dibuat dan hitungannya tetap 0—sistem tidak menganggapnya Alfa.

Saat membuat jadwal, admin dapat memilih **Ulangi setiap minggu pada hari yang sama**. Tanggal pertama menentukan hari kalender (Senin–Minggu); sistem membuat jadwal pada tanggal-tanggal nyata berikutnya dan memperpanjangnya otomatis saat aplikasi dibuka. Pola dapat dihentikan dari jadwal dengan menghapus pola berulang; riwayat yang sudah lewat tetap ada. Admin dan pengguna dapat memilih bulan untuk melihat jadwal.

Pengguna yang dijadwalkan dapat mengisi **Hadir** atau **Tidak hadir** pada tanggal tugas. Jika tanggal jadwal berakhir tanpa presensi, slot berubah menjadi **Alfa**; jadwal yang masih berlangsung atau belum tiba berstatus **Menunggu**. Slot backup untuk tanggal tersebut dapat diisi oleh pengguna dengan peran yang sama. Kehadiran backup dicatat atas nama petugas pengganti, bukan petugas utama yang digantikan.

Rekap bulanan menampilkan jumlah hadir per pengguna untuk masing-masing waktu salat (Imam/Muadzin Subuh, Dzuhur, Ashar, Maghrib, Isya), termasuk tugas backup, serta jadwal utama, tidak hadir, Alfa, dan menunggu. Tombol **Excel** mengunduh CSV yang dapat dibuka di Excel; tombol **PDF** membuka dialog cetak browser, lalu pilih **Simpan sebagai PDF**.

## Catatan penyimpanan

Versi ini menyimpan akun, jadwal, dan presensi di penyimpanan lokal browser (`localStorage`). Data hanya tersedia pada browser dan perangkat yang sama; ini prototipe, bukan layanan multi-perangkat atau autentikasi produksi.

PIN serta kata sandi di aplikasi browser lokal tidak memberikan perlindungan kuat terhadap orang yang memiliki akses ke berkas, browser, atau penyimpanan lokal. Ini prototipe; jangan gunakan untuk data operasional atau kata sandi nyata. Perlindungan sesungguhnya memerlukan server, autentikasi dan otorisasi sisi server, serta basis data bersama yang diamankan.
