# SobatKamera — Backend API

REST API untuk **SobatKamera**, marketplace sewa dan jual-beli kamera. Penjual membuka toko, admin memverifikasi produknya, lalu pembeli bisa menyewa (per hari) atau membeli dari toko di sekitarnya.

Frontend (Next.js): [dihaayyy/sobatkamera-app](https://github.com/dihaayyy/sobatkamera-app)

## Fitur

- **Akun & autentikasi**: registrasi dengan OTP email, login JWT, lupa password, ganti password, logout dari semua perangkat.
- **Toko penjual**: aktivasi toko, lokasi toko di peta, radius jangkauan sewa, dan halaman toko publik (`GET /stores/:slug`).
- **Produk**: CRUD oleh penjual, upload foto (Multer → Cloudinary, otomatis diperkecil dan dikompres), dan verifikasi admin (tayangkan, tolak, atau turunkan dengan alasan). Penjual yang mengubah nama, deskripsi, kategori, atau gambar membuat produk kembali menunggu verifikasi.
- **Sewa & beli**: sewa per rentang tanggal dengan deposit 30% (selalu dihitung server), beli dengan stok, tenggat pembayaran yang membatalkan pesanan otomatis, dan status pengiriman atau pengambilan.
- **Pembayaran online**: Xendit Invoice (VA bank, e-wallet, QRIS) dalam mode test. Satu checkout menghasilkan satu tagihan, dan pesanan ditandai lunas otomatis lewat webhook atau pengecekan status. Pilihan lainnya adalah bayar saat ambil di toko (bukan COD ke kurir).
- **Pengiriman kurir (produk jual)**: cek ongkir per toko (JNE, J&T, SPX, SiCepat, AnterAja, Lalamove, GoBox), satu paket per toko per checkout yang diterima/ditolak sekaligus, resi, dan COD ke kurir. Status paket datang lewat webhook bertanda tangan HMAC yang idempoten dan diproses worker BullMQ. Paket retur (mis. COD ditolak) membatalkan pesanan dan mengembalikan stok. Agregatornya saat ini **simulasi** (tanpa API luar), dengan tombol simulasi kurir di dashboard toko.
- **Jumlah beli**: produk jual bisa dibeli beberapa unit sekaligus. Stok dikurangi secara atomik (`UPDATE … WHERE stok_jual >= jumlah`), dan seluruh unit dikembalikan saat pesanan batal atau paket retur. Sewa tetap satu unit per pesanan.
- **Keranjang**: checkout banyak produk sekaligus dalam satu transaksi database (semua berhasil atau tidak ada yang dibuat), dengan pengecekan perubahan harga dan jangkauan sewa.
- **Lokasi**: katalog diurutkan dari toko terdekat (Haversine), dan sewa ditolak kalau pembeli di luar radius toko. Geocoding memakai Nominatim dengan antrean 1 request/detik dan cache Redis.
- **Interaksi**: wishlist, ulasan, komplain, chat pembeli–penjual, notifikasi in-app, dan email.

## Tech stack

| Bagian                     | Teknologi                                                            |
| -------------------------- | -------------------------------------------------------------------- |
| Runtime & framework        | Node.js, Express 5, TypeScript                                       |
| Database                   | PostgreSQL + Prisma ORM                                              |
| Cache, rate limit, antrean | Redis (ioredis) + BullMQ                                             |
| Validasi                   | Zod                                                                  |
| Keamanan                   | Helmet, CORS allowlist, bcrypt, JWT, rate limiter per IP/user/email  |
| Email                      | Nodemailer (Ethereal untuk development, Gmail/SMTP untuk production) |
| Upload gambar              | Multer (memory storage) + Cloudinary                                 |
| Pembayaran                 | Xendit Invoice API (mode test, tanpa SDK)                            |

## Arsitektur singkat

```
Next.js ──HTTP──▶ API (server.ts) ──▶ PostgreSQL
                     │   ▲
                     ▼   │ cache produk, rate limit
                    Redis ◀──── Worker (worker.ts)
                     │            ├─ email (OTP, notifikasi)
                     └── BullMQ ──┼─ pembatalan pesanan yang lewat tenggat bayar
                                  ├─ pengingat H-1 pengembalian sewa
                                  └─ status paket kurir (webhook agregator)
```

- API dan worker adalah **dua proses terpisah**. API hanya menambahkan job ke antrean, dan worker yang mengirim email serta menjalankan job terjadwal. Worker juga menjalankan pengecekan berkala sebagai pengaman kalau ada job tenggat bayar yang terlewat.
- Cache dan rate limiter bersifat **fail-open**: kalau Redis mati, API tetap berjalan dan data diambil langsung dari database.
- **Di production (Vercel)**, API berjalan serverless sehingga tidak ada proses worker yang hidup terus. Dengan `QUEUE_MODE=inline`, email OTP dikirim langsung oleh API, sedangkan email notifikasi, pembatalan pesanan yang lewat tenggat, dan pengingat sewa dijalankan oleh Vercel Cron sekali sehari (`/api/v1/internal/cron`). Ini trade-off yang disengaja agar tetap di free tier: BullMQ terus mengakses Redis walaupun antrean kosong, sehingga kuota Redis serverless gratis cepat habis. Untuk worker real-time, jalankan image yang sama dengan `node dist/worker.js` (lihat `docker-compose.yml`).

### Mencegah double booking

Banyak pembeli bisa menekan "Sewa" untuk tanggal yang sama di detik yang sama. Cara pencegahannya:

- **Sewa**: baris produk dikunci dengan `SELECT … FOR UPDATE`, lalu jumlah sewa yang bertumpuk di rentang `[mulai, selesai)` dihitung ulang dan dibandingkan dengan `stok_sewa` (jumlah unit fisik). Request kedua menunggu sampai request pertama commit, lalu ditolak kalau unitnya sudah habis.
- **Beli**: stok dikurangi dengan `UPDATE … WHERE stok_jual > 0`, jadi stok tidak pernah minus.
- **Checkout keranjang**: produk dikunci dalam urutan `product_id` yang sama untuk semua request, supaya tidak terjadi deadlock.
- **Edit produk**: optimistic locking dengan `expected_updated_at`. Form penjual yang sudah usang ditolak dengan 409, jadi tidak menimpa stok yang baru berubah karena ada pembelian.

### Alur pembayaran online (Xendit)

1. Checkout membuat pesanan dan satu baris `Payment` (status `pending`) dalam **transaksi database yang sama**.
2. Setelah commit, backend membuat Xendit Invoice dengan `external_id = payment_id` dan masa berlaku sama dengan tenggat bayar, lalu pembeli diarahkan ke halaman bayar Xendit.
3. Status lunas dicatat dari dua sumber. Keduanya selalu mengambil ulang status dari API Xendit, bukan mempercayai isi request:
   - **webhook** `POST /payments/xendit/webhook`, yang diverifikasi dengan header `x-callback-token` (dibandingkan dengan waktu konstan);
   - **pengecekan saat pembeli kembali** ke `/payments/:id`, jadi tetap berjalan di localhost tanpa URL publik.
4. Kalau pesanan dibatalkan sebelum dibayar, tagihannya ikut dibatalkan di Xendit. Pesanan lain dari checkout yang sama mendapat tagihan baru saat pembeli menekan "Bayar sekarang".
5. Sebelum worker membatalkan pesanan online yang lewat tenggat, worker **mengecek ke Xendit dulu**. Dengan begitu, pesanan yang sudah dibayar tidak ikut dibatalkan walaupun webhook-nya terlambat atau gagal.

Pencatatan lunas bersifat idempoten: webhook dan pengecekan status yang datang bersamaan hanya diproses sekali.

## Menjalankan secara lokal

Kedua cara di bawah membutuhkan file `.env` berisi `JWT_SECRET`, konfigurasi email, dan kredensial Cloudinary/Xendit.

### Opsi A: Docker Compose (paling cepat)

**Prasyarat:** Docker Desktop. Node.js, PostgreSQL, dan Redis tidak perlu dipasang.

```bash
docker compose up --build                         # PostgreSQL, Redis, migrasi, API, dan worker
docker compose run --rm migrate npm run seed      # di terminal lain: membuat akun admin
```

- API berjalan di http://localhost:5000/api/v1. Migrasi database dijalankan otomatis sebelum API dan worker start.
- API dan worker memakai **image yang sama** dengan perintah berbeda (`node dist/server.js` dan `node dist/worker.js`).
- `DATABASE_URL` dan `REDIS_URL` dari `.env` ditimpa oleh Compose supaya mengarah ke container `postgres` dan `redis`. PostgreSQL container bisa dibuka dari luar lewat port `5433` (kredensial ada di `docker-compose.yml`).
- Hentikan dengan `docker compose down`. Data tetap tersimpan di volume, kecuali dijalankan dengan `docker compose down -v`.

### Opsi B: Tanpa Docker

**Prasyarat:** Node.js 22+, PostgreSQL, dan Redis (Memurai di Windows). Isi juga `DATABASE_URL` di `.env` dengan alamat PostgreSQL lokal.

```bash
npm install                 # otomatis menjalankan prisma generate
npx prisma migrate dev      # membuat tabel
npm run seed                # membuat akun admin dari ADMIN_EMAIL/ADMIN_PASSWORD

npm run dev                 # API di http://localhost:5000/api/v1
npm run worker              # di terminal lain: email & job terjadwal
```

Untuk upload foto produk, buat akun gratis di [cloudinary.com](https://cloudinary.com) lalu isi `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, dan `CLOUDINARY_API_SECRET`.

Pengiriman kurir memakai agregator simulasi secara default (`SHIPPING_PROVIDER=mock`), jadi tidak perlu API key. Isi `SHIPPING_WEBHOOK_SECRET` kalau webhook akan dikirim dari luar proses API; tanpa itu, secret acak dibuat setiap kali server dijalankan dan hanya tombol simulasi yang bisa menandatangani webhook.

Untuk email saat development, buat akun uji di [ethereal.email](https://ethereal.email/create) dan isi `EMAIL_USER`/`EMAIL_PASS`. Email tidak benar-benar terkirim, dan link preview-nya muncul di log worker.

## Scripts

| Perintah                      | Fungsi                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| `npm run dev`                 | API dengan auto-reload (tsx watch)                                                          |
| `npm run worker`              | Worker antrean dengan auto-reload                                                           |
| `npm run build` / `npm start` | Build ke `dist/` lalu jalankan API                                                          |
| `npm run start:worker`        | Jalankan worker hasil build                                                                 |
| `npm run typecheck`           | Cek tipe TypeScript                                                                         |
| `npm run seed`                | Buat atau perbarui akun admin                                                               |
| `npm run seed:demo`           | Isi data demo: 5 toko, 16 produk berfoto, pembeli, pesanan & ulasan (bisa dijalankan ulang) |

## Endpoint

Semua endpoint ada di bawah `/api/v1`:

| Prefix                     | Isi                                                                               |
| -------------------------- | --------------------------------------------------------------------------------- |
| `/auth`                    | registrasi, OTP, login, lupa password                                             |
| `/me`                      | profil, ganti password, toko milik user, detail pesanan, ringkasan navbar         |
| `/products`                | katalog publik (`?lat&lng` untuk urutan terdekat), CRUD penjual, verifikasi admin |
| `/stores/:slug`            | profil toko publik                                                                |
| `/uploads/product-image`   | upload foto produk (multipart, field `image`)                                     |
| `/rentals`, `/sales`       | pesanan sewa & beli, status, pembayaran, deposit                                  |
| `/cart`, `/wishlist`       | keranjang (checkout), wishlist                                                    |
| `/shipping`                | cek ongkir, lacak paket, simulasi kurir, webhook agregator                        |
| `/reviews`, `/complaints`  | ulasan & komplain                                                                 |
| `/chats`, `/notifications` | chat & notifikasi                                                                 |
| `/geo`                     | daftar wilayah, pencarian & reverse geocoding                                     |
| `/users`                   | manajemen user (admin)                                                            |
