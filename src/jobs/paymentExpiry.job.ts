import { expireOverduePayments } from "../services/paymentExpiry.service.js";
import { PAYMENT_EXPIRY_CHECK_MINUTES } from "../utils/payment.js";

let isRunning = false;

const runPaymentExpiry = async () => {
  // Lewati jika putaran sebelumnya belum selesai
  if (isRunning) return;
  isRunning = true;

  try {
    const result = await expireOverduePayments();
    if (result.rentals || result.sales) {
      console.log(
        `[payment-expiry] Cancelled ${result.rentals} rental(s) and ${result.sales} sale(s) past their payment deadline`
      );
    }
  } catch (error) {
    console.error("[payment-expiry] Failed to expire overdue payments:", error);
  } finally {
    isRunning = false;
  }
};

// Jalankan sekali saat server start, lalu berkala
export const startPaymentExpiryJob = () => {
  void runPaymentExpiry();
  return setInterval(runPaymentExpiry, PAYMENT_EXPIRY_CHECK_MINUTES * 60 * 1000);
};
