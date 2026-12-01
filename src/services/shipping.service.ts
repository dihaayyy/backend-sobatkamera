import { randomUUID } from "node:crypto";
import { Prisma, type ShippingStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  getShippingProvider,
  isMockShipping,
  isValidWebhookSignature,
  signWebhookBody,
  SHIPPING_PROVIDER_NAME,
  type ShippingPlace,
  type ShippingRate,
} from "../config/shipping.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../errors/AppError.js";
import {
  shippingWebhookSchema,
  type CourierChoice,
  type ShippingRatesInput,
  type ShippingWebhookPayload,
} from "../models/shipping.model.js";
import { cancelPaymentExpiry, enqueueShipmentEvent } from "../queues/producers.js";
import { assertAccess, isSelfOrAdmin, type Actor } from "../utils/access.js";
import type { Coordinates } from "../utils/geo.js";
import { isCodCourier, isOnlinePayment } from "../utils/payment.js";
import { createNotification } from "./notification.service.js";
import { expireUnpaidPayment } from "./payment.service.js";
import { invalidateProductCache } from "./productCache.service.js";
import { cancelActiveSales } from "./saleCancellation.service.js";

export const shippingProductSelect = {
  berat_gram: true,
  panjang_cm: true,
  lebar_cm: true,
  tinggi_cm: true,
} satisfies Prisma.ProductSelect;

export const shippingStoreSelect = {
  nama_toko: true,
  kode_pos: true,
  latitude: true,
  longitude: true,
} satisfies Prisma.StoreSelect;

type ShippingDimensions = Prisma.ProductGetPayload<{ select: typeof shippingProductSelect }>;
type ShippingStore = Prisma.StoreGetPayload<{ select: typeof shippingStoreSelect }>;

// Berat yang ditagih kurir: berat asli atau berat volume (p x l x t / 6000), mana yang lebih besar
const VOLUMETRIC_DIVISOR = 6000;
export const chargeableWeightGram = (product: ShippingDimensions) => {
  const { panjang_cm: p, lebar_cm: l, tinggi_cm: t } = product;
  const volumetric = p && l && t ? Math.ceil(((p * l * t) / VOLUMETRIC_DIVISOR) * 1000) : 0;
  return Math.max(product.berat_gram, volumetric);
};

const originOf = (store: ShippingStore | null | undefined): ShippingPlace => ({
  postalCode: store?.kode_pos ?? null,
  coords:
    store && store.latitude !== null && store.longitude !== null
      ? { lat: store.latitude, lng: store.longitude }
      : null,
});

const destinationOf = (postalCode: string, location?: Coordinates): ShippingPlace => ({
  postalCode,
  coords: location ?? null,
});

type PackageProduct = ShippingDimensions & {
  owner_id: string;
  harga_jual: Prisma.Decimal | null;
  owner: { store: ShippingStore | null };
};

const groupBySeller = <T extends { product: { owner_id: string } }>(items: T[]) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = item.product.owner_id;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
};

const packageWeight = (items: { quantity: number; product: ShippingDimensions }[]) =>
  items.reduce((sum, item) => sum + chargeableWeightGram(item.product) * item.quantity, 0);

const unitCount = (items: { quantity: number }[]) =>
  items.reduce((sum, item) => sum + item.quantity, 0);


//  Cek ongkir 
export const getShippingRates = async (input: ShippingRatesInput, userId: string) => {
  const items = await prisma.cartItem.findMany({
    where: { cart_item_id: { in: input.cart_item_ids }, user_id: userId, mode: "beli" },
    include: {
      product: {
        select: {
          ...shippingProductSelect,
          owner_id: true,
          owner: { select: { store: { select: shippingStoreSelect } } },
        },
      },
    },
  });
  if (items.length === 0) {
    throw new BadRequestError("Select at least one item to buy for courier delivery");
  }

  const provider = getShippingProvider();
  const destination = destinationOf(input.postal_code, input.buyer_location);
  const packages = [];
  for (const [sellerId, group] of groupBySeller(items)) {
    const store = group[0].product.owner.store;
    const weight = packageWeight(group);
    packages.push({
      seller_id: sellerId,
      store_name: store?.nama_toko ?? null,
      cart_item_ids: group.map((item) => item.cart_item_id),
      item_count: unitCount(group),
      weight_gram: weight,
      rates: await provider.getRates({ origin: originOf(store), destination, weightGram: weight }),
    });
  }

  return { provider: provider.name, packages };
};

