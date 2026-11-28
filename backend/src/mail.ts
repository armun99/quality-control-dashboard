import nodemailer from "nodemailer";

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createTransporter() {
  const port = Number(process.env.SMTP_PORT ?? "587");
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export async function sendPasswordResetEmail(
  to: string,
  resetUrl: string,
  fullName?: string,
): Promise<boolean> {
  const greeting = fullName ? `${fullName} عزیز` : "کاربر گرامی";

  if (!isSmtpConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[mail] Password reset for ${to}: ${resetUrl}`);
    } else {
      console.warn("[mail] SMTP not configured — reset email was not sent to", to);
    }
    return false;
  }

  const from = process.env.SMTP_FROM ?? process.env.SMTP_USER;
  const transporter = createTransporter();

  await transporter.sendMail({
    from,
    to,
    subject: "بازنشانی رمز عبور — تراز",
    text: `${greeting}\n\nبرای تنظیم رمز عبور جدید روی لینک زیر کلیک کنید (۱ ساعت اعتبار دارد):\n\n${resetUrl}\n\nاگر این درخواست را شما نداده‌اید، این ایمیل را نادیده بگیرید.`,
    html: `
      <div dir="rtl" style="font-family:Tahoma,sans-serif;line-height:1.7">
        <p>${greeting}</p>
        <p>برای تنظیم رمز عبور جدید روی دکمه زیر کلیک کنید (اعتبار: ۱ ساعت).</p>
        <p style="margin:24px 0">
          <a href="${resetUrl}" style="background:#2563eb;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">بازنشانی رمز عبور</a>
        </p>
        <p style="font-size:12px;color:#666">اگر درخواست نداده‌اید، این ایمیل را نادیده بگیرید.</p>
        <p style="font-size:11px;color:#999;word-break:break-all">${resetUrl}</p>
      </div>
    `,
  });

  return true;
}
