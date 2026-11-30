import type { Prisma, Product, ProductVerificationStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import { getPagination, pageMeta } from "../utils/pagination.js";
import { ConflictError, NotFoundError } from "../errors/AppError.js";
import type { AuthUser } from "../types/express.js";
import { assertAccess, canManageProduct } from "../utils/access.js";
import {
  getCachedProducts,
  hashCacheKey,
  invalidateProductCache,
} from "./productCache.service.js";
import { assertActiveStore, storeSummarySelect } from "./store.service.js";
import { rentalReach, type Coordinates } from "../utils/geo.js";
import {
  createNotification,
  notifyAdminsProductPendingReview,
} from "./notification.service.js";
import type { UpdateProductStatusInput } from "../models/product.model.js";

export interface ProductFilters {
  page?: number | string;
  limit?: number | string;
  search?: string;
  kategori?: string;
  provinsi?: string;
  kota?: string;
  min_price_sewa?: string;
  max_price_sewa?: string;
  min_price_jual?: string;
  max_price_jual?: string;
  status?: string;
  owner_id?: string;
  buyer?: Coordinates;
  dalam_jangkauan?: boolean;
}

export interface CreateProductData {
  nama_kamera: string;
  deskripsi?: string;
  kategori?: string;
  gambar?: string;
  stok_sewa: number;
  stok_jual: number;
  harga_sewa_per_hari: number | null;
  harga_jual: number | null;
  berat_gram?: number | null;
  panjang_cm?: number | null;
  lebar_cm?: number | null;
  tinggi_cm?: number | null;
  owner_id: string;
}

export const buyerOrderProductSelect = {
  product_id: true,
  nama_kamera: true,
  gambar: true,
  owner: {
    select: {
      user_id: true,
      name: true,
      store: {
        select: { nama_toko: true, slug: true, kota: true, alamat: true, no_whatsapp: true },
      },
    },
  },
} satisfies Prisma.ProductSelect;

const productListInclude = {
  owner: {
    select: {
      user_id: true,
      name: true,
      fullname: true,
      store: { select: storeSummarySelect },
    },
  },
  reviews: {
    select: {
      review_id: true,
      rating: true,
      comment: true,
      created_at: true,
      user: {
        select: {
          name: true,
          fullname: true,
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductWithStore = { owner: { store: Parameters<typeof rentalReach>[0] } };

// Tambahkan jarak ke toko & status jangkauan sewa (null kalau lokasi pembeli tidak diketahui)
const withRentalReach = <T extends ProductWithStore>(product: T, buyer?: Coordinates) => ({
  ...product,
  ...rentalReach(product.owner.store, buyer),
});

const getProductsNearBuyer = async (
  where: Prisma.ProductWhereInput,
  buyer: Coordinates,
  onlyReachable: boolean,
  skip: number,
  take: number
) => {
  const stores = await prisma.store.findMany({
    where: { latitude: { not: null }, longitude: { not: null } },
    select: { owner_id: true, latitude: true, longitude: true, radius_sewa_km: true },
  });
  const reachByOwner = new Map(stores.map((store) => [store.owner_id, rentalReach(store, buyer)]));

  const conditions: Prisma.ProductWhereInput[] = [where];
  if (onlyReachable) {
    const reachableOwners = stores
      .filter((store) => reachByOwner.get(store.owner_id)?.dalam_jangkauan_sewa)
      .map((store) => store.owner_id);
    conditions.push({
      owner_id: { in: reachableOwners },
      stok_sewa: { gt: 0 },
      harga_sewa_per_hari: { not: null },
    });
  }

  const candidates = await prisma.product.findMany({
    where: { AND: conditions },
    select: { product_id: true, owner_id: true },
    // Urutan awal terbaru dulu; sort di bawah stabil, jadi jarak yang sama tetap terbaru dulu
    orderBy: { created_at: "desc" },
  });
  // Toko tanpa titik lokasi ditaruh paling akhir
  const distanceOf = (ownerId: string) => reachByOwner.get(ownerId)?.jarak_km ?? Infinity;
  candidates.sort((a, b) => distanceOf(a.owner_id) - distanceOf(b.owner_id));

  const pageIds = candidates.slice(skip, skip + take).map((product) => product.product_id);
  const pageProducts = await prisma.product.findMany({
    where: { product_id: { in: pageIds } },
    include: productListInclude,
  });
  const byId = new Map(pageProducts.map((product) => [product.product_id, product]));

  return {
    // Produk bisa saja terhapus di antara dua query; lewati saja
    products: pageIds.flatMap((id) => byId.get(id) ?? []),
    total: candidates.length,
  };
};

// Get all products with filtering
// Non-admin viewers only see published products
export const getAllProducts = async (
  filters: ProductFilters = {},
  viewer?: AuthUser
) => {
  const {
    page = 1,
    limit = 10,
    search,
    kategori,
    provinsi,
    kota,
    min_price_sewa,
    max_price_sewa,
    min_price_jual,
    max_price_jual,
    status,
    owner_id,
    buyer,
    dalam_jangkauan = false,
  } = filters;

  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ProductWhereInput = {};

  // Search by camera name or description
  if (search) {
    where.OR = [
      { nama_kamera: { contains: search, mode: "insensitive" } },
      { deskripsi: { contains: search, mode: "insensitive" } },
    ];
  }

  // Filter by category
  if (kategori) {
    where.kategori = { equals: kategori, mode: "insensitive" };
  }

  // Filter by store location
  if (provinsi || kota) {
    where.owner = {
      store: {
        is: {
          ...(provinsi && { provinsi: { equals: provinsi, mode: "insensitive" } }),
          ...(kota && { kota: { equals: kota, mode: "insensitive" } }),
        },
      },
    };
  }

  // Filter by rental price range
  if (min_price_sewa || max_price_sewa) {
    const hargaSewa: Prisma.DecimalNullableFilter = {};
    if (min_price_sewa) hargaSewa.gte = Number(min_price_sewa);
    if (max_price_sewa) hargaSewa.lte = Number(max_price_sewa);
    where.harga_sewa_per_hari = hargaSewa;
  }

  // Filter by sale price range
  if (min_price_jual || max_price_jual) {
    const hargaJual: Prisma.DecimalNullableFilter = {};
    if (min_price_jual) hargaJual.gte = Number(min_price_jual);
    if (max_price_jual) hargaJual.lte = Number(max_price_jual);
    where.harga_jual = hargaJual;
  }

  // Filter by status (only admin can see non-published products)
  if (viewer?.role !== "ADMIN") {
    where.status = "published";
  } else if (status) {
    where.status = status as ProductVerificationStatus;
  }

  // Filter by owner
  if (owner_id) {
    where.owner_id = owner_id;
  }

  let products;
  let totalProducts;
  if (buyer) {
    // Tidak di-cache: urutannya berbeda untuk setiap lokasi pembeli
    ({ products, total: totalProducts } = await getProductsNearBuyer(
      where,
      buyer,
      dalam_jangkauan,
      skip,
      take
    ));
  } else {
    // Kunci cache dari query akhir, jadi tampilan admin & publik otomatis terpisah
    const cacheKey = `list:${hashCacheKey({ where, skip, take })}`;
    [products, totalProducts] = await getCachedProducts(cacheKey, () =>
      Promise.all([
        prisma.product.findMany({
          where,
          include: productListInclude,
          orderBy: { created_at: "desc" },
          skip,
          take,
        }),
        prisma.product.count({ where }),
      ])
    );
  }

  return {
    products: products.map((product) => withRentalReach(product, buyer)),
    meta: pageMeta(totalProducts, currentPage, take),
  };
};

const loadProductDetail = (id: string) =>
  prisma.product.findUnique({
    where: { product_id: id },
    include: {
      owner: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          store: { select: storeSummarySelect },
        },
      },
      reviews: {
        include: {
          user: {
            select: {
              name: true,
              fullname: true,
            },
          },
        },
        orderBy: { created_at: "desc" },
      },
      rentalTransactions: {
        select: {
          rental_transaction_id: true,
          tanggal_mulai: true,
          tanggal_selesai: true,
          status: true,
        },
      },
      saleTransactions: {
        select: {
          sale_transaction_id: true,
          status: true,
          created_at: true,
        },
      },
    },
  });

// Get product by ID
// Non-published products are only visible to their owner or an admin
export const getProductById = async (
  id: string,
  viewer?: AuthUser,
  buyer?: Coordinates
) => {
  // Yang di-cache data mentahnya; cek visibilitas di bawah tetap per viewer
  const product = await getCachedProducts(`detail:${id}`, () =>
    loadProductDetail(id)
  );

  const canViewUnpublished =
    viewer !== undefined && product !== null && canManageProduct(viewer, product);

  if (!product || (product.status !== "published" && !canViewUnpublished)) {
    throw new NotFoundError("Product not found");
  }

  // Jarak dihitung setelah cache, karena berbeda untuk setiap pembeli
  return withRentalReach(product, buyer);
};

// Create new product
export const createProduct = async (productData: CreateProductData) => {
  // Validate owner exists
  const owner = await prisma.user.findUnique({
    where: { user_id: productData.owner_id },
  });

  if (!owner) {
    throw new NotFoundError("Owner not found");
  }

  // Hanya penjual dengan toko aktif yang boleh menambah produk
  await assertActiveStore(productData.owner_id);

  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        nama_kamera: productData.nama_kamera,
        deskripsi: productData.deskripsi,
        kategori: productData.kategori,
        gambar: productData.gambar,
        stok_sewa: productData.stok_sewa,
        stok_jual: productData.stok_jual,
        harga_sewa_per_hari: productData.harga_sewa_per_hari,
        harga_jual: productData.harga_jual,
        // Tidak diisi = default database (1 kg)
        berat_gram: productData.berat_gram ?? undefined,
        panjang_cm: productData.panjang_cm,
        lebar_cm: productData.lebar_cm,
        tinggi_cm: productData.tinggi_cm,
        owner_id: productData.owner_id,
        status: "pending_verification", // Default status
      },
      include: {
        owner: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
      },
    });

    // Admin perlu tahu ada produk baru yang menunggu verifikasi
    await notifyAdminsProductPendingReview(created, false, tx);
    return created;
  });

  // Belum tayang untuk publik, tapi daftar milik admin ikut berubah
  await invalidateProductCache();

  return product;
};