// Checkout
export type CourierPackagePlan = {
  sellerId: string;
  cartItemIds: string[];
  weightGram: number;
  rate: ShippingRate;
  goodsTotal: Prisma.Decimal;
};

export const planCourierPackages = async (
  purchases: { cart_item_id: string; quantity: number; product: PackageProduct }[],
  params: {
    couriers: CourierChoice[] | undefined;
    postalCode: string;
    location?: Coordinates;
    paymentMethod: string;
  }
): Promise<CourierPackagePlan[]> => {
  const choices = new Map((params.couriers ?? []).map((choice) => [choice.seller_id, choice]));
  const provider = getShippingProvider();
  const destination = destinationOf(params.postalCode, params.location);

  const plans: CourierPackagePlan[] = [];
  const changes = [];
  for (const [sellerId, group] of groupBySeller(purchases)) {
    const store = group[0].product.owner.store;
    const choice = choices.get(sellerId);
    if (!choice) {
      throw new BadRequestError(
        `Choose a courier for ${store?.nama_toko ?? "every store"} before checking out`
      );
    }

    const weight = packageWeight(group);
    const rates = await provider.getRates({ origin: originOf(store), destination, weightGram: weight });
    const rate = rates.find(
      (option) =>
        option.courier_code === choice.courier_code && option.service_code === choice.service_code
    );
    if (!rate) {
      throw new BadRequestError(
        `${choice.courier_code.toUpperCase()} ${choice.service_code} is not available for this address`
      );
    }
    if (isCodCourier(params.paymentMethod) && !rate.cod) {
      throw new BadRequestError(`${rate.courier_name} ${rate.service_name} does not support COD`);
    }
    if (choice.expected_cost !== undefined && choice.expected_cost !== rate.price) {
      changes.push({
        seller_id: sellerId,
        store_name: store?.nama_toko ?? null,
        courier: `${rate.courier_name} ${rate.service_name}`,
        old_cost: choice.expected_cost,
        new_cost: rate.price,
      });
    }

    plans.push({
      sellerId,
      cartItemIds: group.map((item) => item.cart_item_id),
      weightGram: weight,
      rate,
      goodsTotal: group.reduce(
        (sum, item) => sum.add(new Prisma.Decimal(item.product.harga_jual ?? 0).mul(item.quantity)),
        new Prisma.Decimal(0)
      ),
    });
  }

  if (changes.length > 0) {
    throw new ConflictError("Shipping costs have changed. Please review your order", {
      shipping_changes: changes,
    });
  }
  return plans;
};

export const insertShipment = (
  tx: Prisma.TransactionClient,
  plan: CourierPackagePlan,
  params: {
    buyerId: string;
    address: string;
    postalCode: string;
    location?: Coordinates;
    isCod: boolean;
  }
) =>
  tx.shipment.create({
    data: {
      provider: SHIPPING_PROVIDER_NAME,
      courier_code: plan.rate.courier_code,
      courier_name: plan.rate.courier_name,
      courier_service: plan.rate.service_code,
      courier_service_name: plan.rate.service_name,
      etd: plan.rate.etd,
      shipping_cost: plan.rate.price,
      weight_gram: plan.weightGram,
      is_cod: params.isCod,
      // Kurir menagih harga barang + ongkir ke pembeli
      cod_amount: params.isCod ? plan.goodsTotal.add(plan.rate.price) : null,
      destination_address: params.address,
      destination_postal_code: params.postalCode,
      destination_latitude: params.location?.lat ?? null,
      destination_longitude: params.location?.lng ?? null,
      buyer_id: params.buyerId,
      seller_id: plan.sellerId,
    },
  });

