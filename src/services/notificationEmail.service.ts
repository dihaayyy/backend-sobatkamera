import type { FulfillmentStatus, ShippingStatus } from "@prisma/client";
import prisma from "../config/prisma.js";
import type { NotificationEmailContent } from "../config/mailer.js";

const ORDER_STATUS_LABEL: Record<FulfillmentStatus, string> = {
  diproses: "sedang diproses",
  siap_diambil: "siap diambil di toko",
  diantar: "sedang diantar",
  sampai: "sudah sampai",
};

const SHIPPING_STATUS_LABEL: Record<ShippingStatus, string> = {
  awaiting_confirmation: "menunggu diterima toko",
  booked: "sudah diterima toko dan menunggu dijemput kurir",
  picked_up: "sudah dijemput kurir",
  in_transit: "dalam perjalanan",
  delivered: "sudah sampai",
  returned: "dikembalikan ke toko",
  cancelled: "dibatalkan",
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
  let cta = frontendCta("Buka SobatKamera");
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
    case "deposit_refunded":
      content = {
        subject: `Deposit sewa ${product} sudah dikembalikan`,
        heading: "Deposit sudah dikembalikan",
        paragraphs: [
          greeting,
          `Toko sudah mengembalikan deposit${
            notification.amount ? ` sebesar ${formatRupiah(notification.amount)}` : ""
          } untuk sewa ${product}.`,
          "Terima kasih sudah mengembalikan barang dengan baik. Belum menerima dananya? Hubungi toko.",
        ],
      };
      break;
    case "review_received":
      content = {
        subject: `Ulasan baru untuk ${product}`,
        heading: "Produkmu mendapat ulasan baru",
        paragraphs: [
          greeting,
          `Pelanggan memberi ${notification.rating ?? "-"} dari 5 bintang untuk ${product}.`,
          ...(notification.note ? [`"${notification.note}"`] : []),
        ],
      };
      break;
    case "complaint_received":
      content = {
        subject: `Komplain baru untuk ${product}`,
        heading: "Ada komplain atas pesanan di tokomu",
        paragraphs: [
          greeting,
          `Pelanggan mengajukan komplain untuk ${kind} ${product}${
            notification.note ? `: "${notification.note}"` : "."
          }`,
          "Tanggapi segera dari dashboard toko supaya masalahnya cepat selesai.",
        ],
      };
      break;
    case "product_published":
      content = {
        subject: `${product} sudah tayang di katalog`,
        heading: "Produkmu lolos verifikasi",
        paragraphs: [
          greeting,
          `${product} sudah diverifikasi admin dan sekarang tampil di katalog SobatKamera.`,
        ],
      };
      cta = frontendCta("Lihat produk", `/product/${notification.product_id}`);
      break;
    case "product_rejected":
      content = {
        subject: `${product} belum bisa ditayangkan`,
        heading: "Produkmu perlu diperbaiki",
        paragraphs: [
          greeting,
          `Admin belum bisa menayangkan ${product}${notification.note ? ` dengan alasan: "${notification.note}"` : "."}`,
          "Perbaiki produknya dari dashboard toko. Setelah disimpan, produk otomatis diajukan ulang untuk diverifikasi.",
        ],
      };
      cta = frontendCta("Perbaiki produk", `/store/products/${notification.product_id}/edit`);
      break;
    case "product_pending_review":
      content = {
        subject: `${product} menunggu verifikasi`,
        heading: notification.note ? "Produk diajukan ulang" : "Produk baru menunggu verifikasi",
        paragraphs: [
          greeting,
          notification.note
            ? `Penjual memperbarui ${product} dan mengajukannya ulang untuk diverifikasi.`
            : `Ada produk baru, ${product}, yang perlu diverifikasi sebelum tampil di katalog.`,
        ],
      };
      cta = frontendCta("Buka verifikasi produk", "/admin/products");
      break;
    case "new_order":
      content = {
        subject: `Pesanan ${kind} baru: ${product}`,
        heading: `Ada pesanan ${kind} baru di tokomu`,
        paragraphs: [
          greeting,
          `Pelanggan memesan ${product}${
            notification.amount ? ` dengan total ${formatRupiah(notification.amount)}` : ""
          }.`,
          notification.deadline
            ? `Pembeli memilih bayar online dan punya waktu sampai ${formatDateTime(notification.deadline)} WIB. Terima pesanan setelah pembayaran lunas.`
            : "Pembeli akan membayar saat mengambil barang di toko. Konfirmasi pesanannya dari dashboard toko.",
        ],
      };
      cta = frontendCta(
        "Lihat pesanan",
        `/store/orders${notification.transaction_type === "beli" ? "?type=beli" : ""}`
      );
      break;
    case "shipping_update": {
      const status = notification.shipping_status
        ? SHIPPING_STATUS_LABEL[notification.shipping_status]
        : "diperbarui";
      const resi = notification.note ? ` (resi ${notification.note})` : "";
      content = {
        subject: `Paket ${product} ${status}`,
        heading: `Paket ${status}`,
        paragraphs: [
          greeting,
          `Paket berisi ${product}${resi} ${status}.`,
          ...(notification.shipping_status === "returned"
            ? ["Pesanan dibatalkan dan stok dikembalikan ke toko. Kalau kamu sudah membayar online, hubungi toko untuk pengembalian dana."]
            : []),
        ],
      };
      cta = frontendCta(
        "Lacak paket",
        notification.sale_transaction_id
          ? `/orders/beli/${notification.sale_transaction_id}`
          : "/orders?type=beli"
      );
      break;
    }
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
    content: { ...content, cta },
  };
};
