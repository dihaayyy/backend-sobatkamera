// Tes race condition checkout: banyak pembeli menekan "Sewa"/"Beli" di saat yang sama.
// Menembak N request sekaligus dengan Promise.all, lalu memastikan jumlah yang berhasil
// tidak pernah melebihi stok.
//
// Jalankan: npm run test:concurrency   (butuh PostgreSQL lokal; data uji dihapus otomatis)
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma.js";
import { closeRedis } from "../src/config/redis.js";
import { closeQueues } from "../src/queues/queues.js";
import { cancelRental, createRental, updateRental } from "../src/services/rental.service.js";
import { cancelSale, createSale } from "../src/services/sale.service.js";
import { updateProduct } from "../src/services/product.service.js";
import { createRentalSchema } from "../src/models/rental.model.js";
import {
  addToCart,
  checkoutCart,
  getCart,
  updateCartItem,
} from "../src/services/cart.service.js";

const TAG = `concurrency-${Date.now()}`;
const BUYERS = 10;
const PAY_ON_DELIVERY = "bayar_di_tempat" as const; // tanpa tenggat bayar, jadi tidak menjadwalkan job

let ownerId: string;
const buyerIds: string[] = [];

// Tanggal di masa depan supaya tidak bentrok dengan data lain: hari ke-N dari sekarang
const day = (n: number) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString();
};

const createProduct = (stock: { stok_sewa?: number; stok_jual?: number }) =>
  prisma.product.create({
    data: {
      nama_kamera: `${TAG} kamera`,
      kategori: "kamera",
      stok_sewa: stock.stok_sewa ?? 0,
      stok_jual: stock.stok_jual ?? 0,
      harga_sewa_per_hari: 100_000,
      harga_jual: 5_000_000,
      status: "published",
      owner_id: ownerId,
    },
  });

// Jalankan semua request bersamaan, hitung yang berhasil & gagal
const race = async <T>(requests: (() => Promise<T>)[]) => {
  const results = await Promise.allSettled(requests.map((request) => request()));
  return {
    fulfilled: results.filter((r) => r.status === "fulfilled").length,
    rejected: results.filter((r): r is PromiseRejectedResult => r.status === "rejected"),
  };
};

before(async () => {
  const users = await Promise.all(
    Array.from({ length: BUYERS + 1 }, (_, i) =>
      prisma.user.create({
        data: {
          name: `${TAG}-${i}`,
          email: `${TAG}-${i}@test.local`,
          password: "x",
          is_verified: true,
        },
      })
    )
  );
  ownerId = users[0].user_id;
  buyerIds.push(...users.slice(1).map((user) => user.user_id));
});

after(async () => {
  if (ownerId) {
    const userIds = [ownerId, ...buyerIds];
    await prisma.rentalTransaction.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.saleTransaction.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.product.deleteMany({ where: { owner_id: ownerId } });
    await prisma.user.deleteMany({ where: { user_id: { in: userIds } } });
  }
  await prisma.$disconnect();
  await closeQueues();
  await closeRedis();
});