const packageSaleSelect = {
  sale_transaction_id: true,
  product_id: true,
  quantity: true,
  status: true,
  paid_at: true,
  payment_method: true,
  payment_deadline: true,
  payment_id: true,
} satisfies Prisma.SaleTransactionSelect;

const loadPackage = async (shipmentId: string) => {
  const shipment = await prisma.shipment.findUnique({
    where: { shipment_id: shipmentId },
    include: {
      sales: { select: packageSaleSelect, orderBy: { created_at: "asc" } },
      seller: { select: { store: { select: shippingStoreSelect } } },
    },
  });
  if (!shipment) throw new NotFoundError("Shipment not found");
  return shipment;
};

type PackageForNotification = {
  shipment_id: string;
  buyer_id: string;
  sales: { sale_transaction_id: string; product_id: string }[];
};

// Satu notifikasi per paket, ditautkan ke pesanan pertama di paket itu
const notifyBuyerShipment = async (
  tx: Prisma.TransactionClient,
  shipment: PackageForNotification,
  status: ShippingStatus,
  trackingNumber: string | null
) => {
  const first = shipment.sales[0];
  if (!first) return;
  await createNotification(
    {
      user_id: shipment.buyer_id,
      product_id: first.product_id,
      type: "shipping_update",
      transaction_type: "beli",
      shipping_status: status,
      note: trackingNumber ?? undefined,
      sale_transaction_id: first.sale_transaction_id,
    },
    tx
  );
};

// Toko menerima paket: semua pesanannya dikonfirmasi dan order kurir dibuat (resi).
export const confirmPackage = async (shipmentId: string) => {
  const shipment = await loadPackage(shipmentId);
  if (shipment.status !== "awaiting_confirmation") {
    throw new BadRequestError("This package has already been processed");
  }

  const active = shipment.sales.filter((sale) => sale.status !== "cancelled");
  if (active.length === 0 || active.some((sale) => sale.status !== "pending")) {
    throw new BadRequestError("This package can no longer be accepted");
  }
  if (active.some((sale) => sale.payment_deadline && !sale.paid_at)) {
    throw new BadRequestError("Payment must be confirmed before accepting this package");
  }

  const provider = getShippingProvider(shipment.provider);
  const booking = await provider.createShipment({
    shipmentId: shipment.shipment_id,
    courierCode: shipment.courier_code,
    serviceCode: shipment.courier_service,
    origin: originOf(shipment.seller.store),
    destination: {
      address: shipment.destination_address,
      postalCode: shipment.destination_postal_code,
      coords:
        shipment.destination_latitude !== null && shipment.destination_longitude !== null
          ? { lat: shipment.destination_latitude, lng: shipment.destination_longitude }
          : null,
    },
    weightGram: shipment.weight_gram,
    codAmount: shipment.cod_amount ? Number(shipment.cod_amount) : null,
  });

  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.shipment.updateMany({
        where: { shipment_id: shipmentId, status: "awaiting_confirmation" },
        data: {
          status: "booked",
          provider_order_id: booking.providerOrderId,
          tracking_number: booking.trackingNumber,
        },
      });
      if (count === 0) throw new ConflictError("This package has already been processed");

      const moved = await tx.saleTransaction.updateMany({
        where: {
          sale_transaction_id: { in: active.map((sale) => sale.sale_transaction_id) },
          status: "pending",
        },
        data: { status: "confirmed" },
      });
      if (moved.count !== active.length) {
        throw new ConflictError("Some orders in this package have changed. Reload and try again");
      }

      await notifyBuyerShipment(tx, { ...shipment, sales: active }, "booked", booking.trackingNumber);
    });
  } catch (error) {
    await provider.cancelShipment(booking.providerOrderId).catch((cancelError) =>
      console.error(`[shipping] cancel booking ${booking.providerOrderId} failed:`, cancelError)
    );
    throw error;
  }

  await invalidateProductCache();
};

