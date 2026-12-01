import { Prisma, type TransactionStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import {
  isValidCallbackToken,
  isXenditConfigured,
  xendit,
  type XenditInvoice,
} from "../config/xendit.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../errors/AppError.js";
import { cancelPaymentExpiry } from "../queues/producers.js";
import { ONLINE_PAYMENT_METHOD, isOnlinePayment, rentalAmountDue } from "../utils/payment.js";
import { resolvePaymentNotifications } from "./notification.service.js";

const ACTIVE_ORDER_STATUSES: TransactionStatus[] = ["pending", "confirmed"];
const MIN_INVOICE_SECONDS = 60;

type RentalForPayment = {
  rental_transaction_id: string;
  total_harga: Prisma.Decimal;
  deposit_amount: Prisma.Decimal | null;
  payment_deadline: Date | null;
};
type SaleForPayment = {
  sale_transaction_id: string;
  total_harga: Prisma.Decimal;
  payment_deadline: Date | null;
};

const rentalForPaymentSelect = {
  rental_transaction_id: true,
  total_harga: true,
  deposit_amount: true,
  payment_deadline: true,
} satisfies Prisma.RentalTransactionSelect;

const saleForPaymentSelect = {
  sale_transaction_id: true,
  quantity: true,
  total_harga: true,
  payment_deadline: true,
} satisfies Prisma.SaleTransactionSelect;

const shipmentsOfSales = (client: Prisma.TransactionClient, saleIds: string[]) =>
  saleIds.length === 0
    ? Promise.resolve([])
    : client.shipment.findMany({
        where: { sales: { some: { sale_transaction_id: { in: saleIds } } } },
        select: {
          shipment_id: true,
          shipping_cost: true,
          courier_name: true,
          courier_service: true,
        },
      });

// Ditolak sebelum pesanan dibuat, supaya tidak ada pesanan yang tidak bisa dibayar
export const assertPaymentMethodAvailable = (paymentMethod?: string | null) => {
  if (isOnlinePayment(paymentMethod) && !isXenditConfigured()) {
    throw new ServiceUnavailableError("Online payment is not available right now, choose pay on delivery");
  }
};

export const createPaymentForOrders = async (
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    rentals: RentalForPayment[];
    sales: SaleForPayment[];
    expectedPaymentId?: string | null;
  }
) => {
  const { userId, rentals, sales } = params;
  const deadlines = [...rentals, ...sales].map((order) => order.payment_deadline!.getTime());
  const shipments = await shipmentsOfSales(tx, sales.map((sale) => sale.sale_transaction_id));
  const amount = [
    ...rentals.map((rental) => rentalAmountDue(rental)),
    ...sales.map((sale) => sale.total_harga),
    ...shipments.map((shipment) => shipment.shipping_cost),
  ].reduce((sum, value) => sum.add(value), new Prisma.Decimal(0));

  const payment = await tx.payment.create({
    data: { user_id: userId, amount, expires_at: new Date(Math.min(...deadlines)) },
  });

  const moved = { payment_id: payment.payment_id };
  const fromPayment =
    params.expectedPaymentId !== undefined ? { payment_id: params.expectedPaymentId } : {};
  const [rentalsMoved, salesMoved] = await Promise.all([
    tx.rentalTransaction.updateMany({
      where: {
        rental_transaction_id: { in: rentals.map((rental) => rental.rental_transaction_id) },
        ...fromPayment,
      },
      data: moved,
    }),
    tx.saleTransaction.updateMany({
      where: { sale_transaction_id: { in: sales.map((sale) => sale.sale_transaction_id) }, ...fromPayment },
      data: moved,
    }),
  ]);
  if (rentalsMoved.count !== rentals.length || salesMoved.count !== sales.length) {
    throw new ConflictError("Payment is already being prepared, please try again");
  }

  return payment;
};

