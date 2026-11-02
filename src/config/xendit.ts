import { timingSafeEqual } from "node:crypto";
import { ServiceUnavailableError } from "../errors/AppError.js";

// Xendit Invoice API (halaman bayar: VA bank, e-wallet, QRIS, dll.).
// Development memakai secret key mode test (xnd_development_...), jadi tidak ada uang sungguhan.
const XENDIT_API = "https://api.xendit.co";
const REQUEST_TIMEOUT_MS = 10_000;

export type XenditInvoiceStatus = "PENDING" | "PAID" | "SETTLED" | "EXPIRED";

export type XenditInvoice = {
  id: string;
  external_id: string;
  status: XenditInvoiceStatus;
  amount: number;
  invoice_url: string;
  expiry_date: string;
  paid_at?: string;
  payment_channel?: string;
};

export type CreateInvoiceInput = {
  external_id: string;
  amount: number;
  payer_email?: string;
  description: string;
  invoice_duration: number; // detik
  currency: "IDR";
  success_redirect_url?: string;
  failure_redirect_url?: string;
  items?: { name: string; quantity: number; price: number }[];
};

export const isXenditConfigured = () => Boolean(process.env.XENDIT_SECRET_KEY);

const request = async <T>(path: string, init: { method?: "GET" | "POST"; body?: unknown } = {}) => {
  const secretKey = process.env.XENDIT_SECRET_KEY;
  if (!secretKey) {
    throw new ServiceUnavailableError("Online payment is not configured on the server");
  }

  let response: Response;
  try {
    response = await fetch(`${XENDIT_API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        // Basic auth: secret key sebagai username, password kosong
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
        ...(init.body !== undefined && { "Content-Type": "application/json" }),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    console.error(`[xendit] ${path} unreachable:`, (error as Error).message);
    throw new ServiceUnavailableError("Payment provider is unreachable, please try again");
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`[xendit] ${path} -> ${response.status}`, json);
    throw new ServiceUnavailableError("Payment provider rejected the request, please try again");
  }
  return json as T;
};

export const xendit = {
  createInvoice: (input: CreateInvoiceInput) =>
    request<XenditInvoice>("/v2/invoices", { method: "POST", body: input }),

  getInvoice: (invoiceId: string) =>
    request<XenditInvoice>(`/v2/invoices/${encodeURIComponent(invoiceId)}`),

  expireInvoice: (invoiceId: string) =>
    request<XenditInvoice>(`/invoices/${encodeURIComponent(invoiceId)}/expire!`, {
      method: "POST",
    }),
};

export const isValidCallbackToken = (token: string | undefined) => {
  const expected = process.env.XENDIT_CALLBACK_TOKEN;
  if (!expected || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