const REVIEWED_FIELDS = ["nama_kamera", "deskripsi", "kategori", "gambar"] as const;

const needsReverification = (
  current: Pick<Product, (typeof REVIEWED_FIELDS)[number] | "status">,
  changes: Prisma.ProductUpdateManyMutationInput
) => {
  if (current.status === "pending_verification") return false;
  return REVIEWED_FIELDS.some(
    (field) => changes[field] !== undefined && changes[field] !== current[field]
  );
};

// Update existing product.
export const updateProduct = async (
  id: string,
  productData: Prisma.ProductUpdateManyMutationInput,
  expectedUpdatedAt: Date,
  userId: string,
  userRole: string
) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  // Check authorization (owner or admin can update)
  assertAccess(
    canManageProduct({ userId, role: userRole }, product),
    "Unauthorized to update this product"
  );

  // Penjual mengubah isi yang dicek admin -> produk harus diverifikasi ulang.
  const data: Prisma.ProductUpdateManyMutationInput = { ...productData };
  if (userRole !== "ADMIN" && needsReverification(product, productData)) {
    data.status = "pending_verification";
  }

  const { count } = await prisma.product.updateMany({
    where: { product_id: id, updated_at: expectedUpdatedAt },
    data,
  });
  if (count === 0) {
    throw new ConflictError(
      "Product has changed since you opened it. Reload to see the latest data."
    );
  }

  if (data.status === "pending_verification" && product.status !== "pending_verification") {
    await notifyAdminsProductPendingReview(product, true);
  }

  const updatedProduct = await prisma.product.findUniqueOrThrow({
    where: { product_id: id },
    include: {
      owner: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
    },
  });

  await invalidateProductCache();

  return updatedProduct;
};

