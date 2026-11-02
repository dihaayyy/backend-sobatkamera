// Data demo untuk portfolio
// Jalankan: npm run seed:demo
import { PrismaClient, type Prisma } from "@prisma/client";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
import { closeRedis } from "../src/config/redis.js";
import { invalidateProductCache } from "../src/services/productCache.service.js";
import { defaultDeposit } from "../src/utils/payment.js";

dotenv.config();

const prisma = new PrismaClient();

const DEMO_DOMAIN = "@demo.sobatkamera.id";
const DEMO_PASSWORD = "demo12345";
const DAY_MS = 24 * 60 * 60 * 1000;
const PAY_ON_DELIVERY = "bayar_di_tempat";

// Foto dari Unsplash (lisensi Unsplash: bebas dipakai tanpa atribusi)
const photo = (id: string) =>
  `https://images.unsplash.com/photo-${id}?w=1200&q=80&auto=format&fit=crop`;

const daysFromNow = (days: number) => {
  const date = new Date(Date.now() + days * DAY_MS);
  date.setUTCHours(0, 0, 0, 0);
  return date;
};

type SellerSeed = {
  key: string;
  name: string;
  store: Omit<Prisma.StoreCreateWithoutOwnerInput, "activated_at">;
};

const SELLERS: SellerSeed[] = [
  {
    key: "bandung",
    name: "Andi Pratama",
    store: {
      nama_toko: "Lensa Jaya Bandung",
      slug: "lensa-jaya-bandung",
      provinsi: "Jawa Barat",
      kota: "Kota Bandung",
      latitude: -6.9175,
      longitude: 107.6191,
      radius_sewa_km: 25,
      alamat: "Jl. Braga No. 21, Sumur Bandung, Kota Bandung",
      deskripsi:
        "Rental dan jual kamera mirrorless & DSLR di pusat Kota Bandung sejak 2019. Semua unit dicek sebelum diserahkan, bisa ambil di toko atau diantar.",
      no_whatsapp: "6281200000001",
    },
  },
  {
    key: "jakarta",
    name: "Kevin Wijaya",
    store: {
      nama_toko: "Kamera Kita Jakarta",
      slug: "kamera-kita-jakarta",
      provinsi: "DKI Jakarta",
      kota: "Kota Administrasi Jakarta Selatan",
      latitude: -6.2615,
      longitude: 106.8106,
      radius_sewa_km: 20,
      alamat: "Jl. Kemang Raya No. 8, Mampang Prapatan, Jakarta Selatan",
      deskripsi:
        "Spesialis kamera full-frame dan lensa sinema untuk produksi video, wedding, dan konten komersial.",
      no_whatsapp: "6281200000002",
    },
  },
  {
    key: "jogja",
    name: "Dewi Lestari",
    store: {
      nama_toko: "Jogja Rental Cam",
      slug: "jogja-rental-cam",
      provinsi: "Daerah Istimewa Yogyakarta",
      kota: "Kota Yogyakarta",
      latitude: -7.7956,
      longitude: 110.3695,
      radius_sewa_km: 15,
      alamat: "Jl. Prawirotaman No. 5, Mergangsan, Kota Yogyakarta",
      deskripsi:
        "Kamera ramah pemula dan kamera instan untuk liburan di Jogja. Harga mahasiswa, bisa sewa harian.",
      no_whatsapp: "6281200000003",
    },
  },
  {
    key: "surabaya",
    name: "Rizky Saputra",
    store: {
      nama_toko: "Surabaya Shutter",
      slug: "surabaya-shutter",
      provinsi: "Jawa Timur",
      kota: "Kota Surabaya",
      latitude: -7.2575,
      longitude: 112.7521,
      radius_sewa_km: 30,
      alamat: "Jl. Tunjungan No. 40, Genteng, Kota Surabaya",
      deskripsi: "DSLR full-frame dan drone untuk event, prewedding, dan dokumentasi proyek.",
      no_whatsapp: "6281200000004",
    },
  },
  {
    key: "bali",
    name: "Made Wirawan",
    store: {
      nama_toko: "Bali Drone Hub",
      slug: "bali-drone-hub",
      provinsi: "Bali",
      kota: "Kota Denpasar",
      latitude: -8.6705,
      longitude: 115.2126,
      radius_sewa_km: 25,
      alamat: "Jl. Teuku Umar No. 77, Denpasar Barat, Kota Denpasar",
      deskripsi:
        "Sewa drone dan kamera untuk konten pantai & pariwisata di Bali. Termasuk baterai cadangan.",
      no_whatsapp: "6281200000005",
    },
  },
];