const paymentWithOrders = {
  user: { select: { email: true } },
  rentalTransactions: {
    select: {
      ...rentalForPaymentSelect,
      status: true,
      paid_at: true,
      tanggal_mulai: true,
      tanggal_selesai: true,
      product: { select: { product_id: true, nama_kamera: true, gambar: true } },
    },
  },
  saleTransactions: {
    select: {
      ...saleForPaymentSelect,
      status: true,
      paid_at: true,
      product: { select: { product_id: true, nama_kamera: true, gambar: true } },
    },
  },
} satisfies Prisma.PaymentInclude;

const frontendPaymentUrl = (paymentId: string) => {
  const base = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  return `${base}/payments/${encodeURIComponent(paymentId)}`;
};

export const ensureInvoice = async (paymentId: string) => {
  const payment = await prisma.payment.findUnique({
    where: { payment_id: paymentId },
    include: paymentWithOrders,
  });
  if (!payment) throw new NotFoundError("Payment not found");
  if (payment.invoice_url) return payment.invoice_url;
  if (payment.status !== "pending") throw new BadRequestError("This payment is no longer active");

  const seconds = Math.floor((payment.expires_at.getTime() - Date.now()) / 1000);
  if (seconds < MIN_INVOICE_SECONDS) throw new BadRequestError("The payment deadline has passed");

  const items = [
    ...payment.rentalTransactions.map((rental) => ({
      name: `Sewa ${rental.product.nama_kamera} (termasuk deposit)`,
      quantity: 1,
      price: Math.round(Number(rentalAmountDue(rental))),
    })),
    ...payment.saleTransactions.map((sale) => ({
      name: `Beli ${sale.product.nama_kamera}`,
      quantity: sale.quantity,
      price: Math.round(Number(sale.total_harga) / sale.quantity),
    })),
    ...(await shipmentsOfSales(
      prisma,
      payment.saleTransactions.map((sale) => sale.sale_transaction_id)
    )).map((shipment) => ({
      name: `Ongkir ${shipment.courier_name} ${shipment.courier_service}`,
      quantity: 1,
      price: Math.round(Number(shipment.shipping_cost)),
    })),
  ];
  const returnUrl = frontendPaymentUrl(paymentId);

  const invoice = await xendit.createInvoice({
    external_id: paymentId,
    amount: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
    payer_email: payment.user.email,
    description: `SobatKamera: ${items.length} pesanan`,
    invoice_duration: seconds,
    currency: "IDR",
    success_redirect_url: returnUrl,
    failure_redirect_url: returnUrl,
    items,
  });

  const { count } = await prisma.payment.updateMany({
    where: { payment_id: paymentId, invoice_url: null },
    data: { xendit_invoice_id: invoice.id, invoice_url: invoice.invoice_url },
  });
  if (count === 0) {
    await xendit.expireInvoice(invoice.id).catch(() => undefined);
    const current = await prisma.payment.findUniqueOrThrow({ where: { payment_id: paymentId } });
    return current.invoice_url!;
  }
  return invoice.invoice_url;
};

export const startOnlinePayment = async (paymentId: string) => {
  try {
    return await ensureInvoice(paymentId);
  } catch (error) {
    console.error(`[payment] invoice for ${paymentId} not created:`, (error as Error).message);
    return null;
  }
};

