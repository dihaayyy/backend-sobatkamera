import prisma from "../config/prisma.js";

// Get all products with filtering
export const getAllProducts = async (filters = {}) => {
  const {
    page = 1,
    limit = 10,
    search,
    min_price_sewa,
    max_price_sewa,
    min_price_jual,
    max_price_jual,
    status,
    owner_id,
  } = filters;

  const skip = (page - 1) * Number(limit);
  const where = {};

  // Search by camera name or description
  if (search) {
    where.OR = [
      { nama_kamera: { contains: search, mode: "insensitive" } },
      { deskripsi: { contains: search, mode: "insensitive" } },
    ];
  }

  // Filter by rental price range
  if (min_price_sewa || max_price_sewa) {
    where.harga_sewa_per_hari = {};
    if (min_price_sewa) where.harga_sewa_per_hari.gte = Number(min_price_sewa);
    if (max_price_sewa) where.harga_sewa_per_hari.lte = Number(max_price_sewa);
  }

  // Filter by sale price range
  if (min_price_jual || max_price_jual) {
    where.harga_jual = {};
    if (min_price_jual) where.harga_jual.gte = Number(min_price_jual);
    if (max_price_jual) where.harga_jual.lte = Number(max_price_jual);
  }

  // Filter by status
  if (status) {
    where.status = status;
  }

  // Filter by owner
  if (owner_id) {
    where.owner_id = owner_id;
  }

  const [products, totalProducts] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        owner: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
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
      },
      orderBy: { created_at: "desc" },
      skip,
      take: Number(limit),
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products,
    meta: {
      total: totalProducts,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalProducts / Number(limit)),
    },
  };
};

// Get product by ID
export const getProductById = async (id) => {
  const product = await prisma.product.findUnique({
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

  if (!product) {
    throw new Error("Product not found");
  }

  return product;
};

// Create new product
export const createProduct = async (productData) => {
  // Validate owner exists
  const owner = await prisma.user.findUnique({
    where: { user_id: productData.owner_id },
  });

  if (!owner) {
    throw new Error("Owner not found");
  }

  const product = await prisma.product.create({
    data: {
      nama_kamera: productData.nama_kamera,
      deskripsi: productData.deskripsi,
      stok_sewa: productData.stok_sewa,
      stok_jual: productData.stok_jual,
      harga_sewa_per_hari: productData.harga_sewa_per_hari,
      harga_jual: productData.harga_jual,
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

  return product;
};

// Update existing product
export const updateProduct = async (id, productData, userId, userRole) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new Error("Product not found");
  }

  // Check authorization (owner or admin can update)
  if (product.owner_id !== userId && userRole !== "ADMIN") {
    throw new Error("Unauthorized to update this product");
  }

  const updatedProduct = await prisma.product.update({
    where: { product_id: id },
    data: productData,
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

  return updatedProduct;
};

// Delete product
export const deleteProduct = async (id, userId, userRole) => {
  // Check if product exists
  const product = await prisma.product.findUnique({
    where: { product_id: id },
    include: { owner: true },
  });

  if (!product) {
    throw new Error("Product not found");
  }

  // Check authorization (owner or admin can delete)
  if (product.owner_id !== userId && userRole !== "ADMIN") {
    throw new Error("Unauthorized to delete this product");
  }

  await prisma.product.delete({
    where: { product_id: id },
  });

  return true;
};

// Get products by owner
export const getProductsByOwner = async (ownerId, filters = {}) => {
  const { page = 1, limit = 10, status } = filters;
  const skip = (page - 1) * Number(limit);
  const where = { owner_id: ownerId };

  if (status) {
    where.status = status;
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
      take: Number(limit),
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products,
    meta: {
      total: totalProducts,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalProducts / Number(limit)),
    },
  };
};

// Admin function to update product status
export const updateProductStatus = async (id, status) => {
  const product = await prisma.product.findUnique({
    where: { product_id: id },
  });

  if (!product) {
    throw new Error("Product not found");
  }

  const updatedProduct = await prisma.product.update({
    where: { product_id: id },
    data: { status },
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

  return updatedProduct;
};