export const cancelPackage = async (shipmentId: string, options: { notifyBuyer: boolean }) => {
  const shipment = await loadPackage(shipmentId);
  if (shipment.status !== "awaiting_confirmation" && shipment.status !== "booked") {
    throw new BadRequestError(
      "The courier has already picked up this package, so it can no longer be cancelled"
    );
  }

  if (shipment.status === "booked" && shipment.provider_order_id) {
    await getShippingProvider(shipment.provider).cancelShipment(shipment.provider_order_id);
  }

  const cancelledIds = await prisma.$transaction(async (tx) => {
    const { count } = await tx.shipment.updateMany({
      where: { shipment_id: shipmentId, status: { in: ["awaiting_confirmation", "booked"] } },
      data: { status: "cancelled" },
    });
    if (count === 0) throw new ConflictError("This package has already changed. Reload and try again");

    const ids = await cancelActiveSales(tx, shipment.sales);
    if (options.notifyBuyer && ids.length > 0) {
      await notifyBuyerShipment(tx, shipment, "cancelled", shipment.tracking_number);
    }
    return ids;
  });

  for (const id of cancelledIds) await cancelPaymentExpiry("sale", id);
  const paymentIds = new Set(shipment.sales.map((sale) => sale.payment_id).filter(Boolean));
  for (const paymentId of paymentIds) await expireUnpaidPayment(paymentId);

  const refundNeeded = shipment.sales.some((sale) => isOnlinePayment(sale.payment_method) && sale.paid_at);
  if (refundNeeded) {
    console.warn(`[shipping] package ${shipmentId} was paid online and cancelled: refund needed`);
  }
  await invalidateProductCache();
};

export const completePackage = async (shipmentId: string) => {
  const shipment = await loadPackage(shipmentId);
  if (shipment.status !== "delivered") {
    throw new BadRequestError("The package must be delivered before completing these orders");
  }
  const active = shipment.sales.filter((sale) => sale.status === "confirmed");
  if (active.length === 0) {
    throw new BadRequestError("Completed or cancelled sales cannot change status");
  }
  if (active.some((sale) => !sale.paid_at)) {
    throw new BadRequestError(
      shipment.is_cod
        ? "Wait until the courier remits the COD payment before completing these orders"
        : "Payment must be confirmed before completing this sale"
    );
  }

  await prisma.saleTransaction.updateMany({
    where: { shipment_id: shipmentId, status: "confirmed" },
    data: { status: "completed" },
  });
  await invalidateProductCache();
};

export const closeEmptyShipment = async (tx: Prisma.TransactionClient, shipmentId: string) => {
  const active = await tx.saleTransaction.count({
    where: { shipment_id: shipmentId, status: { not: "cancelled" } },
  });
  if (active > 0) return;
  await tx.shipment.updateMany({
    where: { shipment_id: shipmentId, status: "awaiting_confirmation" },
    data: { status: "cancelled" },
  });
};

// ---- Webhook agregator ----

// Urutan status pengiriman.
const STATUS_RANK: Record<ShippingStatus, number> = {
  awaiting_confirmation: 0,
  booked: 1,
  picked_up: 2,
  in_transit: 3,
  delivered: 4,
  returned: 5,
  cancelled: 5,
};

export const canTransition = (from: ShippingStatus, to: ShippingStatus) => {
  if (from === "awaiting_confirmation" || from === "returned" || from === "cancelled") return false;
  if (to === "returned") return from === "picked_up" || from === "in_transit";
  if (to === "awaiting_confirmation" || to === "booked" || to === "cancelled") return false;
  return STATUS_RANK[to] > STATUS_RANK[from];
};

export class ShipmentEventNotReadyError extends Error {}

export type ShipmentEventResult = {
  status: ShippingStatus | "cod_remitted";
  applied: boolean;
};