const markPaymentPaid = async (paymentId: string, invoice: XenditInvoice) => {
  const paidAt = invoice.paid_at ? new Date(invoice.paid_at) : new Date();

  const result = await prisma.$transaction(async (tx) => {
    const { count } = await tx.payment.updateMany({
      where: { payment_id: paymentId, status: { not: "paid" } },
      data: { status: "paid", paid_at: paidAt, payment_channel: invoice.payment_channel ?? null },
    });
    if (count === 0) return null;

    const unpaid = { payment_id: paymentId, status: { in: ACTIVE_ORDER_STATUSES }, paid_at: null };
    const [rentals, sales] = await Promise.all([
      tx.rentalTransaction.findMany({ where: unpaid, select: { rental_transaction_id: true } }),
      tx.saleTransaction.findMany({ where: unpaid, select: { sale_transaction_id: true } }),
    ]);
    const rentalIds = rentals.map((rental) => rental.rental_transaction_id);
    const saleIds = sales.map((sale) => sale.sale_transaction_id);

    // Deposit dibayar bersama biaya sewa
    await tx.rentalTransaction.updateMany({
      where: { rental_transaction_id: { in: rentalIds } },
      data: { paid_at: paidAt, deposit_status: "paid" },
    });
    await tx.saleTransaction.updateMany({
      where: { sale_transaction_id: { in: saleIds } },
      data: { paid_at: paidAt },
    });
    for (const id of rentalIds) await resolvePaymentNotifications({ rental_transaction_id: id }, tx);
    for (const id of saleIds) await resolvePaymentNotifications({ sale_transaction_id: id }, tx);

    const cancelled = await Promise.all([
      tx.rentalTransaction.count({ where: { payment_id: paymentId, status: "cancelled" } }),
      tx.saleTransaction.count({ where: { payment_id: paymentId, status: "cancelled" } }),
    ]);
    return { rentalIds, saleIds, cancelled: cancelled[0] + cancelled[1] };
  });
  if (!result) return;

  for (const id of result.rentalIds) await cancelPaymentExpiry("rental", id);
  for (const id of result.saleIds) await cancelPaymentExpiry("sale", id);
  if (result.cancelled > 0) {
    console.warn(
      `[payment] ${paymentId} was paid but ${result.cancelled} order(s) were already cancelled: refund needed`
    );
  }
};

const syncPayment = async (payment: { payment_id: string; status: string; xendit_invoice_id: string | null }) => {
  if (payment.status === "paid" || !payment.xendit_invoice_id) return;
  const invoice = await xendit.getInvoice(payment.xendit_invoice_id);

  if (invoice.status === "PAID" || invoice.status === "SETTLED") {
    await markPaymentPaid(payment.payment_id, invoice);
  } else if (invoice.status === "EXPIRED") {
    await prisma.payment.updateMany({
      where: { payment_id: payment.payment_id, status: "pending" },
      data: { status: "expired" },
    });
  }
};

export const refreshPaymentFromXendit = async (paymentId: string) => {
  try {
    const payment = await prisma.payment.findUnique({
      where: { payment_id: paymentId },
      select: { payment_id: true, status: true, xendit_invoice_id: true },
    });
    if (payment) await syncPayment(payment);
    return true;
  } catch (error) {
    console.error(`[payment] check ${paymentId} before expiry failed:`, (error as Error).message);
    return false;
  }
};

export const expireUnpaidPayment = async (paymentId: string | null | undefined) => {
  if (!paymentId) return;
  try {
    const payment = await prisma.payment.findUnique({ where: { payment_id: paymentId } });
    if (!payment || payment.status !== "pending") return;

    if (payment.xendit_invoice_id) {
      const invoice = await xendit.getInvoice(payment.xendit_invoice_id);
      if (invoice.status === "PAID" || invoice.status === "SETTLED") {
        await markPaymentPaid(paymentId, invoice);
        return;
      }
    }

    const { count } = await prisma.payment.updateMany({
      where: { payment_id: paymentId, status: "pending" },
      data: { status: "expired" },
    });
    if (count > 0 && payment.xendit_invoice_id) {
      await xendit.expireInvoice(payment.xendit_invoice_id);
    }
  } catch (error) {
    console.error(`[payment] failed to expire ${paymentId}:`, (error as Error).message);
  }
};

