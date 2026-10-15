// Batas waktu pembayaran sejak transaksi dibuat
export const PAYMENT_DEADLINE_HOURS = 24;

// Seberapa sering transaksi yang lewat tenggat pembayaran dicek & dibatalkan
export const PAYMENT_EXPIRY_CHECK_MINUTES = 5;

// Metode yang dibayar saat serah terima, jadi tidak punya tenggat pembayaran
const PAY_ON_DELIVERY_METHODS = ["bayar_di_tempat"];

export const getPaymentDeadline = (paymentMethod?: string | null) => {
  if (paymentMethod && PAY_ON_DELIVERY_METHODS.includes(paymentMethod)) {
    return null;
  }
  return new Date(Date.now() + PAYMENT_DEADLINE_HOURS * 60 * 60 * 1000);
};
