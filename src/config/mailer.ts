import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

// Create transporter with your email service configuration
const transporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    })
  : nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

// MAIL_DRY_RUN=true: email hanya ditulis ke log (untuk development/pengujian)
const isDryRun = () => process.env.MAIL_DRY_RUN === "true";

type MailOptions = Parameters<typeof transporter.sendMail>[0];

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";

const sendViaBrevo = async (mail: MailOptions) => {
  const from = mail.from as { name: string; address: string };
  const response = await fetch(BREVO_API_URL, {
    method: "POST",
    headers: {
      "api-key": process.env.BREVO_API_KEY as string,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: from.name, email: from.address },
      to: [{ email: String(mail.to) }],
      subject: mail.subject,
      htmlContent: mail.html,
      textContent: mail.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await response.json().catch(() => null)) as
    | { messageId?: string; message?: string }
    | null;
  // Dilempar supaya job email dicoba ulang oleh BullMQ
  if (!response.ok) {
    throw new Error(`Brevo ${response.status}: ${json?.message ?? "failed to send email"}`);
  }
  return { messageId: json?.messageId ?? "brevo" };
};

const deliver = async (mailOptions: MailOptions) => {
  if (isDryRun()) {
    console.log(
      `[mail:dry-run] to=${mailOptions.to} subject="${mailOptions.subject}"`,
    );
    return { messageId: "dry-run" };
  }
  if (process.env.BREVO_API_KEY) return sendViaBrevo(mailOptions);

  const info = await transporter.sendMail(mailOptions);
  const preview = nodemailer.getTestMessageUrl(info);
  if (preview) console.log(`[mail:preview] ${preview}`);
  return info;
};

// EMAIL_FROM: alamat pengirim yang terverifikasi di Brevo; default EMAIL_USER (akun SMTP)
const sender = () => ({
  name: "SobatKamera Team",
  address: (process.env.EMAIL_FROM || process.env.EMAIL_USER) as string,
});

// Teks dari pengguna (mis. nama produk) wajib di-escape sebelum masuk HTML email
export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export type NotificationEmailContent = {
  subject: string;
  heading: string;
  paragraphs: string[]; // teks biasa, akan di-escape
  cta?: { label: string; url: string };
};

// Email notifikasi sederhana (status pesanan, tenggat, pembatalan)
export const sendNotificationEmail = async (
  userEmail: string,
  { subject, heading, paragraphs, cta }: NotificationEmailContent,
) => {
  const body = paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("");
  const button = cta
    ? `<p><a href="${escapeHtml(cta.url)}" style="display:inline-block;padding:12px 24px;background:#111;color:#fff;text-decoration:none;border-radius:6px">${escapeHtml(cta.label)}</a></p>`
    : "";

  const info = await deliver({
    from: sender(),
    to: userEmail,
    subject,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px">
        <div style="background:#111;color:#fff;padding:20px 30px;border-radius:10px 10px 0 0">
          <strong>📸 SobatKamera</strong>
        </div>
        <div style="background:#f9f9f9;padding:30px;border-radius:0 0 10px 10px">
          <h2 style="margin-top:0">${escapeHtml(heading)}</h2>
          ${body}
          ${button}
          <p style="color:#6c757d;font-size:13px">Email ini dikirim otomatis, mohon tidak membalas.</p>
        </div>
      </div>
    `,
    text: [
      heading,
      "",
      ...paragraphs,
      cta ? `\n${cta.label}: ${cta.url}` : "",
    ].join("\n"),
  });
  return { success: true, messageId: info.messageId };
};

// Function to send OTP verification email
export const sendOTPEmail = async (
  userEmail: string,
  userName: string,
  otp: string,
) => {
  try {
    const mailOptions = {
      from: sender(),
      to: userEmail,
      subject: "Email Verification - Sobat Kamera",
      html: `
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Email Verification</title>
          <style>
            body {
              font-family: Arial, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 600px;
              margin: 0 auto;
              padding: 20px;
            }
            .header {
              background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
              color: white;
              padding: 30px;
              text-align: center;
              border-radius: 10px 10px 0 0;
            }
            .content {
              background: #f9f9f9;
              padding: 30px;
              border-radius: 0 0 10px 10px;
            }
            .otp-box {
              background: #fff;
              border: 2px dashed #667eea;
              padding: 20px;
              text-align: center;
              margin: 20px 0;
              border-radius: 8px;
            }
            .otp-code {
              font-size: 32px;
              font-weight: bold;
              color: #667eea;
              letter-spacing: 8px;
              margin: 10px 0;
            }
            .footer {
              text-align: center;
              margin-top: 30px;
              padding: 20px;
              background: #e9ecef;
              border-radius: 8px;
              font-size: 14px;
              color: #6c757d;
            }
            .btn {
              display: inline-block;
              padding: 12px 24px;
              background: #667eea;
              color: white;
              text-decoration: none;
              border-radius: 6px;
              margin: 20px 0;
            }
            .warning {
              background: #fff3cd;
              border: 1px solid #ffeaa7;
              color: #856404;
              padding: 15px;
              border-radius: 6px;
              margin: 20px 0;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>📸 SobatKamera</h1>
            <p>Email Verification Required</p>
          </div>
          
          <div class="content">
            <h2>Hello!</h2>
            
            <p>Thank you for registering with <strong>SobatKamera</strong>! We're excited to have you join our camera rental community.</p>
            
            <p>To complete your registration and verify your email address, please use the following One-Time Password (OTP):</p>
            
            <div class="otp-box">
              <p>Your verification code is:</p>
              <div class="otp-code">${otp}</div>
              <p><small>This code will expire in 10 minutes</small></p>
            </div>
            
            <div class="warning">
              <strong>⚠️ Security Notice:</strong>
              <ul>
                <li>This OTP is valid for 10 minutes only</li>
                <li>Do not share this code with anyone</li>
                <li>If you didn't request this verification, please ignore this email</li>
              </ul>
            </div>
            
            <p>Once verified, you'll be able to:</p>
            <ul>
              <li>✅ Browse our extensive camera catalog</li>
              <li>✅ Rent professional cameras and equipment</li>
              <li>✅ List your own cameras for rental</li>
              <li>✅ Access exclusive member benefits</li>
            </ul>
            
            <p>If you have any questions or need assistance, feel free to contact our support team.</p>
            
            <p>Best regards,<br>
            <strong>The SobatKamera Team</strong></p>
          </div>
          
          <div class="footer">
            <p>© 2025 SobatKamera. All rights reserved.</p>
            <p>📍 Jl. Sudirman No. 123, Jakarta | 📞 +62 21 1234 5678 | ✉️ info@sobatkamera.com</p>
            <p>This is an automated email, please do not reply to this message.</p>
          </div>
        </body>
        </html>
      `,
      // Plain text version for email clients that don't support HTML
      text: `
        Hello!
        
        Thank you for registering with SobatKamera!
        
        Your verification code is: ${otp}
        
        This code will expire in 10 minutes. Please use it to verify your email address.
        
        If you didn't request this verification, please ignore this email.
        
        Best regards,
        The SobatKamera Team
      `,
    };

    const info = await deliver(mailOptions);
    console.log("OTP Email sent successfully:", info.messageId);
    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error("Error sending OTP email:", error);
    throw new Error("Failed to send verification email");
  }
};

// Kode reset password (lupa password)
export const sendPasswordResetEmail = async (userEmail: string, otp: string) => {
  const info = await deliver({
    from: sender(),
    to: userEmail,
    subject: "Kode Reset Password - SobatKamera",
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6;color:#333;max-width:600px;margin:0 auto;padding:20px">
        <div style="background:#111;color:#fff;padding:20px 30px;border-radius:10px 10px 0 0">
          <strong>📸 SobatKamera</strong>
        </div>
        <div style="background:#f9f9f9;padding:30px;border-radius:0 0 10px 10px">
          <h2 style="margin-top:0">Reset password</h2>
          <p>Kami menerima permintaan untuk mengganti password akun SobatKamera kamu. Masukkan kode berikut di halaman reset password:</p>
          <p style="background:#fff;border:2px dashed #111;border-radius:8px;padding:16px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px">${otp}</p>
          <p>Kode berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.</p>
          <p>Kalau kamu tidak meminta reset password, abaikan email ini. Password kamu tidak akan berubah.</p>
          <p style="color:#6c757d;font-size:13px">Email ini dikirim otomatis, mohon tidak membalas.</p>
        </div>
      </div>
    `,
    text: [
      "Reset password SobatKamera",
      "",
      `Kode reset password kamu: ${otp}`,
      "Kode berlaku selama 10 menit. Jangan bagikan kode ini kepada siapa pun.",
      "",
      "Kalau kamu tidak meminta reset password, abaikan email ini.",
    ].join("\n"),
  });
  return { success: true, messageId: info.messageId };
};

// Function to verify transporter configuration
export const verifyEmailConfig = async () => {
  try {
    await transporter.verify();
    console.log("Email server is ready to send messages");
    return true;
  } catch (error) {
    console.error("Email configuration error:", error);
    return false;
  }
};

export default transporter;