export const processShipmentEvent = async (eventId: string) => {
  const outcome = await prisma.$transaction(async (tx) => {
    // Klaim event: hanya satu pemroses yang berhasil
    const claimed = await tx.shipmentEvent.updateMany({
      where: { event_id: eventId, processed_at: null },
      data: { processed_at: new Date() },
    });
    if (claimed.count === 0) return null;

    const event = await tx.shipmentEvent.findUniqueOrThrow({
      where: { event_id: eventId },
      include: {
        shipment: { include: { sales: { select: packageSaleSelect, orderBy: { created_at: "asc" } } } },
      },
    });
    const { shipment } = event;
    const active = shipment.sales.filter((sale) => sale.status !== "cancelled");

    if (event.status === "cod_remitted") {
      if (!shipment.is_cod || shipment.cod_remitted_at) {
        return { result: { status: "cod_remitted", applied: false } as ShipmentEventResult };
      }
      if (shipment.status !== "delivered") {
        throw new ShipmentEventNotReadyError(`COD for ${shipment.shipment_id} remitted before delivery`);
      }
      await tx.shipment.update({
        where: { shipment_id: shipment.shipment_id },
        data: { cod_remitted_at: event.occurred_at },
      });
      await tx.saleTransaction.updateMany({
        where: { shipment_id: shipment.shipment_id, status: { not: "cancelled" }, paid_at: null },
        data: { paid_at: event.occurred_at },
      });
      return { result: { status: "cod_remitted", applied: true } as ShipmentEventResult };
    }

    const to = event.status as ShippingStatus;
    if (!canTransition(shipment.status, to)) {
      return { result: { status: to, applied: false } as ShipmentEventResult };
    }
    const moved = await tx.shipment.updateMany({
      where: { shipment_id: shipment.shipment_id, status: shipment.status },
      data: { status: to },
    });
    if (moved.count === 0) {
      throw new ShipmentEventNotReadyError(`Shipment ${shipment.shipment_id} changed concurrently`);
    }

    if (to === "returned") {
      await cancelActiveSales(tx, active);
    } else {
      await tx.saleTransaction.updateMany({
        where: { shipment_id: shipment.shipment_id, status: "confirmed" },
        data: { fulfillment_status: to === "delivered" ? "sampai" : "diantar" },
      });
    }

    await notifyBuyerShipment(tx, { ...shipment, sales: active }, to, shipment.tracking_number);

    return {
      result: { status: to, applied: true } as ShipmentEventResult,
      refundNeeded:
        to === "returned" &&
        active.some((sale) => isOnlinePayment(sale.payment_method) && sale.paid_at),
      shipmentId: shipment.shipment_id,
    };
  });

  if (!outcome) return null;
  if (outcome.result.applied && outcome.result.status === "returned") {
    await invalidateProductCache(); // stok kembali
    if (outcome.refundNeeded) {
      console.warn(`[shipping] package ${outcome.shipmentId} returned after online payment: refund needed`);
    }
  }
  return outcome.result;
};

export type RecordedShipmentEvent =
  | { status: "ignored" }
  | { status: "duplicate" | "queued" | "processed"; eventId: string };

// Catat event (idempoten lewat event_id unik), lalu proses lewat worker BullMQ.
// Kalau antrean tidak tersedia, langsung diproses di sini.
const recordShipmentEvent = async (
  payload: ShippingWebhookPayload
): Promise<RecordedShipmentEvent> => {
  const shipment = await prisma.shipment.findUnique({
    where: { provider_order_id: payload.order_id },
    select: { shipment_id: true },
  });
  if (!shipment) {
    console.warn(`[shipping] webhook for unknown order ${payload.order_id} ignored`);
    return { status: "ignored" };
  }

  try {
    await prisma.shipmentEvent.create({
      data: {
        event_id: payload.event_id,
        status: payload.status,
        description: payload.description,
        occurred_at: new Date(payload.occurred_at),
        payload: payload as Prisma.InputJsonValue,
        shipment_id: shipment.shipment_id,
      },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
      throw error;
    }
    // Webhook yang sama dikirim ulang. Sudah diproses: cukup balas OK.
    // Belum (mis. percobaan sebelumnya gagal): antrekan lagi di bawah.
    const existing = await prisma.shipmentEvent.findUnique({
      where: { event_id: payload.event_id },
      select: { processed_at: true },
    });
    if (existing?.processed_at) return { status: "duplicate", eventId: payload.event_id };
  }

  if (await enqueueShipmentEvent(payload.event_id)) {
    return { status: "queued", eventId: payload.event_id };
  }
  await processShipmentEvent(payload.event_id);
  return { status: "processed", eventId: payload.event_id };
};

export const handleShippingWebhook = async (
  rawBody: string | Buffer | undefined,
  signature: string | undefined
) => {
  if (!isValidWebhookSignature(rawBody, signature)) {
    throw new UnauthorizedError("Invalid webhook signature");
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody!.toString());
  } catch {
    throw new BadRequestError("Webhook body must be JSON");
  }
  const parsed = shippingWebhookSchema.safeParse(json);
  if (!parsed.success) throw new BadRequestError("Invalid webhook payload");

  return recordShipmentEvent(parsed.data);
};

