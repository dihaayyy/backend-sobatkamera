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
import { sendServiceError } from "../utils/serviceError.js";
import type { Prisma } from "@prisma/client";
import { parseBuyerLocation } from "../utils/geo.js";
import type { UpdateProductStatusInput } from "../models/product.model.js";

const DIMENSION_FIELDS = ["panjang_cm", "lebar_cm", "tinggi_cm"] as const;

// Berat & dimensi untuk ongkir (sudah divalidasi zod)
// null = kosongkan dimensi
const shippingFieldsOf = (body: Record<string, unknown>) => {
  const fields: { berat_gram?: number } & Partial<
    Record<(typeof DIMENSION_FIELDS)[number], number | null>
  > = {};
  if (typeof body.berat_gram === "number") fields.berat_gram = body.berat_gram;
  for (const field of DIMENSION_FIELDS) {
    if (body[field] !== undefined) fields[field] = body[field] as number | null;
  }
  return fields;
};

// GET: Get all products with filtering and pagination
export const getAllProductsController = async (req: Request, res: Response) => {
  try {
    const query = req.query as QueryParams;
    const filters = {
      page: query.page || 1,
      limit: query.limit || 10,
      search: query.search,
      kategori: query.kategori,
      provinsi: query.provinsi,
      kota: query.kota,
      min_price_sewa: query.min_price_sewa,
      max_price_sewa: query.max_price_sewa,
      min_price_jual: query.min_price_jual,
      max_price_jual: query.max_price_jual,
      status: query.status,
      owner_id: query.owner_id,
      buyer: parseBuyerLocation(query),
      dalam_jangkauan: query.dalam_jangkauan === "true",
    };

    const result = await getAllProducts(filters, req.user);

    return response.success(res, result, "Products retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get products");
  }
};

// GET: Get product by ID
export const getProductByIdController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const product = await getProductById(
      id,
      req.user,
      parseBuyerLocation(req.query as QueryParams)
    );

    return response.success(res, product, "Product retrieved successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to get product");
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
      stok_sewa: parseInt(stok_sewa),
      stok_jual: parseInt(stok_jual),
      harga_sewa_per_hari: harga_sewa_per_hari
        ? parseFloat(harga_sewa_per_hari)
        : null,
      harga_jual: harga_jual ? parseFloat(harga_jual) : null,
      ...shippingFieldsOf(req.body),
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
    return sendServiceError(res, error, "Failed to create product");
  }
};

// PUT: Update product
export const updateProductController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.userId;
    const userRole = req.user!.role;

    // Filter out undefined values
    const updateData: Prisma.ProductUpdateManyMutationInput = {};
    const allowedFields = [
      "nama_kamera",
      "deskripsi",
      "kategori",
      "gambar",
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

    const product = await updateProduct(
      id,
      { ...updateData, ...shippingFieldsOf(req.body) },
      new Date(req.body.expected_updated_at),
      userId,
      userRole
    );

    return response.success(res, product, "Product updated successfully");
  } catch (error) {
    return sendServiceError(res, error, "Failed to update product");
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
    return sendServiceError(res, error, "Failed to delete product");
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
    return sendServiceError(res, error, "Failed to get user products");
  }
};

// PUT: Update product status (Admin only)
export const updateProductStatusController = async (req: Request<{ id: string }>, res: Response) => {
  try {
    const { id } = req.params;
    const input: UpdateProductStatusInput =
      req.body.status === "rejected"
        ? { status: "rejected", rejection_reason: req.body.rejection_reason.trim() }
        : { status: "published" };

    const product = await updateProductStatus(id, input);

    return response.success(
      res,
      product,
      "Product status updated successfully"
    );
  } catch (error) {
    return sendServiceError(res, error, "Failed to update product status");
  }
};