describe("sewa (rentang tanggal)", () => {
  test(`stok 1, ${BUYERS} penyewa di tanggal yang sama -> tepat 1 berhasil`, async () => {
    const product = await createProduct({ stok_sewa: 1 });

    const { fulfilled, rejected } = await race(
      buyerIds.map((buyerId) => () =>
        createRental(
          {
            product_id: product.product_id,
            tanggal_mulai: day(10),
            tanggal_selesai: day(12),
            payment_method: PAY_ON_DELIVERY,
          },
          buyerId
        )
      )
    );

    assert.equal(fulfilled, 1);
    assert.equal(rejected.length, BUYERS - 1);
    for (const { reason } of rejected) {
      assert.match(reason.message, /already booked/);
    }
    const booked = await prisma.rentalTransaction.count({
      where: { product_id: product.product_id },
    });
    assert.equal(booked, 1);
  });

  test(`stok 3, ${BUYERS} penyewa di tanggal yang sama -> tepat 3 berhasil`, async () => {
    const product = await createProduct({ stok_sewa: 3 });

    const { fulfilled } = await race(
      buyerIds.map((buyerId) => () =>
        createRental(
          {
            product_id: product.product_id,
            tanggal_mulai: day(10),
            tanggal_selesai: day(12),
            payment_method: PAY_ON_DELIVERY,
          },
          buyerId
        )
      )
    );

    assert.equal(fulfilled, 3);
  });

  test("stok 1, tanggal tidak bertumpuk -> semua berhasil (stok tidak 'habis')", async () => {
    const product = await createProduct({ stok_sewa: 1 });

    // [10,12) [12,14) [14,16): penyewa berikutnya mulai di hari barang dikembalikan
    const { fulfilled } = await race(
      [10, 12, 14].map((start, i) => () =>
        createRental(
          {
            product_id: product.product_id,
            tanggal_mulai: day(start),
            tanggal_selesai: day(start + 2),
            payment_method: PAY_ON_DELIVERY,
          },
          buyerIds[i]
        )
      )
    );

    assert.equal(fulfilled, 3);
    const after = await prisma.product.findUniqueOrThrow({
      where: { product_id: product.product_id },
    });
    assert.equal(after.stok_sewa, 1, "stok_sewa = unit fisik, tidak dikurangi");
  });

  test("ubah tanggal ke rentang yang sudah dipesan -> ditolak", async () => {
    const product = await createProduct({ stok_sewa: 1 });
    const base = { product_id: product.product_id, payment_method: PAY_ON_DELIVERY };
    await createRental({ ...base, tanggal_mulai: day(20), tanggal_selesai: day(22) }, buyerIds[0]);
    const second = await createRental(
      { ...base, tanggal_mulai: day(30), tanggal_selesai: day(32) },
      buyerIds[1]
    );

    await assert.rejects(
      updateRental(
        second.rental_transaction_id,
        { tanggal_mulai: day(21), tanggal_selesai: day(23) },
        buyerIds[1],
        "USER"
      ),
      /already booked/
    );
  });

  test("dua permintaan batal bersamaan -> hanya satu diproses", async () => {
    const product = await createProduct({ stok_sewa: 1 });
    const rental = await createRental(
      {
        product_id: product.product_id,
        tanggal_mulai: day(40),
        tanggal_selesai: day(42),
        payment_method: PAY_ON_DELIVERY,
      },
      buyerIds[0]
    );

    const { fulfilled, rejected } = await race([
      () => cancelRental(rental.rental_transaction_id, buyerIds[0], "USER"),
      () => cancelRental(rental.rental_transaction_id, buyerIds[0], "USER"),
    ]);

    assert.equal(fulfilled, 1);
    assert.equal(rejected.length, 1);
  });
});

describe("deposit sewa (dihitung server)", () => {
  test("deposit = 30% biaya sewa dibulatkan, tidak bisa diisi penyewa", async () => {
    const product = await prisma.product.create({
      data: {
        nama_kamera: `${TAG} kamera deposit`,
        kategori: "kamera",
        stok_sewa: 1,
        stok_jual: 0,
        harga_sewa_per_hari: 75_555, // 30% = 22.666,5 -> 22.667
        status: "published",
        owner_id: ownerId,
      },
    });

    const rental = await createRental(
      {
        product_id: product.product_id,
        tanggal_mulai: day(80),
        tanggal_selesai: day(81),
        payment_method: PAY_ON_DELIVERY,
      },
      buyerIds[0]
    );
    assert.equal(Number(rental.deposit_amount), 22_667);

    // Lewat API: deposit_amount dari penyewa ditolak validasi
    const attempt = createRentalSchema.safeParse({
      product_id: product.product_id,
      tanggal_mulai: day(90),
      tanggal_selesai: day(91),
      payment_method: PAY_ON_DELIVERY,
      deposit_amount: 1,
    });
    assert.equal(attempt.success, false);
  });
});