const BUYERS = [
  { key: "rina", name: "Rina Kusuma" },
  { key: "budi", name: "Budi Santoso" },
  { key: "sari", name: "Sari Wulandari" },
];

type ProductSeed = {
  key: string;
  seller: string;
  nama_kamera: string;
  kategori: string;
  deskripsi: string;
  gambar: string | null;
  stok_sewa: number;
  stok_jual: number;
  harga_sewa_per_hari: number | null;
  harga_jual: number | null;
  status?: "published" | "pending_verification" | "rejected";
  rejection_reason?: string;
};

const PRODUCTS: ProductSeed[] = [
  // ---- Bandung ----
  {
    key: "canon80d",
    seller: "bandung",
    nama_kamera: "Canon EOS 80D + Lensa 18-55mm",
    kategori: "kamera",
    deskripsi:
      "DSLR APS-C 24MP, autofokus Dual Pixel, cocok untuk foto dan video Full HD. Kelengkapan: body, lensa kit 18-55mm, 2 baterai, charger, SD card 64GB, tas.\nKondisi 95%, shutter count ±18rb.",
    gambar: photo("1495707902641-75cac588d2e9"),
    stok_sewa: 2,
    stok_jual: 1,
    harga_sewa_per_hari: 150_000,
    harga_jual: 8_500_000,
  },
  {
    key: "xt30",
    seller: "bandung",
    nama_kamera: "Fujifilm X-T30 + XF 18-55mm f/2.8-4",
    kategori: "kamera",
    deskripsi:
      "Mirrorless 26MP dengan film simulation khas Fujifilm, video 4K. Ringan untuk street & travel. Kelengkapan: body, lensa, 2 baterai, charger, strap.",
    gambar: photo("1452780212940-6f5c0d14d848"),
    stok_sewa: 1,
    stok_jual: 1,
    harga_sewa_per_hari: 175_000,
    harga_jual: 11_000_000,
  },
  {
    key: "sigma35",
    seller: "bandung",
    nama_kamera: "Lensa Sigma 35mm f/1.4 DG HSM Art (Canon EF)",
    kategori: "lensa",
    deskripsi:
      "Lensa prime tajam dengan bokeh lembut untuk portrait dan low light. Mount Canon EF, termasuk hood dan tutup lensa.",
    gambar: photo("1617005082133-548c4dd27f35"),
    stok_sewa: 1,
    stok_jual: 2,
    harga_sewa_per_hari: 90_000,
    harga_jual: 9_500_000,
  },
  {
    key: "mic",
    seller: "bandung",
    nama_kamera: "Mikrofon Dinamis Broadcast + Boom Arm",
    kategori: "audio",
    deskripsi:
      "Mikrofon dinamis XLR untuk podcast, voice over, dan streaming. Termasuk boom arm dan kabel XLR 3 meter.",
    gambar: photo("1590602847861-f357a9332bbc"),
    stok_sewa: 2,
    stok_jual: 1,
    harga_sewa_per_hari: 60_000,
    harga_jual: 4_200_000,
  },
  // ---- Jakarta ----
  {
    key: "a7iii",
    seller: "jakarta",
    nama_kamera: "Sony A7 III + FE 28-70mm",
    kategori: "kamera",
    deskripsi:
      "Full-frame 24MP, IBIS 5-axis, video 4K, baterai awet. Favorit untuk wedding dan konten. Kelengkapan: body, lensa kit, 3 baterai, dual charger, 2 SD card 128GB.",
    gambar: photo("1581591524425-c7e0978865fc"),
    stok_sewa: 3,
    stok_jual: 1,
    harga_sewa_per_hari: 300_000,
    harga_jual: 18_000_000,
  },
  {
    key: "a6400",
    seller: "jakarta",
    nama_kamera: "Sony A6400 + 2 Lensa (16-50mm & 50mm f/1.8)",
    kategori: "kamera",
    deskripsi:
      "Mirrorless APS-C dengan Real-time Eye AF, layar flip untuk vlog. Paket dua lensa: zoom kit dan prime 50mm untuk portrait. Hanya disewakan.",
    gambar: photo("1516035069371-29a1b244cc32"),
    stok_sewa: 2,
    stok_jual: 0,
    harga_sewa_per_hari: 200_000,
    harga_jual: null,
  },
  {
    key: "5d4",
    seller: "jakarta",
    nama_kamera: "Canon EOS 5D Mark IV (Body Only)",
    kategori: "kamera",
    deskripsi:
      "DSLR full-frame 30MP andalan fotografer profesional. Tahan cuaca, dual card slot. Body only, termasuk 2 baterai dan grip.",
    gambar: photo("1554048612-b6a482bc67e5"),
    stok_sewa: 1,
    stok_jual: 0,
    harga_sewa_per_hari: 350_000,
    harga_jual: null,
  },
  {
    key: "cine50",
    seller: "jakarta",
    nama_kamera: "Lensa Cine 50mm T1.5 (PL Mount)",
    kategori: "lensa",
    deskripsi:
      "Lensa sinema dengan focus gear dan de-click iris untuk produksi film pendek dan iklan. Mount PL, termasuk adaptor.",
    gambar: photo("1512790182412-b19e6d62bc39"),
    stok_sewa: 1,
    stok_jual: 0,
    harga_sewa_per_hari: 250_000,
    harga_jual: null,
    status: "pending_verification", // contoh untuk halaman verifikasi admin
  },
  // ---- Jogja ----
  {
    key: "canon600d",
    seller: "jogja",
    nama_kamera: "Canon EOS 600D + Lensa Kit",
    kategori: "kamera",
    deskripsi:
      "DSLR klasik untuk belajar fotografi. Layar putar, mudah dipakai. Kelengkapan: body, lensa 18-55mm, baterai, charger, SD card 32GB.",
    gambar: photo("1502920917128-1aa500764cbd"),
    stok_sewa: 3,
    stok_jual: 1,
    harga_sewa_per_hari: 75_000,
    harga_jual: 2_800_000,
  },
  {
    key: "x100v",
    seller: "jogja",
    nama_kamera: "Fujifilm X100V",
    kategori: "kamera",
    deskripsi:
      "Kamera compact premium dengan lensa fix 23mm f/2 dan viewfinder hybrid. Cocok untuk street photography keliling Malioboro.",
    gambar: photo("1510127034890-ba27508e9f1c"),
    stok_sewa: 1,
    stok_jual: 1,
    harga_sewa_per_hari: 225_000,
    harga_jual: 21_000_000,
  },
  {
    key: "polaroid",
    seller: "jogja",
    nama_kamera: "Polaroid OneStep 2 i-Type",
    kategori: "kamera",
    deskripsi:
      "Kamera instan, hasil foto langsung cetak. Seru untuk acara dan liburan. Film dijual terpisah.",
    gambar: photo("1526170375885-4d8ecf77b99f"),
    stok_sewa: 2,
    stok_jual: 2,
    harga_sewa_per_hari: 50_000,
    harga_jual: 1_600_000,
  },
  {
    key: "tripod",
    seller: "jogja",
    nama_kamera: "Tripod Aluminium 160cm",
    kategori: "tripod",
    deskripsi: "Tripod ringan dengan ball head dan quick release.",
    gambar: null,
    stok_sewa: 4,
    stok_jual: 0,
    harga_sewa_per_hari: 25_000,
    harga_jual: null,
    status: "rejected", // contoh produk ditolak admin
    rejection_reason:
      "Foto tidak jelas atau bukan foto barang asli. Mohon unggah foto tripod yang disewakan.",
  },
  // ---- Surabaya ----
  {
    key: "6d2",
    seller: "surabaya",
    nama_kamera: "Canon EOS 6D Mark II + EF 24-105mm f/4L",
    kategori: "kamera",
    deskripsi:
      "Full-frame 26MP dengan GPS dan layar putar, dipasangkan lensa L serbaguna. Andalan untuk event dan prewedding.",
    gambar: photo("1519183071298-a2962feb14f4"),
    stok_sewa: 2,
    stok_jual: 1,
    harga_sewa_per_hari: 250_000,
    harga_jual: 14_000_000,
  },
  {
    key: "canon1500d",
    seller: "surabaya",
    nama_kamera: "Canon EOS 1500D + Lensa Kit",
    kategori: "kamera",
    deskripsi: "DSLR entry-level 24MP dengan Wi-Fi. Pas untuk dokumentasi acara keluarga.",
    gambar: photo("1500634245200-e5245c7574ef"),
    stok_sewa: 2,
    stok_jual: 1,
    harga_sewa_per_hari: 85_000,
    harga_jual: 3_900_000,
  },
  {
    key: "phantom3",
    seller: "surabaya",
    nama_kamera: "DJI Phantom 3 Standard",
    kategori: "drone",
    deskripsi: "Drone dengan kamera 2.7K dan gimbal 3-axis. Termasuk 2 baterai dan hard case.",
    gambar: photo("1508614589041-895b88991e3e"),
    stok_sewa: 1,
    stok_jual: 1,
    harga_sewa_per_hari: 200_000,
    harga_jual: 4_500_000,
  },
  // ---- Bali ----
  {
    key: "phantom4",
    seller: "bali",
    nama_kamera: "DJI Phantom 4 Pro",
    kategori: "drone",
    deskripsi:
      "Drone kamera 1 inci 20MP, video 4K 60fps, obstacle sensing. Paket 3 baterai, hard case, dan ND filter.",
    gambar: photo("1473968512647-3e447244af8f"),
    stok_sewa: 2,
    stok_jual: 1,
    harga_sewa_per_hari: 350_000,
    harga_jual: 9_000_000,
  },
];

