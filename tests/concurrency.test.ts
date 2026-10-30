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

const TAG = `concurrency-${Date.now()}`;
const BUYERS = 10;
const PAY_ON_DELIVERY = "bayar_di_tempat"; // tanpa tenggat bayar, jadi tidak menjadwalkan job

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
  const userIds = [ownerId, ...buyerIds];
  await prisma.rentalTransaction.deleteMany({ where: { user_id: { in: userIds } } });
  await prisma.saleTransaction.deleteMany({ where: { user_id: { in: userIds } } });
  await prisma.product.deleteMany({ where: { owner_id: ownerId } });
  await prisma.user.deleteMany({ where: { user_id: { in: userIds } } });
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