describe("beli (stok counter)", () => {
  test(`stok 1, ${BUYERS} pembeli bersamaan -> tepat 1 berhasil, stok tidak minus`, async () => {
    const product = await createProduct({ stok_jual: 1 });

    const { fulfilled, rejected } = await race(
      buyerIds.map((buyerId) => () =>
        createSale(
          {
            product_id: product.product_id,
            shipping_address: "Jl. Uji Coba No. 1, Bandung",
            payment_method: PAY_ON_DELIVERY,
          },
          buyerId
        )
      )
    );

    assert.equal(fulfilled, 1);
    assert.equal(rejected.length, BUYERS - 1);
    const after = await prisma.product.findUniqueOrThrow({
      where: { product_id: product.product_id },
    });
    assert.equal(after.stok_jual, 0);
  });

  test(`stok 3, ${BUYERS} pembeli bersamaan -> tepat 3 berhasil, stok = 0`, async () => {
    const product = await createProduct({ stok_jual: 3 });

    const { fulfilled } = await race(
      buyerIds.map((buyerId) => () =>
        createSale(
          {
            product_id: product.product_id,
            shipping_address: "Jl. Uji Coba No. 1, Bandung",
            payment_method: PAY_ON_DELIVERY,
          },
          buyerId
        )
      )
    );

    assert.equal(fulfilled, 3);
    const after = await prisma.product.findUniqueOrThrow({
      where: { product_id: product.product_id },
    });
    assert.equal(after.stok_jual, 0);
  });

  test("dua permintaan batal bersamaan -> stok dikembalikan sekali saja", async () => {
    const product = await createProduct({ stok_jual: 1 });
    const sale = await createSale(
      {
        product_id: product.product_id,
        shipping_address: "Jl. Uji Coba No. 1, Bandung",
        payment_method: PAY_ON_DELIVERY,
      },
      buyerIds[0]
    );

    const { fulfilled } = await race([
      () => cancelSale(sale.sale_transaction_id, buyerIds[0], "USER"),
      () => cancelSale(sale.sale_transaction_id, buyerIds[0], "USER"),
    ]);

    assert.equal(fulfilled, 1);
    const after = await prisma.product.findUniqueOrThrow({
      where: { product_id: product.product_id },
    });
    assert.equal(after.stok_jual, 1);
  });
});