// Delete product
export const deleteProduct = async (
  id: string,
  userId: string,
  userRole: string
) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new NotFoundError("Product not found");
  }

  // Check authorization (owner or admin can delete)
  assertAccess(
    canManageProduct({ userId, role: userRole }, product),
    "Unauthorized to delete this product"
  );

  await prisma.product.delete({
    where: { product_id: id },
  });

  await invalidateProductCache();

  return true;
};

// Get products by owner
export const getProductsByOwner = async (
  ownerId: string,
  filters: ProductFilters = {}
) => {
  const { page = 1, limit = 10, status } = filters;
  const { currentPage, take, skip } = getPagination(page, limit);
  const where: Prisma.ProductWhereInput = { owner_id: ownerId };

  if (status) {
    where.status = status as ProductVerificationStatus;
  }

  const [products, totalProducts] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        reviews: {
          select: {
            rating: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products,
    meta: pageMeta(totalProducts, currentPage, take),
  };
};

// Admin: tayangkan atau tolak produk (dengan alasan), lalu beri tahu penjual.
export const updateProductStatus = async (id: string, input: UpdateProductStatusInput) => {
  const updatedProduct = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { product_id: id },
    });

    if (!product) {
      throw new NotFoundError("Product not found");
    }

    const rejected = input.status === "rejected";
    const updated = await tx.product.update({
      where: { product_id: id },
      data: {
        status: input.status,
        rejection_reason: rejected ? input.rejection_reason : null,
      },
      include: {
        owner: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
      },
    });

    // Tidak kirim notifikasi kalau statusnya sama (mis. admin mengklik "Verifikasi" dua kali)
    if (product.status !== input.status) {
      await createNotification(
        {
          user_id: product.owner_id,
          product_id: product.product_id,
          type: rejected ? "product_rejected" : "product_published",
          transaction_type: null,
          note: rejected ? input.rejection_reason : undefined,
        },
        tx
      );
    }

    return updated;
  });

  await invalidateProductCache();

  return updatedProduct;
};
