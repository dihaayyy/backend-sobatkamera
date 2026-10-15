import type { Request, Response } from "express";
import type { QueryParams } from "../types/express.js";
import {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getProductsByOwner,
  updateProductStatus,
} from "../services/product.service.js";
import { response } from "../utils/response.js";
import type { Prisma } from "@prisma/client";

// GET: Get all products with filtering and pagination
export const getAllProductsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      search: query.search,
      kategori: query.kategori,
      kota: query.kota,
      min_price_sewa: query.min_price_sewa,
      max_price_sewa: query.max_price_sewa,
      min_price_jual: query.min_price_jual,
      max_price_jual: query.max_price_jual,
      status: query.status,
      owner_id: query.owner_id,
    };

    const result = await getAllProducts(filters, req.user);

    return response.success(res, result, "Products retrieved successfully");
  } catch (error) {
    console.error("Error getting products:", error);
    return response.error(res, "Failed to get products", 500, error.message);
  }
};

// GET: Get product by ID
export const getProductByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const product = await getProductById(id, req.user);

    return response.success(res, product, "Product retrieved successfully");
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error getting product:", error);
    return response.error(res, "Failed to get product", 500, error.message);
  }
};

// POST: Create new product
export const createProductController = async (req: Request, res: Response) => {
  try {
    const {
      nama_kamera,
      deskripsi,
      kategori,
      gambar,
      kota,
      stok_sewa,
      stok_jual,
      harga_sewa_per_hari,
      harga_jual,
    } = req.body;

    // Get owner_id from authenticated user
    const owner_id = req.user!.userId;

    const productData = {
      nama_kamera,
      deskripsi,
      kategori,
      gambar,
      kota,
      stok_sewa: parseInt(stok_sewa),
      stok_jual: parseInt(stok_jual),
      harga_sewa_per_hari: harga_sewa_per_hari
        ? parseFloat(harga_sewa_per_hari)
        : null,
      harga_jual: harga_jual ? parseFloat(harga_jual) : null,
      owner_id,
    };

    const product = await createProduct(productData);

    return response.success(
      res,
      product,
      "Product created successfully. Please wait for verification.",
      201
    );
  } catch (error) {
    if (error.message === "Owner not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error creating product:", error);
    return response.error(res, "Failed to create product", 500, error.message);
  }
};

// PUT: Update product
export const updateProductController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Filter out undefined values
    const updateData: Prisma.ProductUpdateInput = {};
    const allowedFields = [
      "nama_kamera",
      "deskripsi",
      "kategori",
      "gambar",
      "kota",
      "stok_sewa",
      "stok_jual",
      "harga_sewa_per_hari",
      "harga_jual",
    ] as const;

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        if (field === "stok_sewa" || field === "stok_jual") {
          updateData[field] = parseInt(req.body[field]);
        } else if (field === "harga_sewa_per_hari" || field === "harga_jual") {
          updateData[field] = req.body[field]
            ? parseFloat(req.body[field])
            : null;
        } else {
          updateData[field] = req.body[field];
        }
      }
    });

    const product = await updateProduct(id, updateData, userId, userRole);

    return response.success(res, product, "Product updated successfully");
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to update this product") {
      return response.error(res, error.message, 403);
    }
    console.error("Error updating product:", error);
    return response.error(res, "Failed to update product", 500, error.message);
  }
};

// DELETE: Delete product
export const deleteProductController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    await deleteProduct(id, userId, userRole);

    return response.success(res, null, "Product deleted successfully");
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    if (error.message === "Unauthorized to delete this product") {
      return response.error(res, error.message, 403);
    }
    console.error("Error deleting product:", error);
    return response.error(res, "Failed to delete product", 500, error.message);
  }
};

// GET: Get products by owner (authenticated user's products)
export const getMyProductsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const ownerId = req.user!.userId;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      status: query.status,
    };

    const result = await getProductsByOwner(ownerId, filters);

    return response.success(
      res,
      result,
      "User products retrieved successfully"
    );
  } catch (error) {
    console.error("Error getting user products:", error);
    return response.error(
      res,
      "Failed to get user products",
      500,
      error.message
    );
  }
};

// PUT: Update product status (Admin only)
export const updateProductStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["pending_verification", "published"].includes(status)) {
      return response.error(
        res,
        "Invalid status. Must be 'pending_verification' or 'published'",
        400
      );
    }

    const product = await updateProductStatus(id, status);

    return response.success(
      res,
      product,
      "Product status updated successfully"
    );
  } catch (error) {
    if (error.message === "Product not found") {
      return response.error(res, error.message, 404);
    }
    console.error("Error updating product status:", error);
    return response.error(
      res,
      "Failed to update product status",
      500,
      error.message
    );
  }
};