describe("checkout keranjang (banyak produk, satu transaksi)", () => {
  const address = "Jl. Uji Coba No. 1, Bandung";

  const fillCart = async (buyerId: string, productIds: string[]) => {
    const items = [];
    for (const productId of productIds) {
      items.push(
        await prisma.cartItem.create({
          data: { user_id: buyerId, product_id: productId, mode: "beli" },
        })
      );
    }
    return items.map((item) => ({ cart_item_id: item.cart_item_id }));
  };

  test("satu item gagal -> tidak ada pesanan dibuat, stok & keranjang utuh", async () => {
    const scarce = await createProduct({ stok_jual: 1 });
    const plenty = await createProduct({ stok_jual: 5 });
    const items = await fillCart(buyerIds[0], [plenty.product_id, scarce.product_id]);

    // Pembeli lain lebih dulu membeli unit terakhir
    await createSale(
      { product_id: scarce.product_id, shipping_address: address, payment_method: PAY_ON_DELIVERY },
      buyerIds[1]
    );

    await assert.rejects(
      checkoutCart(
        { items, shipping_address: address, payment_method: PAY_ON_DELIVERY },
        buyerIds[0]
      ),
      /out of stock/
    );

    const plentyAfter = await prisma.product.findUniqueOrThrow({
      where: { product_id: plenty.product_id },
    });
    assert.equal(plentyAfter.stok_jual, 5, "stok produk lain tidak ikut berkurang");
    assert.equal(
      await prisma.saleTransaction.count({
        where: { user_id: buyerIds[0], product_id: { in: [plenty.product_id, scarce.product_id] } },
      }),
      0
    );
    assert.equal(await prisma.cartItem.count({ where: { user_id: buyerIds[0] } }), 2);
    await prisma.cartItem.deleteMany({ where: { user_id: buyerIds[0] } });
  });

  test(`${BUYERS} checkout bersamaan, urutan keranjang berbeda -> tepat 1 berhasil, tanpa deadlock`, async () => {
    const first = await createProduct({ stok_jual: 1 });
    const second = await createProduct({ stok_jual: 1 });

    // Separuh pembeli memasukkan produk dengan urutan terbalik
    const carts = await Promise.all(
      buyerIds.map((buyerId, i) =>
        fillCart(
          buyerId,
          i % 2 === 0
            ? [first.product_id, second.product_id]
            : [second.product_id, first.product_id]
        )
      )
    );

    const { fulfilled, rejected } = await race(
      buyerIds.map((buyerId, i) => () =>
        checkoutCart(
          { items: carts[i], shipping_address: address, payment_method: PAY_ON_DELIVERY },
          buyerId
        )
      )
    );

    assert.equal(fulfilled, 1);
    for (const { reason } of rejected) {
      assert.match(reason.message, /out of stock/, "gagal karena stok, bukan deadlock");
    }
    const products = await prisma.product.findMany({
      where: { product_id: { in: [first.product_id, second.product_id] } },
    });
    assert.deepEqual(products.map((p) => p.stok_jual), [0, 0]);
    await prisma.cartItem.deleteMany({ where: { user_id: { in: buyerIds } } });
  });

  test("harga berubah setelah keranjang dibuka -> ditolak dengan daftar perubahan", async () => {
    const product = await createProduct({ stok_jual: 2 }); // harga_jual 5.000.000
    const [item] = await fillCart(buyerIds[0], [product.product_id]);

    // Penjual menaikkan harga saat pembeli masih melihat harga lama
    await prisma.product.update({
      where: { product_id: product.product_id },
      data: { harga_jual: 5_500_000 },
    });

    const checkout = (expected_price: number) =>
      checkoutCart(
        {
          items: [{ ...item, expected_price }],
          shipping_address: address,
          payment_method: PAY_ON_DELIVERY,
        },
        buyerIds[0]
      );

    await assert.rejects(checkout(5_000_000), (error: any) => {
      assert.equal(error.statusCode, 409);
      assert.deepEqual(error.details.price_changes, [
        {
          cart_item_id: item.cart_item_id,
          nama_kamera: product.nama_kamera,
          mode: "beli",
          old_price: 5_000_000,
          new_price: 5_500_000,
        },
      ]);
      return true;
    });
    assert.equal(await prisma.cartItem.count({ where: { user_id: buyerIds[0] } }), 1);

    // Setelah melihat harga baru, checkout berhasil dengan harga baru
    const { sales } = await checkout(5_500_000);
    assert.equal(Number(sales[0].total_harga), 5_500_000);
  });

  test("keranjang mengingat harga saat ditambahkan (tanda naik/turun)", async () => {
    const product = await createProduct({ stok_sewa: 1, stok_jual: 1 }); // sewa 100rb, jual 5jt
    const added = await addToCart({ product_id: product.product_id, mode: "beli" }, buyerIds[2]);
    assert.equal(added.price_at_add, 5_000_000);

    await prisma.product.update({
      where: { product_id: product.product_id },
      data: { harga_jual: 4_500_000 },
    });
    const [item] = (await getCart(buyerIds[2])).items;
    assert.equal(item.price, 4_500_000);
    assert.equal(item.price_at_add, 5_000_000, "harga lama tetap tercatat");

    // Ganti ke sewa: acuan ikut berganti ke harga sewa yang berlaku
    const switched = await updateCartItem(item.cart_item_id, buyerIds[2], { mode: "sewa" });
    assert.equal(switched.price_at_add, 100_000);
    await prisma.cartItem.deleteMany({ where: { user_id: buyerIds[2] } });
  });

  test("sewa dari keranjang memakai kunci yang sama dengan pesan langsung", async () => {
    const product = await createProduct({ stok_sewa: 1 });
    const cartItem = await prisma.cartItem.create({
      data: { user_id: buyerIds[0], product_id: product.product_id, mode: "sewa", rental_days: 2 },
    });
    const start = day(50).slice(0, 10);

    const { fulfilled, rejected } = await race<unknown>([
      () =>
        checkoutCart(
          {
            items: [{ cart_item_id: cartItem.cart_item_id, tanggal_mulai: start }],
            payment_method: PAY_ON_DELIVERY,
          },
          buyerIds[0]
        ),
      () =>
        createRental(
          {
            product_id: product.product_id,
            tanggal_mulai: day(51),
            tanggal_selesai: day(53),
            payment_method: PAY_ON_DELIVERY,
          },
          buyerIds[1]
        ),
    ]);

    assert.equal(fulfilled, 1);
    assert.match(rejected[0].reason.message, /already booked/);
    await prisma.cartItem.deleteMany({ where: { user_id: buyerIds[0] } });
  });
});