// ---- Simulator (hanya provider mock) ----

const SIMULATED_DESCRIPTIONS: Record<ShippingWebhookPayload["status"], string> = {
  picked_up: "Paket sudah dijemput kurir dari toko",
  in_transit: "Paket dalam perjalanan ke kota tujuan",
  delivered: "Paket sudah diterima pembeli",
  returned: "Paket dikembalikan ke toko (pembeli menolak / gagal kirim)",
  cod_remitted: "Dana COD sudah diteruskan ke toko",
};

const nextSimulatedStatus = (shipment: {
  status: ShippingStatus;
  is_cod: boolean;
  cod_remitted_at: Date | null;
}): ShippingWebhookPayload["status"] | null => {
  switch (shipment.status) {
    case "booked":
      return "picked_up";
    case "picked_up":
      return "in_transit";
    case "in_transit":
      return "delivered";
    case "delivered":
      return shipment.is_cod && !shipment.cod_remitted_at ? "cod_remitted" : null;
    default:
      return null;
  }
};

// Kirim event kurir palsu lewat jalur webhook yang sama (signature + pencatatan idempoten),
// lalu langsung diterapkan supaya halaman toko/pembeli langsung berubah. Kalau event yang
// sama juga diambil worker, worker melewatinya karena sudah diproses.
export const simulateShipmentEvent = async (
  shipmentId: string,
  outcome: "next" | "return",
  actor: Actor
) => {
  if (!isMockShipping()) {
    throw new ForbiddenError("Shipment simulation is only available with the mock shipping provider");
  }
  const shipment = await prisma.shipment.findUnique({ where: { shipment_id: shipmentId } });
  if (!shipment) throw new NotFoundError("Shipment not found");
  assertAccess(isSelfOrAdmin(actor, shipment.seller_id), "Only the store can simulate this shipment");
  if (!shipment.provider_order_id) {
    throw new BadRequestError("Accept the package first so the courier booking exists");
  }

  const status =
    outcome === "return"
      ? shipment.status === "picked_up" || shipment.status === "in_transit"
        ? "returned"
        : null
      : nextSimulatedStatus(shipment);
  if (!status) throw new BadRequestError("There is no courier update left to simulate for this package");

  const payload: ShippingWebhookPayload = {
    event_id: `sim_${randomUUID()}`,
    order_id: shipment.provider_order_id,
    tracking_number: shipment.tracking_number ?? undefined,
    status,
    description: SIMULATED_DESCRIPTIONS[status],
    occurred_at: new Date().toISOString(),
  };
  const rawBody = JSON.stringify(payload);
  const recorded = await handleShippingWebhook(rawBody, signWebhookBody(rawBody));
  if (recorded.status === "queued") await processShipmentEvent(recorded.eventId);

  return getShipmentTracking(shipmentId, actor);
};

// ---- Lacak paket (pembeli, toko, admin) ----
export const getShipmentTracking = async (shipmentId: string, actor: Actor) => {
  const shipment = await prisma.shipment.findUnique({
    where: { shipment_id: shipmentId },
    include: {
      events: {
        select: { event_id: true, status: true, description: true, occurred_at: true },
        orderBy: { occurred_at: "asc" },
      },
    },
  });
  if (!shipment) throw new NotFoundError("Shipment not found");
  assertAccess(
    actor.userId === shipment.buyer_id || isSelfOrAdmin(actor, shipment.seller_id),
    "Unauthorized to view this shipment"
  );
  return shipment;
};