// ---- Hapus data demo lama ----
const removeDemoData = async () => {
  const demoUsers = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_DOMAIN } },
    select: { user_id: true },
  });
  const ids = demoUsers.map((user) => user.user_id);
  // Filter undefined di Prisma = tanpa filter (hapus SEMUA baris): berhenti kalau tidak ada akun demo
  if (ids.length === 0) return 0;

  const ofDemo = { OR: [{ user_id: { in: ids } }, { product: { owner_id: { in: ids } } }] };
  await prisma.complaint.deleteMany({ where: ofDemo });
  await prisma.review.deleteMany({ where: ofDemo });
  await prisma.rentalTransaction.deleteMany({ where: ofDemo }); // notifikasinya ikut terhapus (cascade)
  await prisma.saleTransaction.deleteMany({ where: ofDemo });
  await prisma.product.deleteMany({ where: { owner_id: { in: ids } } });
  // Toko, tagihan, keranjang, wishlist, notifikasi, dan chat ikut terhapus (cascade)
  await prisma.user.deleteMany({ where: { user_id: { in: ids } } });
  return ids.length;
};

type Review = { rating: number; comment: string };

const main = async () => {
  if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
    throw new Error("Refusing to seed demo data in production (pass --force to override)");
  }

  const removed = await removeDemoData();
  if (removed > 0) console.log(`Removed previous demo data (${removed} users)`);

  const password = await bcrypt.hash(DEMO_PASSWORD, 10);

  // ---- Penjual & toko ----
  const sellerIds = new Map<string, string>();
  for (const seller of SELLERS) {
    const user = await prisma.user.create({
      data: {
        name: seller.name,
        email: `${seller.key}${DEMO_DOMAIN}`,
        password,
        is_verified: true,
        created_at: daysFromNow(-120),
        store: { create: { ...seller.store, activated_at: daysFromNow(-120) } },
      },
    });
    sellerIds.set(seller.key, user.user_id);
  }

  // ---- Pembeli ----
  const buyerIds = new Map<string, string>();
  for (const buyer of BUYERS) {
    const user = await prisma.user.create({
      data: {
        name: buyer.name,
        email: `${buyer.key}${DEMO_DOMAIN}`,
        password,
        is_verified: true,
        created_at: daysFromNow(-60),
      },
    });
    buyerIds.set(buyer.key, user.user_id);
  }
  const buyer = (key: string) => buyerIds.get(key)!;

  // ---- Produk (dibuat dari bawah daftar, jadi yang di atas tampil paling baru) ----
  const products = new Map<
    string,
    { product_id: string; harga_sewa_per_hari: number | null; harga_jual: number | null }
  >();
  for (const [index, seed] of [...PRODUCTS].reverse().entries()) {
    const { key, seller, status = "published", ...data } = seed;
    const product = await prisma.product.create({
      data: {
        ...data,
        status,
        owner_id: sellerIds.get(seller)!,
        created_at: new Date(Date.now() - (PRODUCTS.length - index) * 2 * DAY_MS),
      },
    });
    products.set(key, {
      product_id: product.product_id,
      harga_sewa_per_hari: data.harga_sewa_per_hari,
      harga_jual: data.harga_jual,
    });
  }
  const product = (key: string) => products.get(key)!;

  // ---- Pesanan selesai + ulasan (mengisi rating & "pesanan selesai" di halaman toko) ----
  const completedRental = async (
    buyerKey: string,
    productKey: string,
    startDaysAgo: number,
    days: number,
    review: Review,
  ) => {
    const { product_id, harga_sewa_per_hari } = product(productKey);
    const total = harga_sewa_per_hari! * days;
    const start = daysFromNow(-startDaysAgo);
    const end = new Date(start.getTime() + days * DAY_MS);
    await prisma.rentalTransaction.create({
      data: {
        user_id: buyer(buyerKey),
        product_id,
        tanggal_mulai: start,
        tanggal_selesai: end,
        total_harga: total,
        deposit_amount: defaultDeposit(total),
        deposit_status: "refunded",
        payment_method: PAY_ON_DELIVERY,
        paid_at: start,
        status: "completed",
        fulfillment_status: "sampai",
        created_at: new Date(start.getTime() - 2 * DAY_MS),
      },
    });
    await prisma.review.create({
      data: {
        user_id: buyer(buyerKey),
        product_id,
        ...review,
        created_at: new Date(end.getTime() + DAY_MS),
      },
    });
  };

  const completedSale = async (
    buyerKey: string,
    productKey: string,
    daysAgo: number,
    review: Review,
  ) => {
    const { product_id, harga_jual } = product(productKey);
    const createdAt = daysFromNow(-daysAgo);
    await prisma.saleTransaction.create({
      data: {
        user_id: buyer(buyerKey),
        product_id,
        total_harga: harga_jual!,
        payment_method: PAY_ON_DELIVERY,
        shipping_address: "Jl. Contoh No. 1, Kota Demo, 40111",
        paid_at: new Date(createdAt.getTime() + 2 * DAY_MS),
        status: "completed",
        fulfillment_status: "sampai",
        created_at: createdAt,
      },
    });
    // Unit yang sudah terjual tidak lagi tersedia untuk dibeli
    await prisma.product.update({
      where: { product_id },
      data: { stok_jual: { decrement: 1 } },
    });
    await prisma.review.create({
      data: {
        user_id: buyer(buyerKey),
        product_id,
        ...review,
        created_at: new Date(createdAt.getTime() + 4 * DAY_MS),
      },
    });
  };

  await completedRental("rina", "canon80d", 40, 3, {
    rating: 5,
    comment: "Kamera mulus, baterai dua-duanya awet. Pengambilan di toko cepat dan ramah.",
  });
  await completedRental("sari", "a7iii", 30, 2, {
    rating: 5,
    comment: "Dipakai untuk wedding teman, hasilnya tajam banget. Unit bersih dan lengkap.",
  });
  await completedRental("budi", "a7iii", 18, 1, {
    rating: 4,
    comment: "Mantap, cuma lensa kitnya agak kurang untuk low light.",
  });
  await completedRental("rina", "x100v", 25, 2, {
    rating: 5,
    comment: "Pas buat jalan-jalan di Jogja. Pemiliknya kasih tips setting juga.",
  });
  await completedRental("budi", "phantom4", 20, 2, {
    rating: 4,
    comment: "Drone stabil, 3 baterai cukup untuk sunset di Uluwatu.",
  });
  await completedRental("sari", "6d2", 15, 3, {
    rating: 5,
    comment: "Lensa L-nya serbaguna, prewedding lancar. Recommended!",
  });
  await completedSale("budi", "sigma35", 35, {
    rating: 4,
    comment: "Lensa sesuai deskripsi, packing aman. Pengiriman 2 hari.",
  });
  await completedSale("sari", "polaroid", 22, {
    rating: 5,
    comment: "Lucu dan berfungsi normal, dapat bonus satu pack film!",
  });

  // ---- Sewa aktif: tampil di "Pesanan Saya", dashboard toko, dan jadwal sewa produk ----
  // Bayar di tempat supaya tidak punya tenggat bayar (tidak butuh job worker / tagihan Xendit)
  const activeStart = daysFromNow(5);
  const sixD = product("6d2");
  const activeTotal = sixD.harga_sewa_per_hari! * 2;
  await prisma.rentalTransaction.create({
    data: {
      user_id: buyer("budi"),
      product_id: sixD.product_id,
      tanggal_mulai: activeStart,
      tanggal_selesai: new Date(activeStart.getTime() + 2 * DAY_MS),
      total_harga: activeTotal,
      deposit_amount: defaultDeposit(activeTotal),
      payment_method: PAY_ON_DELIVERY,
      status: "confirmed",
    },
  });

  // ---- Keranjang & wishlist Rina ----
  // price_at_add lebih murah dari harga sekarang: menampilkan label "Naik dari Rp ..."
  await prisma.cartItem.createMany({
    data: [
      {
        user_id: buyer("rina"),
        product_id: product("a6400").product_id,
        mode: "sewa",
        rental_days: 2,
        price_at_add: 180_000,
      },
      {
        user_id: buyer("rina"),
        product_id: product("canon600d").product_id,
        mode: "beli",
        price_at_add: product("canon600d").harga_jual,
      },
    ],
  });
  await prisma.wishlistItem.createMany({
    data: [
      { user_id: buyer("rina"), product_id: product("phantom4").product_id },
      { user_id: buyer("rina"), product_id: product("xt30").product_id },
    ],
  });

  // ---- Chat Rina dengan Lensa Jaya Bandung ----
  const bandungId = sellerIds.get("bandung")!;
  const chatStart = Date.now() - 3 * 60 * 60 * 1000;
  const messages: [string, string][] = [
    [buyer("rina"), "Halo kak, Fujifilm X-T30 bisa disewa untuk Sabtu-Minggu ini?"],
    [bandungId, "Halo Rina! Bisa kak, unitnya tersedia. Mau ambil di toko atau diantar?"],
    [buyer("rina"), "Ambil di toko aja kak. Sudah termasuk baterai cadangan?"],
    [bandungId, "Sudah, dapat 2 baterai + charger. Silakan langsung pesan lewat halaman produk ya 🙏"],
  ];
  await prisma.conversation.create({
    data: {
      buyer_id: buyer("rina"),
      seller_id: bandungId,
      product_id: product("xt30").product_id,
      last_message_at: new Date(chatStart + messages.length * 10 * 60 * 1000),
      messages: {
        create: messages.map(([sender_id, content], index) => ({
          sender_id,
          content,
          is_read: index < messages.length - 1, // pesan terakhir belum dibaca Rina
          created_at: new Date(chatStart + (index + 1) * 10 * 60 * 1000),
        })),
      },
    },
  });

  await invalidateProductCache();

  console.log(`
Demo data created: ${SELLERS.length} stores, ${PRODUCTS.length} products, ${BUYERS.length} buyers.
All demo accounts use password "${DEMO_PASSWORD}":
  Buyer  : ${BUYERS.map((b) => `${b.key}${DEMO_DOMAIN}`).join(", ")}
  Seller : ${SELLERS.map((s) => `${s.key}${DEMO_DOMAIN}`).join(", ")}
  Store page example: /toko/${SELLERS[0].store.slug}
Admin account comes from "npm run seed" (ADMIN_EMAIL / ADMIN_PASSWORD).`);
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await closeRedis();
  });
