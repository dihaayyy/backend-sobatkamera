import type { FulfillmentStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import type { NotificationEmailContent } from "../config/mailer.js";

const ORDER_STATUS_LABEL: Record<FulfillmentStatus, string> = {
  diproses: "sedang diproses",
  siap_diambil: "siap diambil di toko",
  diantar: "sedang diantar",
  sampai: "sudah sampai",
};

const formatRupiah = (value: unknown) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value));

const formatDateTime = (date: Date) =>
  new Intl.DateTimeFormat("id-ID", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);

const formatDate = (date: Date) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" }).format(date);

// Link ke frontend (opsional): FRONTEND_URL=https://sobatkamera.vercel.app
const frontendCta = (label: string, path = "/") => {
  const base = process.env.FRONTEND_URL?.replace(/\/$/, "");
  return base ? { label, url: `${base}${path}` } : undefined;
};

// Susun isi email dari notifikasi. null = notifikasi tidak ditemukan
// (biasanya karena transaksi database-nya belum ter-commit atau dibatalkan).
export const buildNotificationEmail = async (notificationId: string) => {
  const notification = await prisma.notification.findUnique({
    where: { notification_id: notificationId },
    include: {
      user: { select: { email: true, name: true, fullname: true } },
      product: { select: { nama_kamera: true } },
    },
  });
  if (!notification) return null;

  const name = notification.user.fullname || notification.user.name;
  const product = notification.product.nama_kamera;
  const kind = notification.transaction_type === "sewa" ? "sewa" : "pembelian";
  const greeting = `Halo ${name},`;

  let content: NotificationEmailContent;
  switch (notification.type) {
    case "order": {
      const status = notification.order_status
        ? ORDER_STATUS_LABEL[notification.order_status]
        : "diperbarui";
      content = {
        subject: `Pesanan ${product} ${status}`,
        heading: `Pesanan ${kind} ${status}`,
        paragraphs: [greeting, `Pesanan ${kind} untuk ${product} ${status}.`],
      };
      break;
    }
    case "payment_deadline":
      content = {
        subject: `Selesaikan pembayaran ${product}`,
        heading: "Segera selesaikan pembayaran",
        paragraphs: [
          greeting,
          `Pesanan ${kind} untuk ${product} menunggu pembayaran sebesar ${formatRupiah(notification.amount)}${
            notification.transaction_type === "sewa"
              ? " (termasuk deposit yang dikembalikan setelah barang kembali)"
              : ""
          }.`,
          notification.deadline
            ? `Bayar sebelum ${formatDateTime(notification.deadline)} WIB. Lewat dari itu, pesanan dibatalkan otomatis.`
            : "Pesanan akan dibatalkan otomatis kalau tidak dibayar tepat waktu.",
        ],
      };
      break;
    case "payment_expired":
      content = {
        subject: `Pesanan ${product} dibatalkan`,
        heading: "Pesanan dibatalkan otomatis",
        paragraphs: [
          greeting,
          `Pesanan ${kind} untuk ${product} dibatalkan karena pembayaran tidak diterima sebelum tenggat.`,
          "Kamu bisa membuat pesanan baru kapan saja selama barang masih tersedia.",
        ],
      };
      break;
    case "rental_deadline":
      content = {
        subject: `Pengingat: kembalikan ${product}`,
        heading: "Batas pengembalian barang sewaan",
        paragraphs: [
          greeting,
          notification.deadline
            ? `Masa sewa ${product} berakhir pada ${formatDate(notification.deadline)}.`
            : `Masa sewa ${product} akan segera berakhir.`,
          "Pastikan barang dikembalikan tepat waktu dalam kondisi baik.",
        ],
      };
      break;
  }

  return {
    to: notification.user.email,
    content: { ...content, cta: frontendCta("Buka SobatKamera") },
  };
};