export const payOrder = async (type: "sewa" | "beli", orderId: string, userId: string) => {
  const orderSelect = {
    user_id: true,
    status: true,
    paid_at: true,
    payment_method: true,
    payment_deadline: true,
    payment_id: true,
    payment: { select: { status: true } },
  } as const;
  const order =
    type === "sewa"
      ? await prisma.rentalTransaction.findUnique({
          where: { rental_transaction_id: orderId },
          select: orderSelect,
        })
      : await prisma.saleTransaction.findUnique({
          where: { sale_transaction_id: orderId },
          select: orderSelect,
        });

  if (!order || order.user_id !== userId) throw new NotFoundError("Order not found");
  if (!isOnlinePayment(order.payment_method)) throw new BadRequestError("This order is paid on delivery");
  if (order.paid_at) throw new BadRequestError("This order is already paid");
  if (!ACTIVE_ORDER_STATUSES.includes(order.status)) throw new BadRequestError("This order is no longer active");
  if (!order.payment_deadline || order.payment_deadline.getTime() <= Date.now()) {
    throw new BadRequestError("The payment deadline has passed");
  }
  assertPaymentMethodAvailable(order.payment_method);

  if (order.payment_id && order.payment?.status === "pending") {
    return { payment_id: order.payment_id, invoice_url: await ensureInvoice(order.payment_id) };
  }

  const unpaid = {
    user_id: userId,
    status: { in: ACTIVE_ORDER_STATUSES },
    paid_at: null,
    payment_method: ONLINE_PAYMENT_METHOD,
  };
  const fromOldPayment = order.payment_id ? { payment_id: order.payment_id } : null;
  const [rentals, sales] = await Promise.all([
    fromOldPayment || type === "sewa"
      ? prisma.rentalTransaction.findMany({
          where: { ...unpaid, ...(fromOldPayment ?? { rental_transaction_id: orderId }) },
          select: rentalForPaymentSelect,
        })
      : [],
    fromOldPayment || type === "beli"
      ? prisma.saleTransaction.findMany({
          where: { ...unpaid, ...(fromOldPayment ?? { sale_transaction_id: orderId }) },
          select: saleForPaymentSelect,
        })
      : [],
  ]);

  const payment = await prisma.$transaction((tx) =>
    createPaymentForOrders(tx, { userId, rentals, sales, expectedPaymentId: order.payment_id })
  );
  return { payment_id: payment.payment_id, invoice_url: await ensureInvoice(payment.payment_id) };
};

export const getPaymentForBuyer = async (paymentId: string, userId: string) => {
  const load = () =>
    prisma.payment.findUnique({ where: { payment_id: paymentId }, include: paymentWithOrders });

  let payment = await load();
  if (!payment || payment.user_id !== userId) throw new NotFoundError("Payment not found");

  if (payment.status !== "paid" && payment.xendit_invoice_id) {
    try {
      await syncPayment(payment);
      payment = (await load())!;
    } catch (error) {
      console.error(`[payment] sync ${paymentId} failed:`, (error as Error).message);
    }
  }

  return {
    payment_id: payment.payment_id,
    status: payment.status,
    amount: payment.amount,
    invoice_url: payment.status === "pending" ? payment.invoice_url : null,
    expires_at: payment.expires_at,
    paid_at: payment.paid_at,
    payment_channel: payment.payment_channel,
    orders: [
      ...payment.rentalTransactions.map((rental) => ({
        type: "sewa" as const,
        id: rental.rental_transaction_id,
        product: rental.product,
        amount: rentalAmountDue(rental),
        status: rental.status,
        paid_at: rental.paid_at,
      })),
      ...payment.saleTransactions.map((sale) => ({
        type: "beli" as const,
        id: sale.sale_transaction_id,
        product: sale.product,
        amount: sale.total_harga,
        status: sale.status,
        paid_at: sale.paid_at,
      })),
    ],
  };
};

export const handleXenditWebhook = async (body: unknown, callbackToken: string | undefined) => {
  if (!isValidCallbackToken(callbackToken)) {
    throw new UnauthorizedError("Invalid callback token");
  }
  const invoiceId = (body as { id?: unknown } | null)?.id;
  if (typeof invoiceId !== "string") return;

  const payment = await prisma.payment.findUnique({ where: { xendit_invoice_id: invoiceId } });
  if (!payment) return;

  await syncPayment(payment);
};
