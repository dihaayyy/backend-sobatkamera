import prisma from "../config/prisma.js";

// Get all rental transactions with filtering
// Get all rental transactions with filtering
export const getAllRentals = async (filters = {}) => {
  const {
    page = 1,
    limit = 10,
    status,
    deposit_status,
    user_id,
    product_id,
    start_date,
    end_date,
    payment_method, // ✅ TAMBAHAN BARU
  } = filters;

  const skip = (page - 1) * Number(limit);
  const where = {};

  // Filter by status
  if (status) {
    where.status = status;
  }

  // Filter by deposit status
  if (deposit_status) {
    where.deposit_status = deposit_status;
  }

  // Filter by user
  if (user_id) {
    where.user_id = user_id;
  }

  // Filter by product
  if (product_id) {
    where.product_id = product_id;
  }

  // Filter by payment method ✅ TAMBAHAN BARU
  if (payment_method) {
    where.payment_method = { contains: payment_method, mode: "insensitive" };
  }

  // Filter by date range
  if (start_date || end_date) {
    where.tanggal_mulai = {};
    if (start_date) where.tanggal_mulai.gte = new Date(start_date);
    if (end_date) where.tanggal_mulai.lte = new Date(end_date);
  }

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_sewa_per_hari: true,
            stok_sewa: true,
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take: Number(limit),
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalRentals / Number(limit)),
    },
  };
};

// Get rental transaction by ID
export const getRentalById = async (id) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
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
      },
    },
  });

  if (!rental) {
    throw new Error("Rental transaction not found");
  }

  return rental;
};

// Create new rental transaction
export const createRental = async (rentalData, userId) => {
  // Validate product exists and has rental stock
  const product = await prisma.product.findUnique({
    where: { product_id: rentalData.product_id },
    include: { owner: true },
  });

  if (!product) {
    throw new Error("Product not found");
  }

  if (product.status !== "published") {
    throw new Error("Product is not available for rental");
  }

  if (product.stok_sewa <= 0) {
    throw new Error("Product is out of stock for rental");
  }

  if (!product.harga_sewa_per_hari) {
    throw new Error("Product is not available for rental");
  }

  // Check if user is trying to rent their own product
  if (product.owner_id === userId) {
    throw new Error("You cannot rent your own product");
  }

  // Calculate rental duration and total price
  const startDate = new Date(rentalData.tanggal_mulai);
  const endDate = new Date(rentalData.tanggal_selesai);
  const rentalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));
  const totalHarga = product.harga_sewa_per_hari * rentalDays;

  // Check for overlapping rentals (optional - for preventing double booking)
  const overlappingRental = await prisma.rentalTransaction.findFirst({
    where: {
      product_id: rentalData.product_id,
      status: {
        in: ["pending", "confirmed"],
      },
      OR: [
        {
          tanggal_mulai: {
            lte: endDate,
          },
          tanggal_selesai: {
            gte: startDate,
          },
        },
      ],
    },
  });

  if (overlappingRental) {
    throw new Error("Product is already booked for the selected dates");
  }

  const result = await prisma.$transaction(async (tx) => {
    // 1. Create rental transaction
    const rental = await tx.rentalTransaction.create({
      data: {
        product_id: rentalData.product_id,
        user_id: userId,
        tanggal_mulai: startDate,
        tanggal_selesai: endDate,
        total_harga: totalHarga,
        deposit_amount: rentalData.deposit_amount || totalHarga * 0.3,
        payment_method: rentalData.payment_method || null,
        status: "pending",
        deposit_status: "pending",
      },
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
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
        },
      },
    });

    await tx.product.update({
      where: { product_id: rentalData.product_id },
      data: {
        stok_sewa: {
          decrement: 1, // Kurangi stok rental sebanyak 1
        },
      },
    });

    return rental;
  });

  return result;
};

