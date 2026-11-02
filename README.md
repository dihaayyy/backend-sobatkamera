# SobatKamera — Backend API

REST API untuk **SobatKamera**, marketplace sewa dan jual-beli kamera. Penjual membuka toko, admin memverifikasi produknya, lalu pembeli bisa menyewa (per hari) atau membeli dari toko di sekitarnya.

Frontend (Next.js): [dihaayyy/sobatkamera-app](https://github.com/dihaayyy/sobatkamera-app)

## Fitur

- **Akun & autentikasi**: registrasi dengan OTP email, login JWT, lupa password, ganti password, logout dari semua perangkat.
- **Toko penjual**: aktivasi toko, lokasi toko di peta, radius jangkauan sewa, dan halaman toko publik (`GET /stores/:slug`).
- **Produk**: CRUD oleh penjual dan verifikasi admin (tayangkan, tolak, atau turunkan dengan alasan). Penjual yang mengubah nama, deskripsi, kategori, atau gambar membuat produk kembali menunggu verifikasi.
- **Sewa & beli**: sewa per rentang tanggal dengan deposit 30%, beli dengan stok, tenggat pembayaran yang membatalkan pesanan otomatis, dan status pengiriman atau pengambilan.
- **Keranjang**: checkout banyak produk sekaligus dalam satu transaksi database (semua berhasil atau tidak ada yang dibuat), dengan pengecekan perubahan harga dan jangkauan sewa.
- **Lokasi**: katalog diurutkan dari toko terdekat (Haversine), dan sewa ditolak kalau pembeli di luar radius toko. Geocoding memakai Nominatim dengan antrean 1 request/detik dan cache Redis.
- **Interaksi**: wishlist, ulasan, komplain, chat pembeli–penjual, notifikasi in-app, dan email.

## Tech stack

| Bagian | Teknologi |
| --- | --- |
| Runtime & framework | Node.js, Express 5, TypeScript |
| Database | PostgreSQL + Prisma ORM |
| Cache, rate limit, antrean | Redis (ioredis) + BullMQ |
| Validasi | Zod |
| Keamanan | Helmet, CORS allowlist, bcrypt, JWT, rate limiter per IP/user/email |
| Email | Nodemailer (Ethereal untuk development, Gmail/SMTP untuk production) |

## Arsitektur singkat

```
Next.js ──HTTP──▶ API (server.ts) ──▶ PostgreSQL
                     │   ▲
                     ▼   │ cache produk, rate limit
                    Redis ◀──── Worker (worker.ts)
                     │            ├─ email (OTP, notifikasi)
                     └── BullMQ ──┼─ pembatalan pesanan yang lewat tenggat bayar
                                  └─ pengingat H-1 pengembalian sewa
```

- API dan worker adalah **dua proses terpisah**. API hanya menambahkan job ke antrean, dan worker yang mengirim email serta menjalankan job terjadwal. Worker juga menjalankan pengecekan berkala sebagai pengaman kalau ada job tenggat bayar yang terlewat.
- Cache dan rate limiter bersifat **fail-open**: kalau Redis mati, API tetap berjalan dan data diambil langsung dari database.

### Mencegah double booking

Banyak pembeli bisa menekan "Sewa" untuk tanggal yang sama di detik yang sama. Cara pencegahannya:

- **Sewa**: baris produk dikunci dengan `SELECT … FOR UPDATE`, lalu jumlah sewa yang bertumpuk di rentang `[mulai, selesai)` dihitung ulang dan dibandingkan dengan `stok_sewa` (jumlah unit fisik). Request kedua menunggu sampai request pertama commit, lalu ditolak kalau unitnya sudah habis.
- **Beli**: stok dikurangi dengan `UPDATE … WHERE stok_jual > 0`, jadi stok tidak pernah minus.
- **Checkout keranjang**: produk dikunci dalam urutan `product_id` yang sama untuk semua request, supaya tidak terjadi deadlock.
- **Edit produk**: optimistic locking dengan `expected_updated_at`. Form penjual yang sudah usang ditolak dengan 409, jadi tidak menimpa stok yang baru berubah karena ada pembelian.

Semua skenario ini diuji dengan request paralel di [`tests/concurrency.test.ts`](tests/concurrency.test.ts).

## Menjalankan secara lokal

**Prasyarat:** Node.js 22+, PostgreSQL, dan Redis (Memurai di Windows, atau `docker compose up -d` untuk Redis di Docker).

```bash
npm install                 # otomatis menjalankan prisma generate
cp .env.example .env        # lalu isi DATABASE_URL, JWT_SECRET, dan email
npx prisma migrate dev      # membuat tabel
npm run seed                # membuat akun admin dari ADMIN_EMAIL/ADMIN_PASSWORD

npm run dev                 # API di http://localhost:5000/api/v1
npm run worker              # di terminal lain: email & job terjadwal
```

Untuk email saat development, buat akun uji di [ethereal.email](https://ethereal.email/create) dan isi `EMAIL_USER`/`EMAIL_PASS`. Email tidak benar-benar terkirim, dan link preview-nya muncul di log worker. Penjelasan semua variabel ada di [`.env.example`](.env.example).

## Scripts

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | API dengan auto-reload (tsx watch) |
| `npm run worker` | Worker antrean dengan auto-reload |
| `npm run build` / `npm start` | Build ke `dist/` lalu jalankan API |
| `npm run start:worker` | Jalankan worker hasil build |
| `npm run typecheck` | Cek tipe TypeScript |
| `npm run seed` | Buat atau perbarui akun admin |
| `npm run test:concurrency` | Uji race condition (butuh PostgreSQL & Redis) |

> ⚠️ `test:concurrency` memakai `DATABASE_URL` dari `.env`. Data uji dibuat lalu dihapus otomatis, tapi sebaiknya arahkan ke database terpisah, bukan database yang berisi data penting.

## Endpoint

Semua endpoint ada di bawah `/api/v1`:

| Prefix | Isi |
| --- | --- |
| `/auth` | registrasi, OTP, login, lupa password |
| `/me` | profil, ganti password, toko milik user, detail pesanan, ringkasan navbar |
| `/products` | katalog publik (`?lat&lng` untuk urutan terdekat), CRUD penjual, verifikasi admin |
| `/stores/:slug` | profil toko publik |
| `/rentals`, `/sales` | pesanan sewa & beli, status, pembayaran, deposit |
| `/cart`, `/wishlist` | keranjang (checkout), wishlist |
| `/reviews`, `/complaints` | ulasan & komplain |
| `/chats`, `/notifications` | chat & notifikasi |
| `/geo` | daftar wilayah, pencarian & reverse geocoding |
| `/users` | manajemen user (admin) |