describe("jangkauan sewa toko (dicek backend, bukan hanya UI)", () => {
  const BANDUNG = { lat: -6.9175, lng: 107.6191 };
  const NEAR = { lat: -6.93, lng: 107.6 }; // ± 2,5 km
  const JAKARTA = { lat: -6.2, lng: 106.8 }; // ± 120 km
  let storeOwnerId: string;
  let productId: string;

  before(async () => {
    const owner = await prisma.user.create({
      data: {
        name: `${TAG}-toko`,
        email: `${TAG}-toko@test.local`,
        password: "x",
        is_verified: true,
        store: {
          create: {
            nama_toko: `${TAG} toko`,
            slug: `${TAG}-toko`,
            kota: "Kota Bandung",
            latitude: BANDUNG.lat,
            longitude: BANDUNG.lng,
            radius_sewa_km: 25,
          },
        },
      },
    });
    storeOwnerId = owner.user_id;
    const product = await prisma.product.create({
      data: {
        nama_kamera: `${TAG} kamera toko`,
        kategori: "kamera",
        stok_sewa: 5,
        stok_jual: 0,
        harga_sewa_per_hari: 100_000,
        status: "published",
        owner_id: storeOwnerId,
      },
    });
    productId = product.product_id;
  });

  after(async () => {
    // Filter Prisma bernilai undefined = tanpa filter (menghapus SEMUA baris),
    // jadi jangan bersih-bersih kalau before() gagal sebelum id terisi
    if (!storeOwnerId) return;
    const ofStore = { product: { owner_id: storeOwnerId } };
    await prisma.cartItem.deleteMany({ where: ofStore });
    await prisma.rentalTransaction.deleteMany({ where: ofStore });
    await prisma.product.deleteMany({ where: { owner_id: storeOwnerId } });
    await prisma.user.delete({ where: { user_id: storeOwnerId } }); // toko ikut terhapus (cascade)
  });

  const rent = (buyer_location?: { lat: number; lng: number }) =>
    createRental(
      {
        product_id: productId,
        tanggal_mulai: day(60),
        tanggal_selesai: day(61),
        payment_method: PAY_ON_DELIVERY,
        buyer_location,
      },
      buyerIds[0]
    );

  test("tanpa lokasi pembeli -> ditolak", async () => {
    await assert.rejects(rent(), /Share your location/);
  });

  test("di luar radius -> ditolak", async () => {
    await assert.rejects(rent(JAKARTA), /outside its 25 km rental range/);
  });

  test("dalam radius -> berhasil", async () => {
    await rent(NEAR);
  });

  test("checkout keranjang di luar radius -> ditolak, keranjang utuh", async () => {
    const cartItem = await prisma.cartItem.create({
      data: { user_id: buyerIds[1], product_id: productId, mode: "sewa", rental_days: 1 },
    });
    const checkout = (buyer_location?: { lat: number; lng: number }) =>
      checkoutCart(
        {
          items: [{ cart_item_id: cartItem.cart_item_id, tanggal_mulai: day(70).slice(0, 10) }],
          payment_method: PAY_ON_DELIVERY,
          buyer_location,
        },
        buyerIds[1]
      );

    await assert.rejects(checkout(JAKARTA), /outside its 25 km rental range/);
    assert.equal(await prisma.cartItem.count({ where: { user_id: buyerIds[1] } }), 1);

    await checkout(NEAR);
    assert.equal(await prisma.cartItem.count({ where: { user_id: buyerIds[1] } }), 0);
  });
});

describe("edit produk (optimistic locking)", () => {
  test("penjual menyimpan form lama setelah ada pembelian -> ditolak, stok tidak tertimpa", async () => {
    const product = await createProduct({ stok_jual: 5 });
    const openedAt = product.updated_at; // penjual membuka form edit (melihat stok 5)

    await createSale(
      {
        product_id: product.product_id,
        shipping_address: "Jl. Uji Coba No. 1, Bandung",
        payment_method: PAY_ON_DELIVERY,
      },
      buyerIds[0]
    ); // pembeli checkout: stok jadi 4

    // Penjual menekan "Simpan" dengan stok 5 dari form yang sudah usang
    await assert.rejects(
      updateProduct(product.product_id, { stok_jual: 5 }, openedAt, ownerId, "USER"),
      /has changed/
    );
    const after = await prisma.product.findUniqueOrThrow({
      where: { product_id: product.product_id },
    });
    assert.equal(after.stok_jual, 4);

    // Setelah memuat ulang (versi terbaru), penyimpanan berhasil
    await updateProduct(product.product_id, { stok_jual: 6 }, after.updated_at, ownerId, "USER");
  });

  test("dua editor menyimpan versi yang sama bersamaan -> tepat 1 berhasil", async () => {
    const product = await createProduct({ stok_jual: 5 });

    const { fulfilled, rejected } = await race(
      [7, 9].map((stok) => () =>
        updateProduct(product.product_id, { stok_jual: stok }, product.updated_at, ownerId, "USER")
      )
    );

    assert.equal(fulfilled, 1);
    assert.equal(rejected.length, 1);
  });
});