// Update rental transaction
export const updateRental = async (id, rentalData, userId, userRole) => {
  // Check if rental exists
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: true,
      product: { include: { owner: true } },
    },
  });

  if (!rental) {
    throw new Error("Rental transaction not found");
  }

  // Check authorization (renter, product owner, or admin can update)
  const isRenter = rental.user_id === userId;
  const isProductOwner = rental.product.owner_id === userId;
  const isAdmin = userRole === "ADMIN";

  if (!isRenter && !isProductOwner && !isAdmin) {
    throw new Error("Unauthorized to update this rental");
  }

  // Prevent updates if rental is completed or cancelled
  if (rental.status === "completed" || rental.status === "cancelled") {
    throw new Error("Cannot update completed or cancelled rental");
  }

  const updateData = {};
  const allowedFields = [
    "tanggal_mulai",
    "tanggal_selesai",
    "deposit_amount",
    "payment_method", // ✅ TAMBAHAN BARU
    "status",
    "deposit_status",
  ];

  allowedFields.forEach((field) => {
    if (rentalData[field] !== undefined) {
      if (field === "deposit_amount") {
        updateData[field] = parseFloat(rentalData[field]);
      } else {
        updateData[field] = rentalData[field];
      }
    }
  });

  // Recalculate total price if dates are updated
  if (updateData.tanggal_mulai || updateData.tanggal_selesai) {
    const startDate = new Date(
      updateData.tanggal_mulai || rental.tanggal_mulai
    );
    const endDate = new Date(
      updateData.tanggal_selesai || rental.tanggal_selesai
    );
    const rentalDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));
    updateData.total_harga = rental.product.harga_sewa_per_hari * rentalDays;

    if (updateData.tanggal_mulai) updateData.tanggal_mulai = startDate;
    if (updateData.tanggal_selesai) updateData.tanggal_selesai = endDate;
  }

  const updatedRental = await prisma.rentalTransaction.update({
    where: { rental_transaction_id: id },
    data: updateData,
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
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
      },
    },
  });

  return updatedRental;
};

// Cancel rental transaction
export const cancelRental = async (id, userId, userRole) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
    include: {
      user: true,
      product: { include: { owner: true } },
    },
  });

  if (!rental) {
    throw new Error("Rental transaction not found");
  }

  // Check authorization
  const isRenter = rental.user_id === userId;
  const isProductOwner = rental.product.owner_id === userId;
  const isAdmin = userRole === "ADMIN";

  if (!isRenter && !isProductOwner && !isAdmin) {
    throw new Error("Unauthorized to cancel this rental");
  }

  // Check if rental can be cancelled
  if (rental.status === "completed" || rental.status === "cancelled") {
    throw new Error("Rental is already completed or cancelled");
  }

  const cancelledRental = await prisma.rentalTransaction.update({
    where: { rental_transaction_id: id },
    data: {
      status: "cancelled",
      deposit_status: rental.deposit_status === "paid" ? "refunded" : "pending",
    },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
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
      },
    },
  });

  return cancelledRental;
};

// Get user's rental history
export const getUserRentals = async (userId, filters = {}) => {
  const { page = 1, limit = 10, status, deposit_status } = filters;
  const skip = (page - 1) * Number(limit);
  const where = { user_id: userId };

  if (status) where.status = status;
  if (deposit_status) where.deposit_status = deposit_status;

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_sewa_per_hari: true,
            owner: {
              select: {
                user_id: true,
                name: true,
                fullname: true,
                email: true,
              },
            },
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take: Number(limit),
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalRentals / Number(limit)),
    },
  };
};

// Get rentals for user's products (as owner)
export const getOwnerRentals = async (ownerId, filters = {}) => {
  const { page = 1, limit = 10, status, deposit_status } = filters;
  const skip = (page - 1) * Number(limit);

  const where = {
    product: {
      owner_id: ownerId,
    },
  };

  if (status) where.status = status;
  if (deposit_status) where.deposit_status = deposit_status;

  const [rentals, totalRentals] = await Promise.all([
    prisma.rentalTransaction.findMany({
      where,
      include: {
        user: {
          select: {
            user_id: true,
            name: true,
            fullname: true,
            email: true,
          },
        },
        product: {
          select: {
            product_id: true,
            nama_kamera: true,
            deskripsi: true,
            harga_sewa_per_hari: true,
          },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take: Number(limit),
    }),
    prisma.rentalTransaction.count({ where }),
  ]);

  return {
    rentals,
    meta: {
      total: totalRentals,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(totalRentals / Number(limit)),
    },
  };
};

// Update rental status (Admin/Owner only)
export const updateRentalStatus = async (id, status) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new Error("Rental transaction not found");
  }

  const updatedRental = await prisma.rentalTransaction.update({
    where: { rental_transaction_id: id },
    data: { status },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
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
      },
    },
  });

  return updatedRental;
};

// Update deposit status (Admin/Owner only)
export const updateDepositStatus = async (id, depositStatus) => {
  const rental = await prisma.rentalTransaction.findUnique({
    where: { rental_transaction_id: id },
  });

  if (!rental) {
    throw new Error("Rental transaction not found");
  }

  const updatedRental = await prisma.rentalTransaction.update({
    where: { rental_transaction_id: id },
    data: { deposit_status: depositStatus },
    include: {
      user: {
        select: {
          user_id: true,
          name: true,
          fullname: true,
          email: true,
        },
      },
      product: {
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
      },
    },
  });

  return updatedRental;
};
